import { IconeAlerta, IconeCheck, IconeEscudo, IconeInfo, IconePessoa } from "@/components/icones";

// Itens do aviso antes da conversa: texto da fatia A, confirmado pelo CMO em 2026-11-30 (especificação A0). Mudou o
// texto aqui = suba VERSAO_AVISO em src/lib/onboarding/regras.ts, para o titular ler de novo.
const ITENS = (fornecedor: string) => [
  { icone: <IconeInfo />, texto: <>Você vai conversar com o Panduno, um <strong>assistente automático</strong> do sistema, movido por inteligência artificial. Ele não é uma pessoa da equipe.</> },
  { icone: <IconeCheck />, texto: <>Conte como a sua loja funciona. O Panduno monta um resumo e sugere um checklist. <strong>Nada muda na rotina da sua equipe.</strong></> },
  { icone: <IconeEscudo />, texto: <><strong>O que guardamos:</strong> a conversa, enquanto ela está em andamento, para você continuar depois; e o resumo da loja que você confirmar, enquanto ele servir à sua loja.</> },
  { icone: <IconePessoa />, texto: <><strong>Quem vê:</strong> você, titular da loja. A equipe da Panduno vê só o uso e o custo da conversa.</> },
  { icone: <IconeAlerta />, texto: <><strong>Fora do Brasil:</strong> o que você escreve é processado pela <strong>{fornecedor}</strong>, fornecedora de inteligência artificial, fora do Brasil, em geral nos Estados Unidos.</> },
  { icone: <IconeAlerta />, texto: <>Evite enviar dados pessoais de outras pessoas, como CPF, telefone ou informações de saúde da equipe.</> },
];

export function ListaDoAviso({ fornecedor }: { fornecedor: string }) {
  return (
    <ul className="bb-cartao flex flex-col gap-4">
      {ITENS(fornecedor).map((item, i) => (
        <li key={i} className="flex items-start gap-3">
          <span className="mt-0.5 flex-none text-folha-escuro">{item.icone}</span>
          <span>{item.texto}</span>
        </li>
      ))}
    </ul>
  );
}
