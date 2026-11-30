import { prisma } from "@/lib/db";
import { cifrar, decifrar } from "@/lib/cripto";
import { registrarErro } from "@/lib/log";

export async function lerConfig(chave: string): Promise<string | null> {
  const s = await prisma.setting.findUnique({ where: { key: chave } });
  if (!s) return null;
  try {
    return decifrar(s.value);
  } catch (e) {
    registrarErro(`[config] não foi possível decifrar "${chave}":`, e);
    return null;
  }
}

export async function gravarConfig(chave: string, valor: string) {
  const value = cifrar(valor);
  await prisma.setting.upsert({ where: { key: chave }, create: { key: chave, value }, update: { value } });
}

export async function apagarConfig(chave: string) {
  await prisma.setting.deleteMany({ where: { key: chave } });
}
