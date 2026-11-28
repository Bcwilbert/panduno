"use client";

import { useEffect, useRef, useState } from "react";
import { IconeFechar, IconeImagem } from "@/components/icones";

// Prints do chamado: até 3 imagens, 5 MB cada. Imagem grande é reduzida no navegador antes de subir (celular manda foto de
// 10 MB); o servidor confere tudo de novo e tira os metadados.
export const MAX_PRINTS = 3;
export const MAX_BYTES_PRINT = 5 * 1024 * 1024;
const LADO_MAXIMO = 1600;
const ACEITOS = ["image/png", "image/jpeg", "image/webp"];

export type Print = { id: string; arquivo: File; previa: string };

async function reduzir(arquivo: File): Promise<File> {
  if (arquivo.size <= 1.5 * 1024 * 1024) {
    const dim = await medir(arquivo);
    if (!dim || Math.max(dim.w, dim.h) <= 2400) return arquivo;
  }
  try {
    const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * escala));
    c.height = Math.max(1, Math.round(bmp.height * escala));
    const g = c.getContext("2d");
    if (!g) return arquivo;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
    if (!blob || blob.size >= arquivo.size) return arquivo;
    return new File([blob], arquivo.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return arquivo;
  }
}

async function medir(arquivo: File): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(arquivo);
    const r = { w: bmp.width, h: bmp.height };
    bmp.close();
    return r;
  } catch {
    return null;
  }
}

export function usePrints() {
  const [prints, setPrints] = useState<Print[]>([]);
  const [erro, setErro] = useState("");
  const ref = useRef<Print[]>([]);
  useEffect(() => {
    ref.current = prints;
  }, [prints]);
  useEffect(() => () => ref.current.forEach((p) => URL.revokeObjectURL(p.previa)), []);

  async function adicionar(lista: FileList | null) {
    if (!lista) return;
    setErro("");
    const novos: Print[] = [];
    for (const f of Array.from(lista)) {
      if (prints.length + novos.length >= MAX_PRINTS) {
        setErro(`Você pode anexar até ${MAX_PRINTS} prints.`);
        break;
      }
      if (!ACEITOS.includes(f.type)) {
        setErro("Use imagens PNG, JPEG ou WebP.");
        continue;
      }
      const pronto = await reduzir(f);
      if (pronto.size > MAX_BYTES_PRINT) {
        setErro("Cada print pode ter até 5 MB.");
        continue;
      }
      novos.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, arquivo: pronto, previa: URL.createObjectURL(pronto) });
    }
    if (novos.length) setPrints((atual) => [...atual, ...novos]);
  }
  function remover(id: string) {
    setErro("");
    setPrints((atual) => {
      const alvo = atual.find((p) => p.id === id);
      if (alvo) URL.revokeObjectURL(alvo.previa);
      return atual.filter((p) => p.id !== id);
    });
  }
  return { prints, erro, adicionar, remover };
}

export function CampoPrints({ estado, desabilitado }: { estado: ReturnType<typeof usePrints>; desabilitado?: boolean }) {
  const entrada = useRef<HTMLInputElement>(null);
  const { prints, erro, adicionar, remover } = estado;
  return (
    <div className="flex flex-col gap-2">
      <span className="rotulo">Prints (opcional)</span>
      <div className="flex flex-wrap items-center gap-2">
        {prints.map((p, n) => (
          <div key={p.id} className="relative h-[72px] w-[72px] flex-none overflow-hidden rounded-xl border-2 border-borda bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.previa} alt={`Print ${n + 1} anexado`} className="h-full w-full object-cover" />
            <button type="button" onClick={() => remover(p.id)} disabled={desabilitado} aria-label={`Remover print ${n + 1}`} className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-espresso/85 text-marfim">
              <IconeFechar tamanho={14} traco={3} />
            </button>
          </div>
        ))}
        {prints.length < MAX_PRINTS && (
          <button type="button" className="btn-leve !h-[72px] flex-col !gap-0.5 !px-3 text-[13px]" onClick={() => entrada.current?.click()} disabled={desabilitado}>
            <IconeImagem tamanho={22} />
            Anexar
          </button>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Escolher prints"
        onChange={(e) => {
          void adicionar(e.target.files);
          e.target.value = "";
        }}
      />
      <p className="text-[13px] text-suave">Até {MAX_PRINTS} imagens (PNG, JPEG ou WebP), 5 MB cada.</p>
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
    </div>
  );
}

export async function enviarMultipart(url: string, campos: Record<string, string>, prints: Print[]): Promise<{ ok: true; dados: Record<string, string> } | { ok: false; erro: string }> {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  for (const p of prints) form.append("imagens", p.arquivo, p.arquivo.name);
  try {
    const r = await fetch(url, { method: "POST", body: form });
    const corpo = (await r.json().catch(() => ({}))) as Record<string, string>;
    if (!r.ok) return { ok: false, erro: corpo.erro ?? "Não foi possível enviar agora. Tente de novo em instantes." };
    return { ok: true, dados: corpo };
  } catch {
    return { ok: false, erro: "Sem conexão com o servidor. Confira a internet e tente de novo." };
  }
}
