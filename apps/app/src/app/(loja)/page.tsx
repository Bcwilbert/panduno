import Link from "next/link";
import { exigirLoja } from "@/lib/loja";
import { prisma } from "@/lib/db";
import { pode } from "@/lib/permissoes";

export const metadata = { title: "Hoje" };

type Passo = { feito: boolean; titulo: string; texto: string; href?: string };

// O vazio de Hoje diz o que falta, não só que está vazio. Os checklists chegam na próxima etapa.
export default async function HojePage() {
  const ctx = await exigirLoja();
  const gestor = pode(ctx.ator, "pessoas.ver");

  if (!gestor) {
    const setores = await ctx.db.sector.findMany({ where: { id: { in: ctx.ator.setorIds }, ativo: true }, select: { nome: true } });
    return (
      <>
        <h1 className="text-[28px]">Hoje</h1>
        <section className="cartao max-w-2xl">
          <h2 className="mb-2 text-xl">Você ainda não tem tarefas</h2>
          <p className="text-[15px]">
            {setores.length > 0
              ? `Você faz parte de: ${setores.map((s) => s.nome).join(", ")}. Quando seu gerente publicar uma agenda para o seu setor, a tarefa aparece aqui.`
              : "Você ainda não está em nenhum setor. Peça ao seu gerente para incluir você."}
          </p>
        </section>
      </>
    );
  }

  const [setores, equipamentos, pessoas, convites] = await Promise.all([
    ctx.db.sector.count({ where: { ativo: true } }),
    ctx.db.equipment.count({ where: { ativo: true } }),
    prisma.tenantMembership.count({ where: { tenantId: ctx.tenantId, estado: "ATIVO" } }),
    prisma.tenantInvite.count({ where: { tenantId: ctx.tenantId, usadoEm: null, revogadoEm: null, expiraEm: { gt: new Date() } } }),
  ]);
  const passos: Passo[] = [
    { feito: setores > 0, titulo: "Crie os setores", texto: "Cozinha, Salão, Expedição: cada setor tem sua equipe e suas rotinas.", href: "/setores" },
    { feito: pessoas + convites > 1, titulo: "Convide sua equipe", texto: "Cada pessoa entra só nos setores que você escolher.", href: "/pessoas" },
    { feito: equipamentos > 0, titulo: "Cadastre os equipamentos", texto: "Geladeiras, freezers e fornos entram nas listas de conferência.", href: "/equipamentos" },
    { feito: false, titulo: "Monte o primeiro checklist", texto: "Os checklists e a agenda do turno chegam na próxima etapa. Deixe a base pronta até lá." },
  ];
  return (
    <>
      <div>
        <h1 className="text-[28px]">Hoje</h1>
        <p className="text-[15px] text-suave">Ainda não há tarefas no turno. Veja o que falta para começar.</p>
      </div>
      <ol className="grid max-w-3xl gap-3">
        {passos.map((p, i) => (
          <li key={p.titulo} className="cartao flex items-start gap-4 !p-5">
            <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-full text-[15px] font-bold ${p.feito ? "bg-salvia text-espresso" : "bg-mel-claro text-mel-escuro"}`}>{p.feito ? "✓" : i + 1}</span>
            <div className="flex-1">
              <h2 className="text-lg">{p.titulo}</h2>
              <p className="text-[15px] text-suave">{p.texto}</p>
            </div>
            {p.href && !p.feito && <Link href={p.href} className="btn-sec shrink-0">Abrir</Link>}
            {p.feito && <span className="pill pill-verde">Feito</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
