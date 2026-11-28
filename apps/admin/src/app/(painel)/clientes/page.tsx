import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { formatarWhatsapp } from "@/lib/leads";
import { rotuloStatus } from "@/lib/assinaturas";
import { STATUS_LOJA } from "@/lib/lojas";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";

export const metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await exigirAcesso("clientes");
  const { q = "" } = await searchParams;
  const termo = q.trim();
  const clientes = await prisma.client.findMany({
    where: termo
      ? { OR: [{ nome: { contains: termo, mode: "insensitive" } }, { contato: { contains: termo, mode: "insensitive" } }, { email: { contains: termo, mode: "insensitive" } }] }
      : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { tenantRegistry: { select: { id: true, status: true } }, subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } },
  });
  return (
    <>
      <Cabecalho titulo="Clientes" subtitulo="Restaurantes que já assinaram o Panduno e o acesso de cada um." />
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por restaurante, responsável ou e-mail" aria-label="Buscar clientes" className="campo max-w-md" />
        <button className="btn-sec">Buscar</button>
        {termo && <Link href="/clientes" className="btn-sec">Limpar</Link>}
      </form>
      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !py-2">
        <table className="tabela">
          <thead>
            <tr>
              <th>Restaurante</th>
              <th>Responsável</th>
              <th>WhatsApp</th>
              <th>Plano</th>
              <th>Assinatura</th>
              <th>Loja</th>
              <th>Acesso</th>
            </tr>
          </thead>
          <tbody>
            {clientes.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <VazioExplicado titulo={termo ? "Nenhum cliente encontrado" : "Ainda não há clientes"}>
                    {termo
                      ? "Confira a grafia ou limpe a busca."
                      : "Eles aparecem aqui quando alguém inicia uma assinatura pela página /assinar."}
                  </VazioExplicado>
                </td>
              </tr>
            )}
            {clientes.map((c) => {
              const s = c.subscriptions[0];
              const st = s ? rotuloStatus(s.status) : null;
              const loja = c.tenantRegistry;
              return (
                <tr key={c.id}>
                  <td className="font-semibold"><Link href={`/clientes/${c.id}`} className="underline decoration-espresso/30 hover:decoration-espresso">{c.nome}</Link>{c.modelo && <Pill tom="mel" className="ml-2">Loja modelo</Pill>}</td>
                  <td>{c.contato}<div className="text-sm text-suave">{c.email}</div></td>
                  <td>{formatarWhatsapp(c.whatsapp)}</td>
                  <td>{c.modelo ? "Loja modelo" : (s?.plan.nome ?? "—")}</td>
                  <td>{c.modelo ? "Sem assinatura" : st ? <Pill tom={st.tom}>{st.rotulo}</Pill> : "—"}</td>
                  <td>
                    {loja ? (
                      <>
                        <Pill tom={STATUS_LOJA[loja.status].tom}>{STATUS_LOJA[loja.status].rotulo}</Pill>
                        <div className="text-sm text-suave">{loja.id}</div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td><Pill tom={c.acessoLiberado ? "verde" : "vermelho"}>{c.acessoLiberado ? "Liberado" : "Bloqueado"}</Pill></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
