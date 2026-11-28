"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { Estado } from "@/lib/acao";
import { itemEditavelNovo, type ItemEditavel, type ModeloEditavel } from "@/lib/checklists/modelo";
import type { TipoItem } from "@/lib/checklists/tipos";
import { avaliarItem, validarEntrada } from "@/lib/checklists/avaliar";
import { IconeCamera, IconeMais, IconeSeta2 } from "@/components/icones";

const TIPOS: { v: TipoItem; r: string; ajuda: string }[] = [
  { v: "SIM_NAO", r: "Sim ou não", ajuda: "A bancada foi higienizada?" },
  { v: "TEXTO", r: "Texto", ajuda: "Registre a pendência do turno." },
  { v: "ESCOLHA", r: "Escolha", ajuda: "Embalagem íntegra, danificada ou ausente." },
  { v: "NUMERO", r: "Número com unidade", ajuda: "Temperatura medida, em °C." },
  { v: "CONTAGEM", r: "Contagem", ajuda: "Quantas caixas lacradas há na praça?" },
  { v: "FOTO", r: "Foto", ajuda: "Fotografar a montagem do salão." },
];

type Props = {
  id: string;
  inicial: ModeloEditavel;
  setor: string;
  podeEditar: boolean;
  versaoPublicada: number | null;
  proximaVersao: number;
  agendas: number;
  categorias: string[];
  arquivado: boolean;
  salvar: (id: string, m: ModeloEditavel) => Promise<Estado>;
  publicar: (id: string, m: ModeloEditavel) => Promise<Estado>;
};


