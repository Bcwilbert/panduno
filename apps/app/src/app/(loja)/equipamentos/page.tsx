import { exigirAcaoNaPagina } from "@/lib/loja";
import { CATEGORIAS_EQUIPAMENTO, listarEquipamentos } from "@/lib/loja/equipamentos";
import { listarSetores } from "@/lib/loja/setores";
import { pode } from "@/lib/permissoes";
import { FormAcao } from "@/components/form-acao";
import { alternar, criar } from "./actions";

export const metadata = { title: "Equipamentos" };

export default async function EquipamentosPage() {
  const ctx = await exigirAcaoNaPagina("equipamentos.ver");
  const [equipamentos, setores] = await Promise.all([listarEquipamentos(ctx), listarSetores(ctx)]);
  const setoresQuePodeUsar = setores.filter((s) => s.ativo && pode(ctx.ator, "equipamentos.gerir", { setorId: s.id }));
  const podeCriar = setoresQuePodeUsar.length > 0 || pode(ctx.ator, "equipamentos.gerir");
  return (
    <>
      <div>
        <h1 className="text-[28px]">Equipamentos</h1>
        <p className="text-[15px] text-suave">Os equipamentos ativos da loja entram nas conferências do turno.</p>
      </div>
      {podeCriar && (
        <section className="cartao max-w-xl">
          <h2 className="mb-3 text-xl">Novo equipamento</h2>
          <FormAcao acao={criar} rotulo="Cadastrar" sucesso="Equipamento cadastrado.">
            <label className="block text-sm font-semibold">
              Nome
              <input name="nome" required minLength={2} maxLength={60} placeholder="Ex.: Geladeira 1" className="campo mt-1 font-normal" />
            </label>
            <label className="block text-sm font-semibold">
              Categoria
              <select name="categoria" required className="campo mt-1 font-normal">
                {CATEGORIAS_EQUIPAMENTO.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Setor
              <select name="setor" className="campo mt-1 font-normal" required={ctx.papel !== "TITULAR"}>
                {ctx.papel === "TITULAR" && <option value="">Sem setor</option>}
                {setoresQuePodeUsar.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </label>
          </FormAcao>
        </section>
      )}
      <section className="max-w-3xl">
        {equipamentos.length === 0 ? (
          <p className="cartao text-[15px]">Nenhum equipamento cadastrado.</p>
        ) : (
          <div className="cartao overflow-x-auto !p-4">
            <table className="tabela">
              <thead><tr><th>Equipamento</th><th>Categoria</th><th>Setor</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {equipamentos.map((e) => (
                  <tr key={e.id}>
                    <td className="font-semibold">{e.nome}</td>
                    <td>{e.categoria}</td>
                    <td>{e.sector?.nome ?? "—"}</td>
                    <td><span className={`pill ${e.ativo ? "pill-verde" : "pill-bege"}`}>{e.ativo ? "Ativo" : "Desativado"}</span></td>
                    <td>
                      {pode(ctx.ator, "equipamentos.gerir", e.sectorId ? { setorId: e.sectorId } : undefined) && (
                        <form action={alternar.bind(null, e.id)}><button className="text-sm font-semibold underline">{e.ativo ? "Desativar" : "Reativar"}</button></form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
