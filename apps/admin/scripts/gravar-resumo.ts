// Grava o gasto em campanha e os conteúdos publicados de um dia, para o resumo dos produtos no Painel.
// Uso: npm run gravar-resumo -- "produto dia gasto-em-centavos conteúdos" ["produto dia gasto conteúdos" ...]
// Ex.: npm run gravar-resumo -- "checklist 2026-12-29 1850 2" "kit-preco-certo 2026-12-29 0 1"
// Gasto e conteúdos são só daquele dia, não o acumulado. Repetir o dia substitui o que estava gravado.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { gravarRegistros, lerRegistro } from "../src/lib/resumo-produtos";

async function main() {
  const linhas = process.argv.slice(2);
  if (!linhas.length) throw new Error('Uso: npm run gravar-resumo -- "checklist 2026-12-29 1850 2"');
  const registros = linhas.map((l) => lerRegistro(l));
  if (new Set(registros.map((r) => `${r.produto} ${r.dia}`)).size < registros.length) throw new Error("O mesmo produto e dia aparece duas vezes. Nada foi gravado.");
  await gravarRegistros(registros);
  for (const r of registros) console.log(`Gravado: ${r.produto}, ${r.dia}, gasto ${(r.gastoCentavos / 100).toFixed(2).replace(".", ",")}, conteúdos ${r.conteudos}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
