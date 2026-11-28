import { notFound } from "next/navigation";
import { exigirAcaoNaPagina } from "@/lib/loja";
import { categoriasDeEquipamento, obterModelo } from "@/lib/loja/modelos";
import { EditorModelo } from "@/components/editor-modelo";
import { publicar, salvar } from "../actions";

export const metadata = { title: "Modelo de checklist" };

export default async function ModeloPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcaoNaPagina("modelos.ver", "CHECKLISTS");
  const { id } = await params;
  const m = await obterModelo(ctx, id);
  if (!m) notFound();
  return (
    <EditorModelo
      id={m.id}
      inicial={m.modelo}
      setor={m.setor}
      podeEditar={m.podeEditar}
      versaoPublicada={m.versaoPublicada}
      proximaVersao={m.proximaVersao}
      agendas={m.agendas}
      categorias={await categoriasDeEquipamento(ctx)}
      arquivado={m.estado === "ARQUIVADO"}
      salvar={salvar}
      publicar={publicar}
    />
  );
}
