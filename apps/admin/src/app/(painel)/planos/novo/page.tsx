import { exigirGestor } from "@/lib/sessao";
import { FormPlano } from "../form";

export const metadata = { title: "Novo plano" };

export default async function NovoPlanoPage() {
  await exigirGestor();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Novo plano</h1>
      <FormPlano plano={{ id: null, nome: "", slug: "", descricao: "", preco: "", intervalo: "MONTH", trialDias: 0, recursos: "", ativo: true, destaque: false }} />
    </div>
  );
}
