import type { PapelLoja } from "@/generated/identity/enums";
import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { emitirConvite, normalizarEmail } from "@/lib/convites";
import { pode, podeConvidar } from "@/lib/permissoes";
import { ErroDeNegocio } from "./erros";

export type PessoaLinha = {
  identityId: string;
  nome: string;
  email: string;
  papel: PapelLoja;
  revisor: boolean;
  setores: { id: string; nome: string }[];
};

// Titular vê todos; gerente vê a si e quem divide setor com ele.
export async function listarPessoas(ctx: ContextoLoja): Promise<PessoaLinha[]> {
  if (!pode(ctx.ator, "pessoas.ver")) throw new AcessoNegado();
  const [vinculos, membros] = await Promise.all([
    prisma.tenantMembership.findMany({ where: { tenantId: ctx.tenantId, estado: "ATIVO" }, include: { identity: true }, orderBy: { createdAt: "asc" } }),
    ctx.db.sectorMember.findMany({ include: { sector: { select: { id: true, nome: true, ativo: true } } } }),
  ]);
  const setoresDe = (id: string) => membros.filter((m) => m.identityId === id && m.sector.ativo).map((m) => ({ id: m.sector.id, nome: m.sector.nome }));
  return vinculos
    .map((v) => ({ identityId: v.identityId, nome: v.identity.name, email: v.identity.email, papel: v.papel, revisor: v.revisor, setores: setoresDe(v.identityId) }))
    .filter((p) => ctx.ator.papel === "TITULAR" || p.identityId === ctx.ator.identityId || p.setores.some((s) => ctx.ator.setorIds.includes(s.id)));
}

