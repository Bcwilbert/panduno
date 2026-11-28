// Peças compartilhadas pelos cenários de loja: scripts/demo.ts (ambiente local) e scripts/popular-loja-modelo.ts (produção).
import { hashPassword } from "better-auth/crypto";
import { prisma } from "../../src/lib/db";
import { aceitarConvite } from "../../src/lib/convites";
import { resolverContexto, type ContextoLoja } from "../../src/lib/contexto";
import { convidar } from "../../src/lib/loja/pessoas";
import { criarModelo, publicarModelo } from "../../src/lib/loja/modelos";
import { itemEditavelNovo, type ItemEditavel, type ModeloEditavel } from "../../src/lib/checklists/modelo";
import type { PapelLoja } from "../../src/generated/identity/enums";

export const ctxDe = async (email: string, tenantId: string): Promise<ContextoLoja> => {
  const p = await prisma.appIdentity.findUniqueOrThrow({ where: { email } });
  const r = await resolverContexto({ identityId: p.id, nome: p.name, email: p.email }, tenantId, { estrito: true });
  if (r.tipo !== "ok") throw new Error(`Loja não está pronta para ${email}: ${r.tipo}`);
  return r.ctx;
};

export async function garantirPessoa(titular: ContextoLoja, p: { nome: string; email: string; setorIds: string[]; revisor?: boolean; papel?: PapelLoja }, senha: string) {
  if (!(await prisma.appIdentity.findUnique({ where: { email: p.email } }))) {
    const c = await convidar(titular, { nome: p.nome, email: p.email, papel: p.papel ?? "COLABORADOR", revisor: !!p.revisor, setorIds: p.setorIds });
    await aceitarConvite(c.token!, { senha });
    console.log(`${p.nome} entrou (${p.email}).`);
  }
  const i = await prisma.appIdentity.update({ where: { email: p.email }, data: { name: p.nome } });
  await prisma.tenantMembership.updateMany({ where: { tenantId: titular.tenantId, identityId: i.id }, data: { revisor: !!p.revisor } });
  return i.id;
}


// ---- modelos ----
export const sn = (nome: string, titulo: string, extra: Partial<ItemEditavel> = {}) => itemEditavelNovo("SIM_NAO", { nome, titulo, ...extra });
export const crit = (categoria: string, maximo: string) =>
  itemEditavelNovo("NUMERO", { nome: "{equipamento}: temperatura e foto", titulo: "Qual a temperatura da {equipamento}?", exigencia: "CRITICO", unidade: "°C", casas: "1", maximo, fotoMin: "1", fotoMax: "2", fotoInstrucao: "Foto do visor", aplicabilidade: "EQUIPAMENTO", categoriaEquip: categoria });

export const MODELOS: Record<string, ItemEditavel[]> = {
  "Abertura da cozinha": [
    sn("Bancadas limpas", "As bancadas estão limpas e higienizadas?"),
    sn("Lixeiras vazias", "As lixeiras estão vazias?"),
    crit("Geladeira", "5"),
    crit("Freezer", "-18"),
    itemEditavelNovo("ESCOLHA", { nome: "Óleo da fritadeira", titulo: "Como está o óleo da fritadeira?", opcoes: ["Bom", "Precisa trocar"], opcoesAceitas: ["Bom"] }),
    itemEditavelNovo("CONTAGEM", { nome: "Aventais limpos", titulo: "Quantos aventais limpos há?", exigencia: "OPCIONAL" }),
    itemEditavelNovo("TEXTO", { nome: "Observações do turno", titulo: "Alguma observação sobre o turno?", exigencia: "OPCIONAL" }),
  ],
  "Limpeza da chapa e da fritadeira": ["Chapa raspada", "Chapa engraxada", "Fritadeira desligada", "Óleo filtrado", "Coifa limpa", "Piso seco"].map((n) => sn(n, `${n}?`)),
  "Fechamento da cozinha": ["Fogões desligados", "Gás fechado", "Bancadas limpas", "Geladeiras fechadas", "Lixo retirado", "Piso lavado", "Panos no tanque", "Luzes apagadas", "Porta trancada"].map((n) => sn(n, `${n}?`)),
  "Abertura do salão": ["Mesas limpas", "Cadeiras no lugar", "Cardápios na mesa", "Banheiro limpo", "Ar-condicionado ligado", "Música ligada", "Luzes acesas"].map((n) => sn(n, `${n}?`)).concat([itemEditavelNovo("CONTAGEM", { nome: "Mesas prontas", titulo: "Quantas mesas estão prontas?", exigencia: "OPCIONAL" })]),
  "Fechamento do salão": [sn("Mesas organizadas", "As mesas estão organizadas?"), sn("Porta do expositor fecha", "A porta do expositor de bebidas fecha direito?"), sn("Caixa conferido", "O caixa foi conferido?"), itemEditavelNovo("FOTO", { nome: "Foto do salão", titulo: "Fotografe o salão fechado", fotoMin: "1", fotoMax: "2", fotoInstrucao: "Foto do salão" }), sn("Luzes apagadas", "As luzes estão apagadas?")],
  "Conferência do troco": ["Fundo de troco contado", "Maquininha ligada", "Notas pequenas suficientes", "Moedas suficientes", "Caixa aberto"].map((n) => sn(n, `${n}?`)),
};

export async function garantirModelo(ctx: ContextoLoja, nome: string, setorId: string) {
  const ja = await ctx.db.checklistTemplate.findFirst({ where: { nome, estado: "ATIVO" } });
  if (ja) return ja;
  const m: ModeloEditavel = { nome, setorId, objetivo: "", itens: MODELOS[nome] };
  const t = await criarModelo(ctx, { nome, setorId });
  await publicarModelo(ctx, t.id, m);
  return t;
}


// Troca a senha de uma conta que já existe (recuperação: o convite só vale uma vez).
export async function definirSenha(email: string, senha: string) {
  const i = await prisma.appIdentity.findUniqueOrThrow({ where: { email } });
  const r = await prisma.appAccount.updateMany({ where: { userId: i.id, providerId: "credential" }, data: { password: await hashPassword(senha) } });
  if (r.count === 0) throw new Error(`A conta ${email} não tem senha própria para trocar.`);
}
