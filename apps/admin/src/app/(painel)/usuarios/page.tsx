import { prisma } from "@/lib/db";
import { exigirGestor } from "@/lib/sessao";
import { formatarData } from "@/lib/leads";
import { BotaoAtivo, FormNovoUsuario } from "./controles";

export const metadata = { title: "Usuários" };

const ROTULO = { OWNER: "Proprietário", ADMIN: "Administrador", SUPPORT: "Suporte" } as const;

export default async function UsuariosPage() {
  const eu = await exigirGestor();
  const usuarios = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Usuários</h1>
      <FormNovoUsuario podeCriarAdmin={eu.role === "OWNER"} />
      <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Papel</th>
              <th className="px-4 py-3">Situação</th>
              <th className="px-4 py-3">Criado em</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/10">
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium">{u.name}</td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">{ROTULO[u.role]}</td>
                <td className="px-4 py-3">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${u.ativo ? "bg-salvia/40" : "bg-terracota/20 text-terracota"}`}>
                    {u.ativo ? "Ativo" : "Desativado"}
                  </span>
                </td>
                <td className="px-4 py-3 text-espresso/70">{formatarData(u.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {u.id !== eu.id && (eu.role === "OWNER" || u.role === "SUPPORT") && <BotaoAtivo id={u.id} ativo={u.ativo} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
