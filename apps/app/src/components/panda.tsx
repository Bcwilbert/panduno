// Ilustração do panda (public/mascote.png: o mascote da marca, recortado do arquivo de referência do kit) no círculo âmbar.
export function PandaCirculo({ diametro }: { diametro: number }) {
  return (
    <div className="flex items-end justify-center overflow-hidden rounded-full bg-iniciais" style={{ width: diametro, height: diametro }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mascote.png" alt="Mascote do Panduno" style={{ width: diametro * 0.787, marginBottom: -diametro * 0.034 }} />
    </div>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo-horizontal.svg" alt="Panduno" className={`h-12 w-[154px] ${className}`} />;
}

export function Simbolo({ tamanho, className = "" }: { tamanho: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/simbolo.svg" alt="Panduno" width={tamanho} height={tamanho} className={className} />;
}
