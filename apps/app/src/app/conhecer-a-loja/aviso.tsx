import { IconeAlerta, IconeCheck, IconeEscudo, IconeInfo, IconeLapis, IconePessoa } from "@/components/icones";

// Itens do aviso antes da conversa: texto da fatia A, confirmado pelo CMO em 2026-11-30 (especificação A0), com o ajuste
// do critério D3 do ticket 09 (item 3 novo e "Corrigir"). Mudou o texto aqui = suba VERSAO_AVISO em
// src/lib/onboarding/regras.ts, para o titular ler de novo. A frase "O resto da conversa é apagado." vale porque a
// conclusão apaga o excedente e fecha a conversa (testes do 07 e do 09 em onboarding-retrato-integracao.test.ts).
const ITENS = (fornecedor: string) => [
  { icone: <IconeInfo />, texto: <>Você vai conversar com o Panduno, um <strong>assistente automático</strong> do sistema, movido por inteligência artificial. Ele não é uma pessoa da equipe.</> },
  { icone: <IconeCheck />, texto: <>Conte como a sua loja funciona. O Panduno monta um resumo e sugere um checklist. <strong>Nada muda na rotina da sua equipe.</strong></> },
  { icone: <IconeEscudo />, texto: <><strong>O que guardamos:</strong> a conversa, enquanto ela está em andamento, para você continuar depois. Ao concluir, fica só o resumo que você confirmar, com os trechos da conversa que o comprovam, enquanto ele servir à sua loja. O resto da conversa é apagado.</> },
  { icone: <IconeLapis />, texto: <><strong>Corrigir:</strong> você confere o resumo e pode corrigir o que quiser, antes e depois de confirmar.</> },
  { icone: <IconePessoa />, texto: <><strong>Quem vê:</strong> você, titular da loja. A equipe da Panduno vê só o uso e o custo da conversa.</> },
  { icone: <IconeAlerta />, texto: <><strong>Fora do Brasil:</strong> o que você escreve é processado pela <strong>{fornecedor}</strong>, fornecedora de inteligência artificial, fora do Brasil, em geral nos Estados Unidos.</> },
  { icone: <IconeAlerta />, texto: <>Evite enviar dados pessoais de outras pessoas, como CPF, telefone ou informações de saúde da equipe.</> },
];

export function ListaDoAviso({ fornecedor }: { fornecedor: string }) {
  return (
    <ul className="bb-cartao flex flex-col gap-4">
      {ITENS(fornecedor).map((item, i) => (
        <li key={i} className="flex items-start gap-3">
          {/* Caixa fixa de 20 px: os ícones têm desenhos de larguras diferentes e o texto começa sempre no mesmo ponto. */}
          <span className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center text-folha-escuro [&>svg]:h-5 [&>svg]:w-5">{item.icone}</span>
          <span>{item.texto}</span>
        </li>
      ))}
    </ul>
  );
}
