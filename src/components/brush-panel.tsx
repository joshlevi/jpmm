import { useRef, type ReactNode } from "react";
import type { BrushTool, PressureCurve } from "@/lib/splatter";
import { pressureForce, pressureInk, throwDistance } from "@/lib/splatter";

type BrushPanelProps = {
  tool: BrushTool;
  spin: number;
  curve: PressureCurve;
  penSize: number;
  penFlow: number;
  penTilt: number;
  speedDyn: number;
  drag: number;
  onTool: (tool: BrushTool) => void;
  onSpin: (spin: number) => void;
  onCurve: (curve: PressureCurve) => void;
  onPenSize: (size: number) => void;
  onPenFlow: (flow: number) => void;
  onPenTilt: (tilt: number) => void;
  onSpeed: (amount: number) => void;
  onDrag: (amount: number) => void;
};

function spinWords(spin: number) {
  const mag = Math.abs(spin);
  if (mag < 0.04) return "Still. The can only drips.";
  const vigor = mag < 0.34 ? "Easy" : mag < 0.67 ? "Firm" : "Vigorous";
  const dir = spin > 0 ? "clockwise" : "counterclockwise";
  return `${vigor} ${dir}`;
}

export function BrushPanel({
  tool,
  spin,
  curve,
  penSize,
  penFlow,
  penTilt,
  speedDyn,
  drag,
  onTool,
  onSpin,
  onCurve,
  onPenSize,
  onPenFlow,
  onPenTilt,
  onSpeed,
  onDrag,
}: BrushPanelProps) {
  const reach = Math.round(throwDistance(spin));

  return (
    <div className="ink-pop" role="dialog" aria-label="Brushes and paint can">
      <p className="text-center text-[0.68rem] font-medium tracking-[0.22em] text-muted">BRUSH</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <ToolChoice
          label="Thin"
          pressed={tool === "thin"}
          onClick={() => onTool("thin")}
        >
          <ThinMark />
        </ToolChoice>
        <ToolChoice
          label="Thick"
          pressed={tool === "thick"}
          onClick={() => onTool("thick")}
        >
          <ThickMark />
        </ToolChoice>
        <ToolChoice
          label="Can"
          pressed={tool === "can"}
          onClick={() => onTool("can")}
        >
          <CanMark />
        </ToolChoice>
      </div>
      {tool === "can" ? (
        <div className="mt-3">
          <div className="flex justify-between text-[0.7rem] font-medium tracking-wide text-muted">
            <span>Counterclockwise</span>
            <span>Clockwise</span>
          </div>
          <div className="relative mt-1">
            <div className="spin-track" aria-hidden>
              <span
                className="spin-fill"
                style={{
                  left: spin >= 0 ? "50%" : `${50 + spin * 50}%`,
                  width: `${Math.abs(spin) * 50}%`,
                }}
              />
              <span className="spin-center" />
            </div>
            <input
              className="ink-range spin-range"
              type="range"
              min={-100}
              max={100}
              step={1}
              value={Math.round(spin * 100)}
              aria-label="Spin power, counterclockwise to clockwise"
              onChange={(event) => onSpin(Number(event.target.value) / 100)}
            />
          </div>
          <p className="mt-1 text-center text-sm">{spinWords(spin)}</p>
          <p className="mt-0.5 text-center text-xs text-muted">
            {reach === 0
              ? "No fling. Swing it and the can drips."
              : `Centripetal throw ${reach}px`}
          </p>
        </div>
      ) : (
        <>
          <p className="mt-3 text-center text-sm text-ink/80">
            {tool === "thin"
              ? "Fine hairs. Small drops, a narrow trail."
              : "Broad bristles. Fat marks and heavy drips."}
          </p>
          <PressureSettings
            curve={curve}
            penSize={penSize}
            penFlow={penFlow}
            penTilt={penTilt}
            onCurve={onCurve}
            onPenSize={onPenSize}
            onPenFlow={onPenFlow}
            onPenTilt={onPenTilt}
          />
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-center text-[0.68rem] font-medium tracking-[0.22em] text-muted">DYNAMICS</p>
            <p className="mt-1 text-center text-[0.7rem] text-muted">
              Speed thins a fast stroke. Drag lets the hairs trail and open on a turn.
            </p>
            <PenSlider label="Speed" value={speedDyn} hint="How much a fast stroke thins the brush" onChange={onSpeed} />
            <PenSlider label="Drag" value={drag} hint="How far the hairs trail and open when you turn" onChange={onDrag} />
          </div>
        </>
      )}
    </div>
  );
}

