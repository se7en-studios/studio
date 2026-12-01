import type { CarouselStatus } from "@/lib/admin/carousel-shared";
import { cn } from "../kit";

export const TONE: Record<CarouselStatus, string> = {
  borrador: "bg-white/30",
  en_cola: "bg-amber-300 animate-pulse",
  generando: "bg-amber-300 animate-pulse",
  listo: "bg-emerald-400",
  error: "bg-red-400",
};

/** El estado de un carrusel: un punto de color y la palabra. */
export function StatusDot({
  status,
  label,
}: {
  status: CarouselStatus;
  label: string;
}) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-2.5 py-0.5 font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
      <span className={cn("size-1.5 rounded-full", TONE[status])} />
      {label}
    </span>
  );
}
