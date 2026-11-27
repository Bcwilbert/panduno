"use client";

import { useActionState, useState, useTransition } from "react";
import { CaixaLink } from "@/components/caixa-link";
import { IconeMais } from "@/components/icones";
import { Modal } from "@/components/modal";
import { convidar, editarUsuario, reenviarConvite, type EstadoConvite } from "./actions";

export type OpcaoPerfil = { valor: string; rotulo: string };

function ResultadoConvite({ r, aoFechar }: { r: EstadoConvite; aoFechar: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px]">
        {r.email === "enviado"
          ? <>Convite enviado por e-mail para <strong>{r.para}</strong>. Se preferir, o link também está abaixo.</>
          : r.email === "falhou"
            ? <>Não foi possível enviar o e-mail. Mande o link abaixo para <strong>{r.para}</strong> por WhatsApp ou outro meio.</>
            : <>O envio por e-mail não está configurado neste servidor. Mande o link abaixo para <strong>{r.para}</strong>.</>}
      </p>
      <CaixaLink link={r.link!} />
      <p className="text-sm text-suave">O link vale por 7 dias e só pode ser usado uma vez. Quem abrir define a própria senha.</p>
      <div className="flex justify-end"><button className="btn" onClick={aoFechar}>Pronto</button></div>
    </div>
  );
}

function FormConvite({ perfis, aoFechar }: { perfis: OpcaoPerfil[]; aoFechar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoConvite, FormData>(convidar, {});
  if (estado.ok) return <ResultadoConvite r={estado} aoFechar={aoFechar} />;
  return (
    <form action={acao} className="flex flex-col gap-3">
      <label className="text-sm font-semibold">Nome<input name="name" required autoComplete="off" className="campo mt-1 font-normal" /></label>
      <label className="text-sm font-semibold">E-mail<input name="email" type="email" required autoComplete="off" className="campo mt-1 font-normal" /></label>
      <label className="text-sm font-semibold">Perfil
        <select name="role" defaultValue="COMERCIAL" className="campo mt-1 font-normal">
          {perfis.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
        </select>
      </label>
      {estado.erro && <p role="alert" className="text-sm text-alerta">{estado.erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-sec" onClick={aoFechar}>Cancelar</button>
        <button className="btn-cta" disabled={pendente}>{pendente ? "Criando..." : "Criar convite"}</button>
      </div>
    </form>
  );
}

export function BotaoConvidar({ perfis }: { perfis: OpcaoPerfil[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn-cta !h-[52px] !pl-4 !pr-[22px]" onClick={() => setAberto(true)}><IconeMais />Convidar usuário</button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Convidar usuário">
        <FormConvite perfis={perfis} aoFechar={() => setAberto(false)} />
      </Modal>
    </>
  );
}

export function BotaoReenviar({ id, nome }: { id: string; nome: string }) {
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState<EstadoConvite | null>(null);
  const [pendente, iniciar] = useTransition();
  return (
    <>
      <button
        className="link-forte disabled:opacity-50"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            try {
              setR(await reenviarConvite(id));
            } catch (e) {
              setR({ erro: e instanceof Error ? e.message : "Não foi possível gerar o convite." });
            }
            setAberto(true);
          })
        }
      >
        {pendente ? "Gerando..." : "Reenviar convite"}
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={`Convite para ${nome}`}>
        {r?.ok ? (
          <ResultadoConvite r={r} aoFechar={() => setAberto(false)} />
        ) : (
          <>
            <p role="alert" className="text-[15px] text-alerta">{r?.erro}</p>
            <div className="flex justify-end"><button className="btn" onClick={() => setAberto(false)}>Fechar</button></div>
          </>
        )}
      </Modal>
    </>
  );
}

type Alvo = { id: string; name: string; email: string; role: string; ativo: boolean };

function FormEditar({ alvo, perfis, ehEu, aoFechar }: { alvo: Alvo; perfis: OpcaoPerfil[]; ehEu: boolean; aoFechar: () => void }) {
  const [role, setRole] = useState(alvo.role);
  const [ativo, setAtivo] = useState(alvo.ativo);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-suave">{alvo.name} · {alvo.email}</p>
      <label className="text-sm font-semibold">Perfil
        <select value={role} onChange={(e) => setRole(e.target.value)} disabled={ehEu} className="campo mt-1 font-normal">
          {perfis.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} disabled={ehEu} className="h-4 w-4" />
        Pode entrar no painel
      </label>
      {!ativo && alvo.ativo && <p className="text-sm text-suave">Ao desativar, a pessoa é desconectada na hora.</p>}
      {ehEu && <p className="text-sm text-suave">Você não pode mudar o próprio perfil nem se desativar.</p>}
      {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-sec" onClick={aoFechar}>Cancelar</button>
        <button
          className="btn"
          disabled={pendente || ehEu || (role === alvo.role && ativo === alvo.ativo)}
          onClick={() =>
            iniciar(async () => {
              try {
                const r = await editarUsuario(alvo.id, role, ativo);
                if (r.ok) aoFechar();
                else setErro(r.erro ?? "Não foi possível salvar.");
              } catch (e) {
                setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
              }
            })
          }
        >
          {pendente ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );
}

export function BotaoEditar({ alvo, perfis, ehEu }: { alvo: Alvo; perfis: OpcaoPerfil[]; ehEu: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="link-forte" onClick={() => setAberto(true)}>Editar</button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Editar usuário">
        <FormEditar alvo={alvo} perfis={perfis} ehEu={ehEu} aoFechar={() => setAberto(false)} />
      </Modal>
    </>
  );
}