export async function listarConvitesAbertos(ctx: ContextoLoja) {
  if (!pode(ctx.ator, "pessoas.ver")) throw new AcessoNegado();
  const abertos = await prisma.tenantInvite.findMany({
    where: { tenantId: ctx.tenantId, usadoEm: null, revogadoEm: null, expiraEm: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return ctx.ator.papel === "TITULAR" ? abertos : abertos.filter((c) => c.criadoPorIdentityId === ctx.ator.identityId);
}

async function exigirSetoresValidos(ctx: ContextoLoja, setorIds: string[]) {
  if (setorIds.length === 0) return;
  const n = await ctx.db.sector.count({ where: { id: { in: setorIds }, ativo: true } });
  if (n !== setorIds.length) throw new ErroDeNegocio("Escolha só setores que existem.");
}

export type EntradaConvite = { nome: string; email: string; papel: PapelLoja; revisor: boolean; setorIds: string[] };

export async function convidar(ctx: ContextoLoja, entrada: EntradaConvite) {
  if (!pode(ctx.ator, "pessoas.convidar")) throw new AcessoNegado();
  const nome = entrada.nome.trim();
  const email = normalizarEmail(entrada.email);
  if (nome.length < 2) throw new ErroDeNegocio("Informe o nome da pessoa.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroDeNegocio("Esse e-mail não parece certo.");
  const permitido = podeConvidar(ctx.ator, { papel: entrada.papel, revisor: entrada.revisor, setorIds: entrada.setorIds });
  if (!permitido.ok) throw new ErroDeNegocio(permitido.motivo);
  await exigirSetoresValidos(ctx, entrada.setorIds);
  const jaEntrou = await prisma.tenantMembership.findFirst({ where: { tenantId: ctx.tenantId, estado: "ATIVO", identity: { email } } });
  if (jaEntrou) throw new ErroDeNegocio("Essa pessoa já faz parte da loja.");

  const emissao = await emitirConvite({
    tenantId: ctx.tenantId,
    nomeLoja: ctx.nomeLoja,
    email,
    nome,
    papel: entrada.papel,
    revisor: entrada.revisor,
    setorIds: entrada.setorIds,
    criadoPorIdentityId: ctx.ator.identityId,
  });
  await ctx.db.auditTrail.create({
    data: { atorId: ctx.ator.identityId, acao: "convite.criado", entidade: "convite", entidadeId: emissao.inviteId, detalhe: { papel: entrada.papel, setorIds: entrada.setorIds } },
  });
  return emissao;
}

// Reenvio: gera link novo e o anterior deixa de valer. Só convites DESTA loja e que o chamador pode emitir.
export async function reenviarConvite(ctx: ContextoLoja, inviteId: string) {
  const c = await prisma.tenantInvite.findFirst({ where: { id: inviteId, tenantId: ctx.tenantId, usadoEm: null, revogadoEm: null } });
  if (!c) throw new ErroDeNegocio("Esse convite não está mais aberto.");
  const permitido = podeConvidar(ctx.ator, { papel: c.papel === "TITULAR" ? "GERENTE" : c.papel, revisor: c.revisor, setorIds: c.setorIds });
  if (!permitido.ok || (c.papel === "TITULAR" && ctx.ator.papel !== "TITULAR")) throw new AcessoNegado();
  const emissao = await emitirConvite({
    tenantId: ctx.tenantId,
    nomeLoja: ctx.nomeLoja,
    email: c.email,
    nome: c.nome,
    papel: c.papel,
    revisor: c.revisor,
    setorIds: c.setorIds,
    criadoPorIdentityId: ctx.ator.identityId,
  });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "convite.reenviado", entidade: "convite", entidadeId: emissao.inviteId } });
  return emissao;
}

// Ajusta setores (e a permissão de revisão, só o titular). O titular não muda de papel por aqui.
// Gerente mexe só nos setores dele e só em colaboradores. O efeito é imediato: cada requisição relê vínculo e setores.
export async function atualizarPessoa(ctx: ContextoLoja, identityId: string, entrada: { setorIds: string[]; revisor?: boolean }) {
  const alvo = await prisma.tenantMembership.findUnique({ where: { tenantId_identityId: { tenantId: ctx.tenantId, identityId } } });
  if (!alvo || alvo.estado !== "ATIVO") throw new AcessoNegado();
  const souTitular = ctx.ator.papel === "TITULAR";
  if (!souTitular && (ctx.ator.papel !== "GERENTE" || alvo.papel !== "COLABORADOR")) throw new AcessoNegado();
  await exigirSetoresValidos(ctx, entrada.setorIds);

  const atuais = (await ctx.db.sectorMember.findMany({ where: { identityId } })).map((m) => m.sectorId);
  const alcance = (id: string) => souTitular || ctx.ator.setorIds.includes(id);
  const queroManter = new Set(entrada.setorIds.filter(alcance));
  const remover = atuais.filter((s) => alcance(s) && !queroManter.has(s));
  const adicionar = [...queroManter].filter((s) => !atuais.includes(s));
  if (remover.length) await ctx.db.sectorMember.deleteMany({ where: { identityId, sectorId: { in: remover } } });
  if (adicionar.length) await ctx.db.sectorMember.createMany({ data: adicionar.map((sectorId) => ({ identityId, sectorId })), skipDuplicates: true });

  if (entrada.revisor !== undefined && entrada.revisor !== alvo.revisor) {
    if (!souTitular && !ctx.ator.revisor) throw new AcessoNegado();
    await prisma.tenantMembership.update({ where: { id: alvo.id }, data: { revisor: entrada.revisor } });
  }
  await ctx.db.auditTrail.create({
    data: { atorId: ctx.ator.identityId, acao: "pessoa.atualizada", entidade: "pessoa", entidadeId: identityId, detalhe: { adicionar, remover, revisor: entrada.revisor ?? null } },
  });
}

// Remover encerra o acesso na hora (cada requisição exige vínculo ATIVO) e preserva o histórico.
export async function removerPessoa(ctx: ContextoLoja, identityId: string) {
  if (identityId === ctx.ator.identityId) throw new ErroDeNegocio("Você não pode remover a si mesmo.");
  const alvo = await prisma.tenantMembership.findUnique({ where: { tenantId_identityId: { tenantId: ctx.tenantId, identityId } } });
  if (!alvo || alvo.estado !== "ATIVO") throw new AcessoNegado();
  if (alvo.papel === "TITULAR") throw new ErroDeNegocio("O titular não pode ser removido.");
  const souTitular = ctx.ator.papel === "TITULAR";
  if (!souTitular) {
    const setoresDele = (await ctx.db.sectorMember.findMany({ where: { identityId } })).map((m) => m.sectorId);
    if (ctx.ator.papel !== "GERENTE" || alvo.papel !== "COLABORADOR" || !setoresDele.some((s) => ctx.ator.setorIds.includes(s))) throw new AcessoNegado();
  }
  await prisma.tenantMembership.update({ where: { id: alvo.id }, data: { estado: "REMOVIDO" } });
  await ctx.db.sectorMember.deleteMany({ where: { identityId } });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "pessoa.removida", entidade: "pessoa", entidadeId: identityId } });
}
