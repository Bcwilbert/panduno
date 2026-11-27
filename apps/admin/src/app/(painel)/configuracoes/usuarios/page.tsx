import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { AREAS, nivelDe, podeGerirPerfil, ROLES, ROTULO_AREA, ROTULO_ROLE, type Nivel } from "@/lib/permissoes";
import { quando } from "@/lib/datas";
import { resumoStripe } from "@/lib/resumo-stripe";
import { Avatar } from "@/components/avatar";
import { Pill } from "@/components/pill";
import { CartaoStripe } from "@/components/resumo-stripe";
import { BotaoConvidar, BotaoEditar, BotaoReenviar } from "./controles";

export const metadata = { title: "Usuários" };

const TEXTO_NIVEL: Record<Nivel, string> = { tudo: "Tudo", ver: "Só ver", nenhum: "Sem acesso" };
const COLUNAS = ROLES.filter((r) => r !== "OWNER");

export default async function UsuariosPage() {
  const eu = await exigirAcesso("usuarios");
  const [usuarios, sessoes, credenciais, stripe] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.session.groupBy({ by: ["userId"], _max: { createdAt: true, updatedAt: true } }),
    prisma.account.findMany({ where: { providerId: "credential", password: { not: null } }, select: { userId: true } }),
    resumoStripe(),
  ]);
  const ultimoAcesso = new Map(
    sessoes.map((s) => {
      const datas = [s._max.createdAt, s._max.updatedAt].filter((d): d is Date => !!d);
      return [s.userId, new Date(Math.max(...datas.map((d) => d.getTime())))] as const;
    }),
  );
  const comSenha = new Set(credenciais.map((c) => c.userId));
  const perfis = ROLES.filter((r) => podeGerirPerfil(eu.role, r)).map((r) => ({ valor: r, rotulo: ROTULO_ROLE[r] }));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-[640px] flex-col gap-0.5">
          <h2 className="text-2xl">Usuários do painel</h2>
          <p className="text-suave">Pessoas da equipe Panduno que entram neste painel administrativo. Donos de restaurante ficam em Clientes.</p>
        </div>
        <BotaoConvidar perfis={perfis} />
      </div>

      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !pb-3 !pt-2">
        <table className="tabela !min-w-[760px]">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Perfil</th>
              <th>Último acesso</th>
              <th>Situação</th>
              <th className="!text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => {
              const acesso = ultimoAcesso.get(u.id);
              const convidado = u.ativo && !comSenha.has(u.id);
              const gere = podeGerirPerfil(eu.role, u.role);
              return (
                <tr key={u.id}>
                  <td>
                    <span className="flex items-center gap-3 font-semibold"><Avatar nome={u.name} />{u.name}</span>
                  </td>
                  <td>{u.email}</td>
                  <td>{ROTULO_ROLE[u.role]}</td>
                  <td className={acesso ? "" : "text-suave"}>{acesso ? quando(acesso) : "Ainda não entrou"}</td>
                  <td>
                    {!u.ativo ? <Pill tom="bege">Inativo</Pill> : convidado ? <Pill tom="mel">Convite enviado</Pill> : <Pill tom="verde">Ativo</Pill>}
                  </td>
                  <td className="text-right">
                    {gere && (
                      <span className="inline-flex items-center justify-end gap-4">
                        {convidado && <BotaoReenviar id={u.id} nome={u.name} />}
                        <BotaoEditar alvo={{ id: u.id, name: u.name, email: u.email, role: u.role, ativo: u.ativo }} perfis={perfis} ehEu={u.id === eu.id} />
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-5">
        <section className="cartao flex min-w-0 flex-[1_1_520px] flex-col gap-2.5 !rounded-3xl">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-[22px]">O que cada perfil pode fazer</h2>
            <p className="text-sm text-suave">O perfil é escolhido no convite e pode ser trocado em Editar. O Dono pode tudo e é o único que altera chaves de pagamento e outros Donos.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="tabela !min-w-[480px]">
              <thead>
                <tr>
                  <th>Área</th>
                  {COLUNAS.map((r) => <th key={r}>{ROTULO_ROLE[r]}</th>)}
                </tr>
              </thead>
              <tbody>
                {AREAS.map((a) => (
                  <tr key={a}>
                    <td className="font-semibold">{ROTULO_AREA[a]}</td>
                    {COLUNAS.map((r) => {
                      const n = nivelDe(r, a);
                      return (
                        <td key={r} className={n === "tudo" ? "font-semibold" : n === "nenhum" ? "text-suave" : ""}>{TEXTO_NIVEL[n]}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <CartaoStripe r={stripe} comBotao />
      </div>
    </>
  );
}
