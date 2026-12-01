"use client";

// Cómo se va a ver el carrusel en Instagram: el post con las slides que se
// pasan (flechas, teclado o deslizando), los videos andando solos y en loop,
// y el caption abajo.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CarouselFile } from "@/lib/admin/carousel-shared";
import { cn } from "../kit";

export function IgPreview({ files, caption, handle = "se7enstudio" }: { files: CarouselFile[]; caption: string; handle?: string }) {
  const [cur, setCur] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const x0 = useRef<number | null>(null);
  const n = files.length;
  const go = (i: number) => setCur(Math.max(0, Math.min(n - 1, i)));

  // El video de la slide que se ve arranca de cero; los demás quedan quietos.
  useEffect(() => {
    track.current?.querySelectorAll("video").forEach((v, i) => {
      if (i === cur) {
        v.currentTime = 0;
        v.play().catch(() => {});
      } else v.pause();
    });
  }, [cur]);

  const isVideo = (f: CarouselFile) => f.mime.startsWith("video/");

  return (
    <div
      className="mx-auto w-full max-w-[420px] overflow-hidden rounded-lg border border-[var(--line-strong)] bg-black text-[13px] text-white"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(cur + 1);
        if (e.key === "ArrowLeft") go(cur - 1);
      }}
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="flex size-8 items-center justify-center rounded-full bg-[#0a0a0a] p-1.5 ring-1 ring-[rgba(255,255,255,0.15)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-simbolo.png" alt="" className="w-full" />
        </span>
        <b className="font-semibold">{handle}</b>
      </div>
      <div
        className="relative aspect-[4/5] touch-pan-y overflow-hidden bg-[#111]"
        onPointerDown={(e) => (x0.current = e.clientX)}
        onPointerUp={(e) => {
          if (x0.current === null) return;
          const d = e.clientX - x0.current;
          if (Math.abs(d) > 40) go(cur + (d < 0 ? 1 : -1));
          x0.current = null;
        }}
      >
        <div ref={track} className="flex h-full transition-transform duration-300" style={{ transform: `translateX(-${cur * 100}%)` }}>
          {files.map((f, i) =>
            !f.url ? (
              <div key={f.name} className="flex size-full shrink-0 items-center justify-center text-[rgba(255,255,255,0.5)]">Sin vista</div>
            ) : isVideo(f) ? (
              <video key={f.name} src={f.url} muted loop playsInline autoPlay={i === 0} preload="metadata" className="size-full shrink-0 object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={f.name} src={f.url} alt={`Slide ${i + 1}`} className="size-full shrink-0 object-cover" draggable={false} />
            ),
          )}
        </div>
        {cur > 0 && (
          <button aria-label="Anterior" onClick={() => go(cur - 1)} className="absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(255,255,255,0.85)] text-black shadow">
            <ChevronLeft size={16} />
          </button>
        )}
        {cur < n - 1 && (
          <button aria-label="Siguiente" onClick={() => go(cur + 1)} className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(255,255,255,0.85)] text-black shadow">
            <ChevronRight size={16} />
          </button>
        )}
        <span className="absolute top-3 right-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px]">
          {cur + 1}/{n}
        </span>
        {files[cur] && isVideo(files[cur]) && <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px]">▶ video</span>}
      </div>
      <div className="flex justify-center gap-1 py-2.5">
        {files.map((f, i) => (
          <button key={f.name} aria-label={`Slide ${i + 1}`} onClick={() => go(i)} className={cn("size-1.5 rounded-full", i === cur ? "bg-[#0095f6]" : "bg-[rgba(255,255,255,0.25)]")} />
        ))}
      </div>
      {caption && (
        <p className="max-h-48 overflow-y-auto px-3 pb-3 leading-relaxed whitespace-pre-wrap text-[rgba(255,255,255,0.9)]">
          <b className="font-semibold">{handle}</b> {caption}
        </p>
      )}
    </div>
  );
}