function PressureSettings({
  curve,
  penSize,
  penFlow,
  penTilt,
  onCurve,
  onPenSize,
  onPenFlow,
  onPenTilt,
}: {
  curve: PressureCurve;
  penSize: number;
  penFlow: number;
  penTilt: number;
  onCurve: (curve: PressureCurve) => void;
  onPenSize: (size: number) => void;
  onPenFlow: (flow: number) => void;
  onPenTilt: (tilt: number) => void;
}) {
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-center text-[0.68rem] font-medium tracking-[0.22em] text-muted">PRESSURE</p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {(["soft", "even", "firm"] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={curve === name}
            onClick={() => onCurve(name)}
            className={`rounded-full py-1.5 text-xs font-medium capitalize ${
              curve === name ? "bg-ink text-cream" : "bg-canvas text-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <Taper curve={curve} size={penSize} flow={penFlow} />
      <p className="text-center text-[0.7rem] text-muted">Light touch on the left. Hard press on the right.</p>
      <PenSlider label="Size" value={penSize} hint="How far pressure runs from hairline to loaded" onChange={onPenSize} />
      <PenSlider label="Flow" value={penFlow} hint="How much a light touch thins the paint" onChange={onPenFlow} />
      <PenSlider label="Tilt" value={penTilt} hint="How much leaning the pencil spreads the bristles" onChange={onPenTilt} />
      <p className="mt-1 text-center text-[0.7rem] text-muted">Pencil and stylus only. A finger ignores this.</p>
    </div>
  );
}

function PenSlider({
  label,
  value,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  hint: string;
  onChange: (value: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const amount = Math.min(1, Math.max(0, value));

  const setFrom = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width < 1) return;
    const next = (clientX - rect.left) / rect.width;
    onChange(Math.min(1, Math.max(0, next)));
  };

  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-[0.7rem] font-medium tracking-wide text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-ink">{Math.round(amount * 100)}</span>
      </div>
      <div
        ref={trackRef}
        className="pen-slider"
        role="slider"
        tabIndex={0}
        aria-label={hint}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(amount * 100)}
        onPointerDown={(event) => {
          event.stopPropagation();
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setFrom(event.clientX);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          setFrom(event.clientX);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
          event.preventDefault();
          const step = event.shiftKey ? 0.1 : 0.02;
          onChange(Math.min(1, Math.max(0, amount + (event.key === "ArrowRight" ? step : -step))));
        }}
      >
        <span className="pen-slider-fill" style={{ width: `${amount * 100}%` }} />
        <span className="pen-slider-thumb" style={{ left: `${amount * 100}%` }} />
      </div>
    </div>
  );
}

function Taper({ curve, size, flow }: { curve: PressureCurve; size: number; flow: number }) {
  const dots = Array.from({ length: 18 }, (_, index) => {
    const t = index / 17;
    const force = pressureForce(t, curve, size);
    const ink = pressureInk(t, curve, flow);
    return {
      cx: 8 + t * 144,
      r: 1.1 + Math.max(0.2, force) * 6.5,
      opacity: 0.2 + ink * 0.8,
    };
  });
  return (
    <svg viewBox="0 0 160 44" className="mt-1 h-11 w-full text-ink" aria-hidden>
      {dots.map((dot) => (
        <circle key={dot.cx} cx={dot.cx} cy="22" r={dot.r} fill="currentColor" opacity={dot.opacity} />
      ))}
    </svg>
  );
}

function ToolChoice({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-2 text-xs font-medium ${
        pressed ? "bg-ink text-cream" : "bg-canvas text-ink"
      }`}
    >
      {children}
      {label}
    </button>
  );
}

function ThinMark() {
  return (
    <svg width="36" height="28" viewBox="0 0 36 28" aria-hidden>
      <path d="M4 20 C 12 8, 22 6, 32 8" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M6 22 C 14 12, 22 10, 31 12" fill="none" stroke="currentColor" strokeWidth="0.8" />
      <circle cx="30" cy="9" r="1" fill="currentColor" />
    </svg>
  );
}

function ThickMark() {
  return (
    <svg width="36" height="28" viewBox="0 0 36 28" aria-hidden>
      <path d="M4 18 C 12 8, 20 6, 32 10" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="30" cy="12" rx="4" ry="2.2" fill="currentColor" />
    </svg>
  );
}

function CanMark() {
  return (
    <svg width="36" height="28" viewBox="0 0 36 28" aria-hidden>
      <path d="M12 8 H24" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M14 8 C 14 4, 22 4, 22 8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="11" y="8" width="14" height="14" rx="2" fill="currentColor" />
      <path d="M13 22 H23" stroke="#f3efe6" strokeWidth="1.4" />
    </svg>
  );
}