export function EditorModelo({ id, inicial, setor, podeEditar, versaoPublicada, proximaVersao, agendas, categorias, arquivado, salvar, publicar }: Props) {
  const [m, setM] = useState<ModeloEditavel>(inicial);
  const [chaves, setChaves] = useState<number[]>(() => inicial.itens.map((_, n) => n));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [aba, setAba] = useState<"editar" | "previa">("editar");
  const [pendente, iniciar] = useTransition();
  const leitura = !podeEditar;

  const mudaModelo = (p: Partial<ModeloEditavel>) => setM((x) => ({ ...x, ...p }));
  const mudaItem = (n: number, p: Partial<ItemEditavel>) => setM((x) => ({ ...x, itens: x.itens.map((i, k) => (k === n ? { ...i, ...p } : i)) }));
  const adicionar = (tipo: TipoItem) => {
    setChaves((c) => [...c, Math.max(-1, ...c) + 1]);
    setM((x) => ({ ...x, itens: [...x.itens, itemEditavelNovo(tipo)] }));
  };
  const remover = (n: number) => {
    setChaves((c) => c.filter((_, k) => k !== n));
    setM((x) => ({ ...x, itens: x.itens.filter((_, k) => k !== n) }));
  };
  const mover = (n: number, d: -1 | 1) => {
    const alvo = n + d;
    if (alvo < 0 || alvo >= m.itens.length) return;
    const troca = <T,>(a: T[]) => {
      const c = [...a];
      [c[n], c[alvo]] = [c[alvo], c[n]];
      return c;
    };
    setChaves(troca);
    setM((x) => ({ ...x, itens: troca(x.itens) }));
  };
  const mudarTipo = (n: number, tipo: TipoItem) => {
    const i = m.itens[n];
    mudaItem(n, { ...itemEditavelNovo(tipo, { nome: i.nome, titulo: i.titulo, exigencia: i.exigencia, aplicabilidade: i.aplicabilidade, categoriaEquip: i.categoriaEquip }) });
  };

  const rodar = (acao: "salvar" | "publicar") =>
    iniciar(async () => {
      setMsg(null);
      setErros({});
      const r = await (acao === "salvar" ? salvar : publicar)(id, m);
      if (r.erros?.length) {
        setErros(Object.fromEntries(r.erros.map((e) => [e.campo, e.mensagem])));
        setMsg({ tipo: "erro", texto: r.erro ?? "Corrija os campos marcados." });
        setAba("editar");
      } else if (r.erro) setMsg({ tipo: "erro", texto: r.erro });
      else setMsg({ tipo: "ok", texto: acao === "salvar" ? "Rascunho salvo. Ele ainda não gera tarefa." : `Versão ${r.versao} publicada. As próximas aberturas já usam esta versão.` });
    });

  const campoErro = (c: string) => (erros[c] ? <p role="alert" className="text-sm font-semibold text-alerta">{erros[c]}</p> : null);
  const ring = (c: string) => (erros[c] ? "!border-alerta" : "");

  const editor = (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="cartao flex flex-col gap-4 !p-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="m-nome" className="rotulo">Nome do checklist</label>
          <input id="m-nome" value={m.nome} disabled={leitura} onChange={(e) => mudaModelo({ nome: e.target.value })} maxLength={80} className={`campo ${ring("nome")}`} />
          {campoErro("nome")}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="rotulo">Setor</span>
          <p className="flex min-h-12 items-center rounded-xl bg-creme px-4 font-semibold">{setor}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="m-obj" className="rotulo">Objetivo <span className="font-normal text-suave">(opcional)</span></label>
          <textarea id="m-obj" value={m.objetivo} disabled={leitura} onChange={(e) => mudaModelo({ objetivo: e.target.value })} maxLength={300} rows={2} className="campo !h-auto py-3" placeholder="Para que serve esta lista?" />
        </div>
      </section>

      <h2 className="text-[21px]">Itens, na ordem em que aparecem</h2>
      {erros.itens && <p role="alert" className="text-sm font-semibold text-alerta">{erros.itens}</p>}
      {m.itens.map((i, n) => {
        const e = (c: string) => erros[`itens.${n}.${c}`];
        const err = (c: string) => (e(c) ? <p role="alert" className="text-sm font-semibold text-alerta">{e(c)}</p> : null);
        const rg = (c: string) => (e(c) ? "!border-alerta" : "");
        const opcoes = i.opcoes.map((o) => o.trim()).filter(Boolean);
        const numerico = i.tipo === "NUMERO" || i.tipo === "CONTAGEM";
        return (
          <article key={chaves[n]} className="flex flex-col gap-4 rounded-[20px] border-2 border-borda bg-white p-4" aria-label={`Item ${n + 1}`}>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-espresso font-bold text-marfim">{n + 1}</span>
              <span className="flex-1 truncate font-semibold">{i.nome.trim() || "Item sem nome"}</span>
              {!leitura && (
                <>
                  <button type="button" onClick={() => mover(n, -1)} disabled={n === 0} aria-label={`Subir o item ${n + 1}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-suave hover:bg-linha/60 disabled:opacity-30"><IconeSeta2 className="rotate-90" /></button>
                  <button type="button" onClick={() => mover(n, 1)} disabled={n === m.itens.length - 1} aria-label={`Descer o item ${n + 1}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-suave hover:bg-linha/60 disabled:opacity-30"><IconeSeta2 className="-rotate-90" /></button>
                  <button type="button" onClick={() => remover(n)} className="btn-leve !h-11 text-alerta" aria-label={`Remover o item ${n + 1}`}>Remover</button>
                </>
              )}
            </div>
            <fieldset disabled={leitura} className="flex min-w-0 flex-col gap-4 border-0 p-0">
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`i${n}-nome`} className="rotulo">Nome curto</label>
                  <input id={`i${n}-nome`} value={i.nome} onChange={(ev) => mudaItem(n, { nome: ev.target.value })} maxLength={80} placeholder="Ex.: Bancadas limpas" className={`campo !h-12 ${rg("nome")}`} />
                  {err("nome")}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`i${n}-tipo`} className="rotulo">Tipo de resposta</label>
                  <select id={`i${n}-tipo`} value={i.tipo} onChange={(ev) => mudarTipo(n, ev.target.value as TipoItem)} className="campo !h-12">
                    {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.r}</option>)}
                  </select>
                  <p className="text-[13px] text-suave">Ex.: {TIPOS.find((t) => t.v === i.tipo)?.ajuda}</p>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`i${n}-titulo`} className="rotulo">Pergunta que a pessoa vê</label>
                <input id={`i${n}-titulo`} value={i.titulo} onChange={(ev) => mudaItem(n, { titulo: ev.target.value })} maxLength={200} placeholder="Ex.: As bancadas estão limpas e higienizadas?" className={`campo !h-12 ${rg("titulo")}`} />
                {err("titulo")}
              </div>
              <div className="flex flex-col gap-1.5 lg:max-w-xs">
                <label htmlFor={`i${n}-exig`} className="rotulo">Importância</label>
                <select id={`i${n}-exig`} value={i.exigencia} onChange={(ev) => mudaItem(n, { exigencia: ev.target.value as ItemEditavel["exigencia"] })} className="campo !h-12">
                  <option value="OBRIGATORIO">Obrigatório</option>
                  <option value="OPCIONAL">Opcional</option>
                  <option value="CRITICO">Crítico (obrigatório; falha abre plano de ação)</option>
                </select>
              </div>

              {i.tipo === "SIM_NAO" && (
                <div className="flex flex-col gap-1.5">
                  <span className="rotulo" id={`i${n}-esp`}>Resposta que conta como aprovada</span>
                  <div role="radiogroup" aria-labelledby={`i${n}-esp`} className="flex gap-2">
                    {[true, false].map((v) => (
                      <button key={String(v)} type="button" role="radio" aria-checked={(i.esperada ?? true) === v} onClick={() => mudaItem(n, { esperada: v })} className={`chip ${((i.esperada ?? true) === v) ? "!border-espresso !bg-espresso !text-marfim" : ""}`}>{v ? "Sim" : "Não"}</button>
                    ))}
                  </div>
                </div>
              )}
              {i.tipo === "TEXTO" && (
                <label className="flex min-h-11 items-start gap-3 text-[15px]">
                  <input type="checkbox" checked={i.revisaoHumana} onChange={(ev) => mudaItem(n, { revisaoHumana: ev.target.checked })} className="mt-1 h-5 w-5 accent-espresso" />
                  <span>A qualidade depende de julgamento: uma pessoa confere a resposta na revisão.</span>
                </label>
              )}
              {i.tipo === "ESCOLHA" && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-ops`} className="rotulo">Opções (uma por linha)</label>
                    <textarea id={`i${n}-ops`} value={i.opcoes.join("\n")} onChange={(ev) => mudaItem(n, { opcoes: ev.target.value.split("\n") })} rows={3} className={`campo !h-auto py-3 ${rg("opcoes")}`} placeholder={"Íntegra\nDanificada\nAusente"} />
                    {err("opcoes")}
                  </div>
                  <fieldset className="flex flex-col gap-1.5 border-0 p-0">
                    <legend className="rotulo">Quais opções são aceitáveis?</legend>
                    {opcoes.length === 0 && <p className="text-sm text-suave">Escreva as opções acima para marcar as aceitáveis.</p>}
                    {opcoes.map((o) => (
                      <label key={o} className="flex min-h-11 items-center gap-3 text-[15px]">
                        <input type="checkbox" checked={i.opcoesAceitas.includes(o)} onChange={(ev) => mudaItem(n, { opcoesAceitas: ev.target.checked ? [...i.opcoesAceitas, o] : i.opcoesAceitas.filter((x) => x !== o) })} className="h-5 w-5 accent-espresso" />
                        {o}
                      </label>
                    ))}
                    {err("opcoesAceitas")}
                  </fieldset>
                </div>
              )}
              {numerico && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {i.tipo === "NUMERO" && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`i${n}-un`} className="rotulo">Unidade</label>
                        <input id={`i${n}-un`} value={i.unidade} onChange={(ev) => mudaItem(n, { unidade: ev.target.value })} maxLength={12} placeholder="°C, kg, L" className={`campo !h-12 ${rg("unidade")}`} />
                        {err("unidade")}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`i${n}-cs`} className="rotulo">Casas decimais</label>
                        <input id={`i${n}-cs`} inputMode="numeric" value={i.casas} onChange={(ev) => mudaItem(n, { casas: ev.target.value })} className={`campo !h-12 ${rg("casas")}`} />
                        {err("casas")}
                      </div>
                    </>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-mn`} className="rotulo">Mínimo <span className="font-normal text-suave">(opcional)</span></label>
                    <input id={`i${n}-mn`} inputMode="decimal" value={i.minimo} onChange={(ev) => mudaItem(n, { minimo: ev.target.value })} className={`campo !h-12 ${rg("minimo")}`} />
                    {err("minimo")}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-mx`} className="rotulo">Máximo <span className="font-normal text-suave">(opcional)</span></label>
                    <input id={`i${n}-mx`} inputMode="decimal" value={i.maximo} onChange={(ev) => mudaItem(n, { maximo: ev.target.value })} className={`campo !h-12 ${rg("maximo")}`} />
                    {err("maximo")}
                  </div>
                  {!i.minimo.trim() && !i.maximo.trim() && (
                    <p className="text-[13px] text-suave sm:col-span-2 lg:col-span-4">
                      {i.exigencia === "OPCIONAL" ? "Sem limites, o valor aparece como “Valor registrado”." : "Sem limites, este item entra na revisão: uma pessoa confere o valor."}
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-creme p-3">
                <p className="rotulo mb-2 flex items-center gap-1.5"><IconeCamera />Foto neste item</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-fmin`} className="text-[14px] font-semibold">Mínimo de fotos</label>
                    <input id={`i${n}-fmin`} inputMode="numeric" value={i.fotoMin} onChange={(ev) => mudaItem(n, { fotoMin: ev.target.value, fotoMax: Number(ev.target.value) > Number(i.fotoMax || 0) ? ev.target.value : i.fotoMax })} className={`campo !h-12 ${rg("fotoMin")}`} />
                    {err("fotoMin")}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-fmax`} className="text-[14px] font-semibold">Máximo de fotos</label>
                    <input id={`i${n}-fmax`} inputMode="numeric" value={i.fotoMax} onChange={(ev) => mudaItem(n, { fotoMax: ev.target.value })} className={`campo !h-12 ${rg("fotoMax")}`} />
                    {err("fotoMax")}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-fins`} className="text-[14px] font-semibold">O que fotografar</label>
                    <input id={`i${n}-fins`} value={i.fotoInstrucao} onChange={(ev) => mudaItem(n, { fotoInstrucao: ev.target.value })} maxLength={120} placeholder="Ex.: Foto do visor" className="campo !h-12" />
                  </div>
                </div>
                <p className="mt-2 text-[13px] text-suave">Deixe 0 e 0 se este item não pede foto. A foto fica privada e a revisão é feita por uma pessoa.</p>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`i${n}-ap`} className="rotulo">Vale para</label>
                  <select id={`i${n}-ap`} value={i.aplicabilidade} onChange={(ev) => mudaItem(n, { aplicabilidade: ev.target.value as ItemEditavel["aplicabilidade"] })} className="campo !h-12">
                    <option value="SETOR">O setor todo (uma vez)</option>
                    <option value="EQUIPAMENTO">Cada equipamento de uma categoria</option>
                  </select>
                </div>
                {i.aplicabilidade === "EQUIPAMENTO" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`i${n}-cat`} className="rotulo">Categoria do equipamento</label>
                    <select id={`i${n}-cat`} value={i.categoriaEquip} onChange={(ev) => mudaItem(n, { categoriaEquip: ev.target.value })} className={`campo !h-12 ${rg("categoriaEquip")}`}>
                      <option value="">Escolha a categoria</option>
                      {categorias.map((c) => <option key={c}>{c}</option>)}
                    </select>
                    {err("categoriaEquip")}
                    <p className="text-[13px] text-suave">Cria um item para cada equipamento ativo dessa categoria no setor. Use {"{equipamento}"} no nome e na pergunta.</p>
                  </div>
                )}
              </div>
            </fieldset>
          </article>
        );
      })}

      {!leitura && (
        <section className="flex flex-col gap-2 rounded-[20px] border-2 border-dashed border-tracejado p-4" aria-label="Adicionar item">
          <h3 className="font-sans text-base font-semibold">Adicionar item</h3>
          <div className="flex flex-wrap gap-2">
            {TIPOS.map((t) => (
              <button key={t.v} type="button" className="chip" onClick={() => adicionar(t.v)}><IconeMais tamanho={16} traco={2.8} />{t.r}</button>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link href="/modelos" className="link-texto text-[15px] no-underline"><IconeSeta2 tamanho={18} />Modelos</Link>
        {arquivado && <span className="pill pill-bege">Arquivado</span>}
      </div>
      <div className="flex flex-col gap-0.5">
        <h1 className="titulo-pagina">{m.nome.trim() || "Novo checklist"}</h1>
        <p className="text-suave">
          {versaoPublicada ? `Publicado: versão ${versaoPublicada}.` : "Ainda não publicado: rascunho não gera tarefa."}{" "}
          {agendas > 0 ? `${agendas} ${agendas === 1 ? "agenda usa" : "agendas usam"} este checklist: a nova versão vale nas próximas aberturas.` : "Nenhuma agenda usa este checklist."}
        </p>
      </div>
      {arquivado && <p className="cartao text-[15px]">Este checklist está arquivado: não abre tarefas novas. O que já foi respondido continua guardado.</p>}
      {leitura && !arquivado && <p className="cartao text-[15px]">Só quem cuida do setor {setor} pode mudar este checklist. Você pode ver como ele aparece no celular.</p>}

      <div role="tablist" aria-label="Editar ou pré-visualizar" className="flex gap-1 rounded-2xl bg-linha p-1 lg:hidden">
        {(["editar", "previa"] as const).map((a) => (
          <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={`min-h-11 flex-1 rounded-xl font-semibold ${aba === a ? "bg-white shadow-sm" : "text-suave"}`}>{a === "editar" ? "Editar" : "Pré-visualizar"}</button>
        ))}
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className={aba === "editar" ? "block" : "hidden lg:block"}>{editor}</div>
        <aside className={`${aba === "previa" ? "block" : "hidden lg:block"} lg:sticky lg:top-6`} aria-label="Pré-visualização no celular">
          <PreviaCelular modelo={m} />
        </aside>
      </div>

      {!leitura && (
        <div className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-[20px] border-2 border-borda bg-white p-3 shadow-lg lg:bottom-4">
          {msg && <p role={msg.tipo === "erro" ? "alert" : "status"} className={`text-sm font-semibold ${msg.tipo === "erro" ? "text-alerta" : "text-salvia-escuro"}`}>{msg.texto}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="btn-sec flex-1" disabled={pendente} onClick={() => rodar("salvar")}>{pendente ? "Salvando..." : "Salvar rascunho"}</button>
            <button type="button" className="btn-cta flex-1" disabled={pendente} onClick={() => rodar("publicar")}>Publicar versão {proximaVersao}</button>
          </div>
        </div>
      )}
    </div>
  );
}

const EQUIP_EXEMPLO = "Geladeira 1";
const trocar = (t: string) => t.replaceAll("{equipamento}", EQUIP_EXEMPLO);

// Celular de mentira com o modelo do jeito que a equipe vai ver, e um campo de teste por item: o resultado vem das
// mesmas regras que valem na execução.
function PreviaCelular({ modelo }: { modelo: ModeloEditavel }) {
  const [amostra, setAmostra] = useState<Record<number, string>>({});
  const regraDe = (i: ItemEditavel) => ({
    tipo: i.tipo,
    exigencia: i.exigencia,
    unidade: i.unidade,
    casas: Number(i.casas || 0),
    minimo: i.minimo.trim() ? i.minimo.trim().replace(",", ".") : null,
    maximo: i.maximo.trim() ? i.maximo.trim().replace(",", ".") : null,
    esperada: i.esperada ?? true,
    opcoes: i.opcoes.map((o) => o.trim()).filter(Boolean),
    opcoesAceitas: i.opcoesAceitas,
    revisaoHumana: i.revisaoHumana,
    fotoMin: Number(i.fotoMin || 0),
  });
  const resultado = (n: number, i: ItemEditavel) => {
    const bruto = amostra[n];
    if (bruto === undefined || bruto === "") return null;
    const regra = regraDe(i);
    const v = validarEntrada(regra, { booleano: bruto === "sim" ? true : bruto === "nao" ? false : null, texto: bruto, escolha: bruto, numero: bruto, inteiro: bruto });
    if (!v.ok) return { texto: v.erro, tom: "pill-mel" };
    const a = avaliarItem(regra, v.resposta, regra.fotoMin > 0 || i.tipo === "FOTO" ? [{ parecer: null }] : []);
    if (a.veredito === "FAILED") return { texto: a.motivo === "ACIMA_DO_LIMITE" ? "Acima do limite" : a.motivo === "ABAIXO_DO_LIMITE" ? "Abaixo do limite" : "Fora do esperado", tom: "pill-vermelho" };
    if (a.veredito === "INCONCLUSIVE") return { texto: "Vai para a revisão", tom: "pill-mel" };
    return { texto: a.motivo === "INFORMATIVO" ? "Valor registrado" : "Dentro do esperado", tom: "pill-verde" };
  };
  return (
    <div className="mx-auto w-full max-w-[390px] rounded-[36px] border-[6px] border-espresso bg-creme p-3 shadow-xl">
      <div className="flex flex-col gap-3 rounded-[26px] px-1 pb-3 pt-2">
        <p className="text-center text-[13px] font-semibold text-suave">Pré-visualização no celular</p>
        <div>
          <p className="text-[13px] font-semibold text-suave">{modelo.itens.length} {modelo.itens.length === 1 ? "item" : "itens"}</p>
          <h2 className="text-[26px] leading-tight">{modelo.nome.trim() || "Novo checklist"}</h2>
          {modelo.objetivo.trim() && <p className="text-[14px] text-suave">{modelo.objetivo.trim()}</p>}
        </div>
        {modelo.itens.length === 0 && <p className="rounded-2xl border-2 border-dashed border-tracejado p-4 text-[14px] text-suave">Adicione itens para ver como a equipe vai responder.</p>}
        <ol className="flex flex-col gap-2">
          {modelo.itens.map((i, n) => {
            const r = resultado(n, i);
            return (
              <li key={n} className="flex flex-col gap-2 rounded-2xl border-2 border-borda bg-white p-3">
                <div className="flex items-start gap-2">
                  <span className="w-5 flex-none pt-0.5 text-sm font-bold text-suave">{n + 1}</span>
                  <span className="flex-1 text-[15px] font-semibold leading-snug">{trocar(i.titulo.trim() || "Pergunta sem texto")}</span>
                  {i.exigencia === "CRITICO" && <span className="rounded-full bg-alerta px-2.5 py-0.5 text-[12px] font-bold text-white">Crítico</span>}
                  {i.exigencia === "OPCIONAL" && <span className="text-[12px] text-suave">Opcional</span>}
                </div>
                {i.aplicabilidade === "EQUIPAMENTO" && <p className="pl-7 text-[13px] text-suave">Um por equipamento de {i.categoriaEquip || "…"} (ex.: {EQUIP_EXEMPLO})</p>}
                <div className="pl-7">
                  {i.tipo === "SIM_NAO" && (
                    <div className="flex gap-2">
                      {(["sim", "nao"] as const).map((v) => (
                        <button key={v} type="button" onClick={() => setAmostra((a) => ({ ...a, [n]: v }))} aria-pressed={amostra[n] === v} className={`chip !h-10 ${amostra[n] === v ? "!border-espresso !bg-espresso !text-marfim" : ""}`}>{v === "sim" ? "Sim" : "Não"}</button>
                      ))}
                    </div>
                  )}
                  {i.tipo === "ESCOLHA" && (
                    <div className="flex flex-wrap gap-2">
                      {i.opcoes.map((o) => o.trim()).filter(Boolean).map((o) => (
                        <button key={o} type="button" onClick={() => setAmostra((a) => ({ ...a, [n]: o }))} aria-pressed={amostra[n] === o} className={`chip !h-10 ${amostra[n] === o ? "!border-espresso !bg-espresso !text-marfim" : ""}`}>{o}</button>
                      ))}
                    </div>
                  )}
                  {(i.tipo === "TEXTO" || i.tipo === "NUMERO" || i.tipo === "CONTAGEM") && (
                    <div className="flex items-center gap-2">
                      <input aria-label={`Teste do item ${n + 1}`} value={amostra[n] ?? ""} onChange={(e) => setAmostra((a) => ({ ...a, [n]: e.target.value }))} inputMode={i.tipo === "TEXTO" ? "text" : "decimal"} placeholder={i.tipo === "TEXTO" ? "Resposta de exemplo" : i.tipo === "NUMERO" ? "Ex.: 9,5" : "Ex.: 0"} className="campo !h-11 !text-[15px]" />
                      {i.tipo === "NUMERO" && <span className="font-bold text-suave">{i.unidade}</span>}
                    </div>
                  )}
                  {(Number(i.fotoMin) > 0 || i.tipo === "FOTO") && <p className="mt-1 flex items-center gap-1.5 text-[13px] text-suave"><IconeCamera tamanho={16} />{i.fotoInstrucao.trim() || "Foto"} · {Number(i.fotoMin) || 1}{Number(i.fotoMax) > Number(i.fotoMin) ? ` a ${i.fotoMax}` : ""} {Number(i.fotoMax) > 1 ? "fotos" : "foto"}</p>}
                  {r && <p className="mt-2"><span className={`pill ${r.tom}`}>{r.texto}</span></p>}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="text-center text-[12px] text-suave">Teste com dados de exemplo: nada disso é salvo.</p>
      </div>
    </div>
  );
}
