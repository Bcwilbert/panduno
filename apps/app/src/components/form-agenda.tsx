"use client";

import { useMemo, useState } from "react";
import type { Estado } from "@/lib/acao";
import { FormAcao } from "@/components/form-acao";
import { HORA, diaCurto, horaLocal, proximasOcorrencias, type RegraAgenda } from "@/lib/checklists/tempo";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export type DadosAgenda = {
  templateId?: string;
  recorrencia: "PONTUAL" | "DIARIA" | "SEMANAL";
  diasSemana: number[];
  dataPontual: string;
  inicioHora: string;
  prazoHora: string;
  responsavelId: string;
  inicioVigencia: string;
  fimVigencia: string;
  excecoes?: string[];
};

type Modelo = { id: string; nome: string; setorId: string; setor: string };
type Pessoa = { id: string; nome: string };

// Formulário de agenda com a prévia das próximas ocorrências em horário local da loja, calculada na hora com a mesma
// regra do servidor: a pessoa confere datas e fuso ANTES de salvar.
export function FormAgenda({
  acao,
  rotulo,
  modelos,
  pessoasPorSetor,
  fuso,
  inicial,
  travarModelo = false,
}: {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  rotulo: string;
  modelos: Modelo[];
  pessoasPorSetor: Record<string, Pessoa[]>;
  fuso: string;
  inicial: DadosAgenda;
  travarModelo?: boolean;
}) {
  const [d, setD] = useState<DadosAgenda>(inicial);
  const [agora] = useState(() => new Date());
  const muda = (p: Partial<DadosAgenda>) => setD((x) => ({ ...x, ...p }));
  const modelo = modelos.find((m) => m.id === d.templateId);
  const pessoas = modelo ? (pessoasPorSetor[modelo.setorId] ?? []) : [];
  const virada = HORA.test(d.inicioHora) && HORA.test(d.prazoHora) && d.prazoHora <= d.inicioHora;

  const previa = useMemo(() => {
    if (!HORA.test(d.inicioHora) || !HORA.test(d.prazoHora) || d.inicioHora === d.prazoHora) return null;
    if (d.recorrencia === "SEMANAL" && d.diasSemana.length === 0) return [];
    if (d.recorrencia === "PONTUAL" && !/^\d{4}-\d{2}-\d{2}$/.test(d.dataPontual)) return [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.inicioVigencia)) return [];
    const regra: RegraAgenda = {
      recorrencia: d.recorrencia,
      diasSemana: d.diasSemana,
      dataPontual: d.dataPontual,
      inicioHora: d.inicioHora,
      prazoHora: d.prazoHora,
      fuso,
      inicioVigencia: d.recorrencia === "PONTUAL" ? d.dataPontual : d.inicioVigencia,
      fimVigencia: d.fimVigencia || null,
      excecoes: d.excecoes ?? [],
    };
    return proximasOcorrencias(regra, agora, 6);
  }, [d, fuso, agora]);

  return (
    <FormAcao acao={acao} rotulo={rotulo} limpar={false}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ag-modelo" className="rotulo">Checklist</label>
        {travarModelo ? (
          <>
            <p className="flex min-h-12 items-center rounded-xl bg-creme px-4 font-semibold">{modelo?.nome}</p>
            <input type="hidden" name="templateId" value={d.templateId ?? ""} />
          </>
        ) : (
          <select id="ag-modelo" name="templateId" required value={d.templateId ?? ""} onChange={(e) => muda({ templateId: e.target.value, responsavelId: "" })} className="campo">
            <option value="" disabled>Escolha o checklist</option>
            {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome} · {m.setor}</option>)}
          </select>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ag-rec" className="rotulo">Quando acontece</label>
        <select id="ag-rec" name="recorrencia" value={d.recorrencia} onChange={(e) => muda({ recorrencia: e.target.value as DadosAgenda["recorrencia"] })} className="campo">
          <option value="DIARIA">Todo dia</option>
          <option value="SEMANAL">Em dias da semana</option>
          <option value="PONTUAL">Uma vez só</option>
        </select>
      </div>

      {d.recorrencia === "SEMANAL" && (
        <fieldset className="flex flex-col gap-1.5 border-0 p-0">
          <legend className="rotulo mb-1">Em quais dias</legend>
          <div className="flex flex-wrap gap-2">
            {DIAS.map((nome, n) => {
              const on = d.diasSemana.includes(n);
              return (
                <label key={n} className={`chip !pl-4 ${on ? "!border-espresso !bg-espresso !text-marfim" : ""}`}>
                  <input type="checkbox" name="dia" value={n} checked={on} onChange={() => muda({ diasSemana: on ? d.diasSemana.filter((x) => x !== n) : [...d.diasSemana, n] })} className="sr-only" />
                  {nome}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {d.recorrencia === "PONTUAL" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ag-data" className="rotulo">Data</label>
          <input id="ag-data" type="date" name="dataPontual" value={d.dataPontual} onChange={(e) => muda({ dataPontual: e.target.value })} className="campo" />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ag-ini" className="rotulo">Começa às</label>
          <input id="ag-ini" type="time" name="inicioHora" required value={d.inicioHora} onChange={(e) => muda({ inicioHora: e.target.value })} className="campo" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ag-fim" className="rotulo">Prazo até</label>
          <input id="ag-fim" type="time" name="prazoHora" required value={d.prazoHora} onChange={(e) => muda({ prazoHora: e.target.value })} className="campo" />
        </div>
      </div>
      {virada && <p className="rounded-xl bg-mel-claro p-3 text-[14px] text-mel-escuro">O prazo termina no dia seguinte. O dia da rotina continua sendo o do início.</p>}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ag-resp" className="rotulo">Quem faz</label>
        <select id="ag-resp" name="responsavelId" value={d.responsavelId} onChange={(e) => muda({ responsavelId: e.target.value })} className="campo">
          <option value="">{modelo ? `Equipe do ${modelo.setor} toda` : "Equipe do setor toda"}</option>
          {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>

      {d.recorrencia !== "PONTUAL" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ag-vi" className="rotulo">Vale a partir de</label>
            <input id="ag-vi" type="date" name="inicioVigencia" required value={d.inicioVigencia} onChange={(e) => muda({ inicioVigencia: e.target.value })} className="campo" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ag-vf" className="rotulo">Até <span className="font-normal text-suave">(opcional)</span></label>
            <input id="ag-vf" type="date" name="fimVigencia" value={d.fimVigencia} onChange={(e) => muda({ fimVigencia: e.target.value })} className="campo" />
          </div>
        </div>
      )}

      <section className="rounded-2xl bg-salvia-fundo p-3.5" aria-live="polite" aria-label="Prévia das próximas ocorrências">
        <h3 className="font-sans text-[15px] font-bold">Próximas ocorrências</h3>
        <p className="mb-2 text-[13px] text-suave">Horário da loja ({fuso.replace("_", " ")})</p>
        {previa === null && <p className="text-[14px] text-suave">Preencha o início e o prazo para ver as datas.</p>}
        {previa && previa.length === 0 && <p className="text-[14px] text-suave">Nenhuma ocorrência com essas datas. Confira os dias escolhidos.</p>}
        {previa && previa.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {previa.map((o) => (
              <li key={o.inicio.toISOString()} className="text-[14px]">
                <span className="font-semibold">{diaCurto(o.inicio, fuso)}</span> · {horaLocal(o.inicio, fuso)} até {horaLocal(o.prazo, fuso)}
                {o.prazo.getTime() - o.inicio.getTime() > 0 && horaLocal(o.prazo, fuso) <= horaLocal(o.inicio, fuso) && " (dia seguinte)"}
                {o.avisos.map((a) => <span key={a} className="mt-0.5 block text-[13px] text-mel-escuro">Atenção: {a}.</span>)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </FormAcao>
  );
}
