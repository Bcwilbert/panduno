import { formatarReaisCompacto } from "@/lib/assinaturas";
import { quando } from "@/lib/datas";
import { resumoProdutos } from "@/lib/resumo-produtos";

const TRACO = <span aria-label="sem número">—</span>;
const reais = (c: number | null) => (c === null ? TRACO : formatarReaisCompacto(c));
const numero = (n: number | null) => (n === null ? TRACO : n.toLocaleString("pt-BR"));
const diaMes = (dia: string) => dia.split("-").reverse().slice(0, 2).join("/");

type Linha = { rotulo: string; detalhe?: string; valor: React.ReactNode };

function Cartao({ nome, aviso, linhas }: { nome: string; aviso?: string | null; linhas: Linha[] }) {
  return (
    <li className="cartao flex flex-col gap-3 !p-5">
      <h4 className="font-titulo text-xl font-semibold leading-tight">{nome}</h4>
      <dl className="flex flex-col">
        {linhas.map((l) => (
          <div key={l.rotulo} className="flex items-baseline justify-between gap-3 border-t-2 border-linha py-2 last:pb-0">
            <dt className="text-[15px] text-suave">
              {l.rotulo}
              {l.detalhe && <span className="text-[13px]"> {l.detalhe}</span>}
            </dt>
            <dd className="whitespace-nowrap font-bold tabular-nums">{l.valor}</dd>
          </div>
        ))}
      </dl>
      {aviso && <p className="text-sm text-suave">{aviso}</p>}
    </li>
  );
}

const Grade = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-3">
    <h3 className="text-[22px]">{titulo}</h3>
    <ul className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr))]">{children}</ul>
  </div>
);

export function ResumoProdutosCarregando() {
  return <p role="status" className="cartao text-suave">Buscando os números dos produtos…</p>;
}

export async function ResumoProdutos({ verPessoas }: { verPessoas: boolean }) {
  const r = await resumoProdutos();
  const gravadas = (p: { gastoCentavos: number | null; conteudos: number | null }): Linha[] => [
    { rotulo: "Gasto em campanha", detalhe: "com imposto", valor: reais(p.gastoCentavos) },
    { rotulo: "Conteúdos publicados", valor: numero(p.conteudos) },
  ];
  const soma: Linha[] = [
    { rotulo: "Vendas", valor: numero(r.soma.vendidos) },
    { rotulo: "Total vendido", valor: reais(r.soma.totalCentavos) },
    { rotulo: "Gasto em campanha", detalhe: "com imposto", valor: reais(r.soma.gastoCentavos) },
  ];
  return (
    <section aria-labelledby="resumo-produtos" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="resumo-produtos" className="text-[26px] leading-[1.1]">Resumo dos produtos</h2>
        <p className="text-[15px] text-suave">Desde o começo.{r.vendasLidasEm && ` Vendas: ${quando(r.vendasLidasEm).toLowerCase()}.`}</p>
        <p className={`text-[15px] ${r.gravados?.velho ? "font-semibold text-alerta" : "text-suave"}`}>
          {r.gravados
            ? `Gasto e conteúdos: até ${diaMes(r.gravados.ateODia)}, atualizados ${quando(r.gravados.em).toLowerCase()}.${r.gravados.velho ? " Podem estar atrasados." : ""}`
            : "Gasto e conteúdos ainda não foram registrados."}
          {r.gravados && r.semRegistro.length > 0 && ` Falta registrar: ${r.semRegistro.join(", ")}.`}
        </p>
      </div>
      {r.avisoStripe && <p role="status" className="rounded-[20px] border-2 border-alerta-borda bg-alerta-claro px-5 py-4 font-semibold text-alerta">{r.avisoStripe}</p>}
      <dl className="cartao grid gap-x-6 !p-5 sm:grid-cols-3">
        {soma.map((l) => (
          <div key={l.rotulo} className="flex items-baseline justify-between gap-3 border-linha py-2 not-first:border-t-2 sm:flex-col sm:justify-start sm:gap-1 sm:py-0 sm:not-first:border-t-0">
            <dt className="text-sm font-semibold text-suave">
              {l.rotulo}
              {l.detalhe && <span className="font-normal"> {l.detalhe}</span>}
            </dt>
            <dd className="whitespace-nowrap font-titulo text-[28px] font-semibold leading-[1.1] sm:text-[36px]">{l.valor}</dd>
          </div>
        ))}
      </dl>
      <Grade titulo="À venda">
        {r.aVenda.map((p) => (
          <Cartao
            key={p.chave}
            nome={p.nome}
            aviso={p.aviso}
            linhas={[{ rotulo: "Preço", valor: reais(p.precoCentavos) }, { rotulo: "Vendidos", valor: numero(p.vendidos) }, { rotulo: "Total vendido", valor: reais(p.totalCentavos) }, ...gravadas(p)]}
          />
        ))}
      </Grade>
      <Grade titulo="Grátis">
        {r.gratis.map((p) => (
          <Cartao key={p.chave} nome={p.nome} linhas={[...(verPessoas ? [{ rotulo: "Pessoas cadastradas", valor: numero(p.pessoas) }] : []), ...gravadas(p)]} />
        ))}
      </Grade>
    </section>
  );
}
