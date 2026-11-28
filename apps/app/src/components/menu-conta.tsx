"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/avatar";
import { Dialogo } from "@/components/dialogo";
import { IconeAssinatura, IconeSair, IconeSetaDireita, IconeSuporte, IconeTrocar } from "@/components/icones";
import { Sair } from "@/components/sair";

// Menu do avatar no celular: abre uma folha com o que não cabe na barra de baixo.
type Dados = {
  nome: string;
  papel: string;
  loja: string;
  mostrarAssinatura: boolean;
  varias: boolean;
  hrefSuporte: string;
  // O que não coube na barra de baixo: o celular leva tudo para cá.
  extras?: { href: string; rotulo: string; icone: React.ReactNode }[];
};

export function MenuConta(d: Dados) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} aria-haspopup="dialog" aria-label="Sua conta e menu" className="rounded-full focus-visible:outline-offset-4">
        <Avatar nome={d.nome} tamanho={44} />
      </button>
      <FolhaConta {...d} aberto={aberto} aoFechar={() => setAberto(false)} />
    </>
  );
}

export function FolhaConta({ nome, papel, loja, mostrarAssinatura, varias, hrefSuporte, extras = [], aberto, aoFechar: fechar }: Dados & { aberto: boolean; aoFechar: () => void }) {
  const linha = "flex min-h-[52px] items-center justify-between gap-3 border-b-2 border-linha px-1 font-semibold last:border-b-0";
  return (
    <>
      <Dialogo aberto={aberto} aoFechar={fechar} titulo="Sua conta" folha>
        <div className="mb-3 flex items-center gap-3">
          <Avatar nome={nome} tamanho={48} />
          <div className="min-w-0">
            <p className="truncate font-bold">{nome}</p>
            <p className="truncate text-sm text-suave">{papel} · {loja}</p>
          </div>
        </div>
        <nav aria-label="Conta" className="rounded-[20px] border-2 border-borda bg-white px-4">
          {extras.map((x) => (
            <Link key={x.href} href={x.href} onClick={fechar} className={linha}>
              <span className="flex items-center gap-3">{x.icone}{x.rotulo}</span>
              <IconeSetaDireita className="text-suave" />
            </Link>
          ))}
          {mostrarAssinatura && (
            <Link href="/assinatura" onClick={fechar} className={linha}>
              <span className="flex items-center gap-3"><IconeAssinatura />Minha assinatura</span>
              <IconeSetaDireita className="text-suave" />
            </Link>
          )}
          <a href={hrefSuporte} onClick={fechar} className={linha}>
            <span className="flex items-center gap-3"><IconeSuporte />Falar com o suporte</span>
            <IconeSetaDireita className="text-suave" />
          </a>
          {varias && (
            <Link href="/lojas" onClick={fechar} className={linha}>
              <span className="flex items-center gap-3"><IconeTrocar />Trocar de loja</span>
              <IconeSetaDireita className="text-suave" />
            </Link>
          )}
          <Sair aoSair={fechar} className={`${linha} w-full text-left text-alerta`}>
            <span className="flex items-center gap-3"><IconeSair />Sair</span>
          </Sair>
        </nav>
      </Dialogo>
    </>
  );
}
