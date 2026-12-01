import { PandaCirculo } from "@/components/panda";
import { IconeCheck } from "@/components/icones";

// A3: montando o resultado. Aparece enquanto o servidor monta a tela.
const PASSOS = ["Conferindo o que você confirmou", "Escolhendo o checklist de abertura de caixa", "Separando os pontos de atenção"];

export default function Montando() {
  return (
    <div className="bb-tela flex items-center justify-center px-5">
      <main className="flex w-full max-w-[440px] flex-col items-center gap-5 py-10">
        <PandaCirculo diametro={160} />
        <h1 className="bb-titulo">Montando o resultado</h1>
        <ol className="flex w-full flex-col gap-2">
          {PASSOS.map((p, i) => (
            <li key={p} aria-current={i === 1 ? "step" : undefined} className={`flex h-[52px] items-center gap-3 rounded-2xl px-4 ${i === 0 ? "bg-salvia-fundo" : "bg-white"}`}>
              {i === 0 ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-folha text-white"><IconeCheck tamanho={16} /></span>
              ) : i === 1 ? (
                <span className="gira h-6 w-6 rounded-full border-[3px] border-linha border-t-folha" aria-hidden="true" />
              ) : (
                <span className="h-6 w-6 rounded-full border-2 border-borda" aria-hidden="true" />
              )}
              {p}
            </li>
          ))}
        </ol>
        <p role="status" className="bb-legenda">Leva poucos segundos.</p>
      </main>
    </div>
  );
}
