import { useEffect, useRef, type PointerEvent } from "react";
import {
  cellAt,
  cmykAt,
  cmykPercents,
  cmykToRgb,
  chartCmyk,
  RINGS,
  WEDGES,
} from "@/lib/cmyk";

type InkWheelProps = {
  turns: number;
  radius: number;
  opacity: number;
  onPick: (turns: number, radius: number) => void;
  onOpacity: (opacity: number) => void;
};

export function InkWheel({ turns, radius, opacity, onPick, onOpacity }: InkWheelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ink = chartCmyk(turns, radius);
  const pct = cmykPercents(ink);
  const rgb = cmykToRgb(ink);
  const { ring } = cellAt(turns, radius);
  const markRadius = ring === 0 ? 0 : radius;
  const theta = turns * Math.PI * 2 - Math.PI / 2;
  const markLeft = 50 + Math.cos(theta) * markRadius * 50;
  const markTop = 50 + Math.sin(theta) * markRadius * 50;
  const opacityPct = Math.round(opacity * 100);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;

    const draw = () => {
      const css = canvas.clientWidth;
      if (css < 2) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.round(css * dpr);
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const colors = Array.from({ length: RINGS }, (_, ringIndex) =>
        Array.from({ length: WEDGES }, (_, wedge) => cmykToRgb(cmykAt(wedge, ringIndex))),
      );
      const img = ctx.createImageData(size, size);
      const data = img.data;
      const cx = size / 2;
      const cy = size / 2;
      const rMax = size / 2;

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const dist = Math.hypot(dx, dy) / rMax;
          const i = (y * size + x) * 4;
          if (dist > 1) {
            data[i + 3] = 0;
            continue;
          }
          let angle = (Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2);
          if (angle < 0) angle += 1;
          const cell = cellAt(angle, dist);
          const px = colors[cell.ring]?.[cell.wedge];
          if (!px) continue;
          data[i] = px.r;
          data[i + 1] = px.g;
          data[i + 2] = px.b;
          data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    draw();
    return () => cancelAnimationFrame(frame);
  }, []);

  function pick(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    const nextRadius = Math.min(1, Math.hypot(dx, dy) / (rect.width / 2));
    let nextTurns = (Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2);
    if (nextTurns < 0) nextTurns += 1;
    onPick(nextTurns, nextRadius);
  }

  return (
    <div className="ink-pop" role="dialog" aria-label="CMYK color wheel">
      <p className="text-center text-[0.68rem] font-medium tracking-[0.22em] text-muted">CMYK</p>
      <div className="relative mx-auto mt-2 aspect-square w-full">
        <canvas
          ref={canvasRef}
          className="wheel-face h-full w-full touch-none rounded-full"
          aria-label="CMYK color wheel"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            pick(event);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            pick(event);
          }}
        />
        <span
          className="wheel-mark"
          style={{ left: `${markLeft}%`, top: `${markTop}%` }}
        >
          <span className="checker absolute inset-0" />
          <span
            className="absolute inset-0"
            style={{ backgroundColor: `rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${opacity})` }}
          />
        </span>
      </div>
      <p className="mt-2 text-center text-xs font-medium tracking-wide text-ink/80">
        C {pct.c} · M {pct.m} · Y {pct.y} · K {pct.k}
      </p>
      <label className="mt-1 grid grid-cols-[4.6rem_1fr_2.2rem] items-center gap-2 text-sm">
        <span>Opacity</span>
        <input
          className="ink-range"
          type="range"
          min={8}
          max={100}
          step={1}
          value={opacityPct}
          aria-label="Opacity meter"
          onChange={(event) => onOpacity(Number(event.target.value) / 100)}
        />
        <span className="text-right text-muted tabular-nums">{opacityPct}</span>
      </label>
    </div>
  );
}
