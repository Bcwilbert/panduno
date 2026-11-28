import { IconeCozinha, IconeEstoque, IconePrecificacao, IconeRevisao } from "@/components/icones";
import type { ModuloChave } from "@/lib/modulos";

// Ícone de cada módulo, usado nos cartões da tela inicial e no seletor. Fica fora de lib/modulos.ts para o catálogo
// continuar sem JSX (os testes e as regras o importam).
export function IconeModulo({ chave, tamanho = 26 }: { chave: ModuloChave; tamanho?: number }) {
  switch (chave) {
    case "CHECKLISTS":
      return <IconeRevisao tamanho={tamanho} />;
    case "ESTOQUE":
      return <IconeEstoque tamanho={tamanho} />;
    case "PRODUCAO":
      return <IconeCozinha tamanho={tamanho} />;
    case "PRECIFICACAO":
      return <IconePrecificacao tamanho={tamanho} />;
  }
}
