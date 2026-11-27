"use client";

import { useRouter } from "next/navigation";
import { IconeSeta } from "@/components/icones";
import { PERIODOS } from "@/lib/datas";


export function SeletorPeriodo({ atual }: { atual: number }) {
  const router = useRouter();
  return (
    <div className="relative">
      <select
        aria-label="Período"
        value={atual}
        onChange={(e) => router.push(`/?periodo=${e.target.value}`)}
        className="h-11 cursor-pointer appearance-none rounded-xl border-2 border-espresso bg-white pl-4 pr-10 text-[15px] font-semibold text-espresso outline-none focus-visible:ring-2 focus-visible:ring-mel/60"
      >
        {PERIODOS.map((d) => (
          <option key={d} value={d}>Últimos {d} dias</option>
        ))}
      </select>
      <IconeSeta className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
    </div>
  );
}
