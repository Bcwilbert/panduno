// Monta a Loja Modelo (produção): roda DENTRO do container do app, depois que o worker deixou a loja Pronta.
// A loja começa limpa (sem histórico nem execuções inventadas) para o turno ser testado do zero.
// Idempotente: rodar de novo não duplica nada; contas que já existem mantêm a credencial atual.
// Uso: MODELO_TENANT_ID=lj_... [MODELO_FUSO=America/Rio_Branco] [MODELO_SENHA=...] npm run popular-loja-modelo
import "dotenv/config";
import { randomInt } from "node:crypto";
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import { criarSetor } from "../src/lib/loja/setores";
import { criarEquipamento } from "../src/lib/loja/equipamentos";
import { criarAgenda } from "../src/lib/loja/agenda";
import { materializarLoja } from "../src/lib/loja/materializar";
import { dataNoFuso, fusoValido } from "../src/lib/checklists/tempo";
import type { ContextoLoja } from "../src/lib/contexto";
import { ctxDe, garantirModelo, garantirPessoa } from "./comum/cenario";

const tenantId = process.env.MODELO_TENANT_ID ?? "";
if (!/^lj_[0-9a-f]{24}$/.test(tenantId)) throw new Error("Defina MODELO_TENANT_ID (lj_ + 24 hex), impresso pelo npm run loja-modelo da central.");
const fuso = process.env.MODELO_FUSO || "America/Sao_Paulo";
if (!fusoValido(fuso)) throw new Error(`Fuso inválido: ${fuso}`);

// Sem 0/O/1/l/I para ser fácil de digitar no celular.
const ALFA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const gerar = () => process.env.MODELO_SENHA || Array.from({ length: 12 }, () => ALFA[randomInt(ALFA.length)]).join("");

const EQUIPE = [
  { chave: "cozinha", nome: "Carlos (Cozinha)", email: "cozinha@modelo.panduno.com.br", setores: ["Cozinha"], papel: "COLABORADOR" as const, revisor: false },
  { chave: "salao", nome: "Marina (Salão e Caixa)", email: "salao@modelo.panduno.com.br", setores: ["Salão", "Caixa"], papel: "COLABORADOR" as const, revisor: false },
  { chave: "gerente", nome: "Paula (Gerente)", email: "gerente@modelo.panduno.com.br", setores: ["Cozinha", "Salão", "Caixa"], papel: "GERENTE" as const, revisor: true },
];

// Janelas de cada rotina no horário local da loja; sem responsável fixo: a equipe do setor inteira vê e assume.
const ROTINAS: { modelo: string; setor: string; inicio: string; prazo: string }[] = [
  { modelo: "Abertura da cozinha", setor: "Cozinha", inicio: "07:00", prazo: "10:00" },
  { modelo: "Abertura do salão", setor: "Salão", inicio: "10:00", prazo: "11:30" },
  { modelo: "Conferência do troco", setor: "Caixa", inicio: "10:30", prazo: "11:30" },
  { modelo: "Limpeza da chapa e da fritadeira", setor: "Cozinha", inicio: "15:00", prazo: "17:00" },
  { modelo: "Fechamento do salão", setor: "Salão", inicio: "22:00", prazo: "23:30" },
  { modelo: "Fechamento da cozinha", setor: "Cozinha", inicio: "22:00", prazo: "01:00" },
];

async function titular(): Promise<{ email: string; credencial: string | null }> {
  const conv = await prisma.tenantInvite.findFirst({ where: { tenantId, papel: "TITULAR" }, orderBy: { createdAt: "desc" } });
  if (!conv) throw new Error("Convite do titular não encontrado: o worker já abriu a loja?");
  if (conv.usadoEm) return { email: conv.email, credencial: null };
  const msg = await prisma.emailOutbox.findFirstOrThrow({ where: { tenantId, para: conv.email, status: "PENDENTE" }, orderBy: { createdAt: "desc" } });
  const link = (JSON.parse(msg.corpo) as { link: string }).link;
  const cred = gerar();
  await aceitarConvite(link.split("/convite/")[1], { senha: cred });
  // O convite foi aceito aqui: o e-mail com o link não deve sair depois, se o envio for ligado.
  await prisma.emailOutbox.update({ where: { id: msg.id }, data: { status: "ENVIADO", corpo: "" } }).catch(() => undefined);
  return { email: conv.email, credencial: cred };
}

async function setor(ctx: ContextoLoja, nome: string) {
  return (await ctx.db.sector.findUnique({ where: { nome } })) ?? (await criarSetor(ctx, nome));
}

async function main() {
  const loja = await prisma.tenantProjection.findUnique({ where: { tenantId } });
  if (!loja || loja.statusLoja !== "READY") throw new Error(`A loja ${tenantId} ainda não está Pronta (status: ${loja?.statusLoja ?? "sem projeção"}).`);

  const t = await titular();
  const ctx = await ctxDe(t.email, tenantId);
  const db = ctx.db;
  await db.tenantSetting.upsert({ where: { key: "fuso_horario" }, create: { key: "fuso_horario", value: fuso }, update: { value: fuso } });

  const s: Record<string, { id: string }> = {};
  for (const n of ["Cozinha", "Salão", "Caixa"]) s[n] = await setor(ctx, n);
  for (const e of [{ nome: "Geladeira 1", categoria: "Geladeira" }, { nome: "Freezer horizontal", categoria: "Freezer" }]) {
    if (!(await db.equipment.findFirst({ where: { nome: e.nome } }))) await criarEquipamento(ctx, { ...e, sectorId: s.Cozinha.id });
  }

  const contas: { papel: string; email: string; credencial: string }[] = [];
  if (t.credencial) contas.push({ papel: "Titular", email: t.email, credencial: t.credencial });
  for (const p of EQUIPE) {
    const existia = !!(await prisma.appIdentity.findUnique({ where: { email: p.email } }));
    const cred = gerar();
    await garantirPessoa(ctx, { nome: p.nome, email: p.email, setorIds: p.setores.map((n) => s[n].id), revisor: p.revisor, papel: p.papel }, cred);
    if (!existia) contas.push({ papel: p.nome, email: p.email, credencial: cred });
  }

  if (!(await db.tenantSetting.findUnique({ where: { key: "modelo_rotinas" } }))) {
    const hoje = dataNoFuso(new Date(), fuso);
    for (const r of ROTINAS) {
      const m = await garantirModelo(ctx, r.modelo, s[r.setor].id);
      await criarAgenda(ctx, { templateId: m.id, recorrencia: "DIARIA", diasSemana: [], dataPontual: "", inicioHora: r.inicio, prazoHora: r.prazo, responsavelId: "", inicioVigencia: hoje, fimVigencia: "" });
    }
    await db.tenantSetting.create({ data: { key: "modelo_rotinas", value: "1" } });
    console.log(`${ROTINAS.length} rotinas diárias criadas (fuso ${fuso}).`);
  } else {
    console.log("As rotinas já existiam: nada a refazer.");
  }
  const r = await materializarLoja(db, new Date());
  console.log(`Materialização: ${r.criadas} criadas, ${r.abertas} abertas, ${r.atrasadas} atrasadas.`);

  console.log("\nContas novas (anote agora; não ficam gravadas em lugar nenhum):");
  if (contas.length === 0) console.log("  nenhuma: todas já existiam.");
  for (const c of contas) console.log(`  ${c.papel.padEnd(24)} ${c.email.padEnd(34)} ${c.credencial}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
