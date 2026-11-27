import { exigirAcesso } from "@/lib/sessao";
import { Cabecalho } from "@/components/cabecalho";
import { FormPlano } from "../form";

export const metadata = { title: "Novo plano" };

export default async function NovoPlanoPage() {
  await exigirAcesso("planos", "tudo");
  return (
    <>
      <Cabecalho titulo="Novo plano" subtitulo="Defina o preço e o que está incluso. Ao salvar, o plano também é criado na Stripe." />
      <FormPlano plano={{ id: null, nome: "", slug: "", descricao: "", preco: "", intervalo: "MONTH", trialDias: 0, fidelidadeMeses: 0, recursos: "", ativo: true, destaque: false }} />
    </>
  );
}
