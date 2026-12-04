import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, ImagePlus, Images, Paintbrush, PaintBucket, Trash2, Undo2, X } from "lucide-react";
import { BrushPanel } from "@/components/brush-panel";
import { InkWheel } from "@/components/ink-wheel";
import { deleteWork, loadWorks, saveWork, type Work } from "@/lib/gallery";
import { SplatterEngine, pressureResponse, type PenKind, type StudioSnapshot } from "@/lib/splatter";

const LISTING = `JPMM
Drip paint on your phone

Move and the paint follows — slow for a heavy pool, fast for a thin flick of spatter. Double-tap for a random color from the CMYK wheel. One tap keeps the color you already have.

Open the color dot to pick any process color. Set the opacity, undo a stroke, place a photo on the canvas, and download the painting.

Thin and thick brushes lay different bristles. The paint can swings where you push it. Spin it clockwise or counterclockwise — the meter is the force, and the force is how far the paint flies.

On iPad, Apple Pencil draws with pressure and tilt. Open the brush for a soft, even, or firm response. A resting palm does not paint.

Paintings stay on the device. Nothing is sent anywhere.`;

const INITIAL: StudioSnapshot = {
  color: "#000000",
  turns: 0,
  radius: 0,
  opacity: 1,
  canUndo: false,
  hasPaint: false,
  tool: "thick",
  spin: 0,
  canLive: false,
  canX: 0,
  canY: 0,
  handX: 0,
  handY: 0,
  canAngle: 0,
  curve: "even",
  penSize: 1,
  penFlow: 0,
  penTilt: 1,
  penLive: false,
  penLevel: 0,
  speedDyn: 1,
  drag: 0.35,
};

function downloadUrl(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
}

async function shareOrDownload(url: string, filename: string) {
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], filename, { type: "image/jpeg" });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: "JPMM" });
    return "shared" as const;
  }
  downloadUrl(url, filename);
  return "saved" as const;
}

function fileName() {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return `jpmm-${stamp}.jpg`;
}

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<SplatterEngine | null>(null);
  const sheetRef = useRef(false);
  const pickerRef = useRef(false);
  const brushRef = useRef(false);
  const [snap, setSnap] = useState<StudioSnapshot>(INITIAL);
  const [introduced, setIntroduced] = useState(false);
  const [dockDim, setDockDim] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [picker, setPicker] = useState(false);
  const [brushes, setBrushes] = useState(false);
  const [works, setWorks] = useState<Work[]>([]);
  const [viewing, setViewing] = useState<Work | null>(null);
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef(0);
  const dimTimer = useRef(0);
  const showTimer = useRef(0);

  sheetRef.current = sheet;
  pickerRef.current = picker;
  brushRef.current = brushes;

  function ping(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }

  function notePaint() {
    setIntroduced(true);
    window.clearTimeout(showTimer.current);
    window.clearTimeout(dimTimer.current);
    dimTimer.current = window.setTimeout(() => setDockDim(true), 650);
  }

  function noteLift() {
    window.clearTimeout(dimTimer.current);
    window.clearTimeout(showTimer.current);
    showTimer.current = window.setTimeout(() => setDockDim(false), 420);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new SplatterEngine(canvas, setSnap);
    engineRef.current = engine;
    setWorks(loadWorks());

    const observer = new ResizeObserver(() => engine.resize());
    observer.observe(canvas);
    engine.resize();

    const active = { id: null as number | null, kind: "mouse" as PenKind };
    const lastTap = { at: 0, x: 0, y: 0 };
    let rawPen = false;

    const kindOf = (event: PointerEvent): PenKind => {
      if (event.pointerType === "pen") return "pen";
      if (event.pointerType === "mouse") return "mouse";
      return "touch";
    };

    const point = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const onDown = (event: PointerEvent) => {
      const kind = kindOf(event);
      if (kind !== "pen" && active.kind === "pen" && active.id !== null) return;
      if (kind === "touch" && active.id !== null) return;
      if (kind === "pen" && active.id !== null && active.id !== event.pointerId) engine.lift();
      if (kind === "pen" || kind === "touch") event.preventDefault();
      if (pickerRef.current) setPicker(false);
      if (brushRef.current) setBrushes(false);
      active.id = event.pointerId;
      active.kind = kind;
      canvas.setPointerCapture?.(event.pointerId);
      const p = point(event);
      engine.pointerDown(p.x, p.y);
    };

    const onMove = (event: PointerEvent) => {
      const kind = kindOf(event);
      if (kind === "mouse" && active.kind === "pen" && active.id !== null) return;
      if (kind === "pen" && event.type === "pointermove" && rawPen) return;
      if (kind === "touch" && active.kind === "pen") return;
      if (kind !== "mouse" && event.pointerId !== active.id) return;
      if (kind === "pen") event.preventDefault();
      const coalesced = event.type === "pointerrawupdate" ? [] : (event.getCoalescedEvents?.() ?? []);
      const samples = coalesced.length > 0 ? coalesced : [event];
      let painted = false;
      for (const sample of samples) {
        const p = point(sample);
        if (engine.pointerMove(p.x, p.y, kind, sample.pressure, sample.tiltX, sample.tiltY)) {
          painted = true;
        }
      }
      if (painted) notePaint();
    };

    const onRaw = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType !== "pen") return;
      rawPen = true;
      onMove(pointer);
    };

    const onUp = (event: PointerEvent) => {
      const kind = kindOf(event);
      if (kind === "mouse" && active.kind === "pen" && active.id !== null) return;
      if (kind !== "mouse" && event.pointerId !== active.id) return;
      active.id = null;
      active.kind = "mouse";
      const p = point(event);
      const result = engine.pointerUp(kind);
      if (result === "tap") {
        const now = performance.now();
        const near = Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 56;
        if (near && now - lastTap.at < 380) {
          lastTap.at = 0;
          engine.randomColor();
        } else {
          lastTap.at = now;
          lastTap.x = p.x;
          lastTap.y = p.y;
        }
      } else if (result === "stroke") {
        lastTap.at = 0;
        notePaint();
      }
      noteLift();
    };

    const onLeave = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.buttons === 0) {
        engine.lift();
        noteLift();
      }
    };

    const onDbl = (event: MouseEvent) => event.preventDefault();

    const onKeyDown = (event: KeyboardEvent) => {
      if (sheetRef.current) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        engine.clear();
        ping("Canvas cleared");
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "z" || event.key === "Z") {
        if (!engine.undo()) ping("Nothing to undo");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerrawupdate", onRaw, { passive: false });
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("dblclick", onDbl);

    return () => {
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerrawupdate", onRaw);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("dblclick", onDbl);
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(toastTimer.current);
      window.clearTimeout(dimTimer.current);
      window.clearTimeout(showTimer.current);
      engineRef.current = null;
    };
  }, []);

  async function onSave() {
    const engine = engineRef.current;
    if (!engine || busy) return;
    if (!snap.hasPaint) {
      ping("Paint something first");
      return;
    }
    setBusy(true);
    try {
      const url = await engine.exportImage();
      if (!url) return;
      setWorks(saveWork(url));
      const result = await shareOrDownload(url, fileName());
      ping(result === "shared" ? "Ready to share" : "Download started");
    } catch {
      ping("Download started");
    } finally {
      setBusy(false);
    }
  }

  function onUpload(file: File) {
    if (!file.type.startsWith("image/")) {
      ping("Choose an image");
      return;
    }
    if (file.size > 18 * 1024 * 1024) {
      ping("Use an image under 18 MB");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      engineRef.current?.placeImage(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
      notePaint();
      ping("Image on the canvas");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      ping("Couldn't read that image");
    };
    img.src = url;
  }

  async function onShareWork(work: Work) {
    try {
      const result = await shareOrDownload(work.src, fileName());
      ping(result === "shared" ? "Ready to share" : "Download started");
    } catch {
      ping("Couldn't share that one");
    }
  }

  async function onCopyListing() {
    try {
      await navigator.clipboard.writeText(LISTING);
      ping("App Store text copied");
    } catch {
      ping("Select the text to copy it");
    }
  }

  const toolsHidden = dockDim && !sheet && !picker && !brushes;

  return (
    <main className="fixed inset-0 touch-none select-none overflow-hidden bg-canvas text-ink">
      <div className="linen absolute inset-0" />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        data-tool={snap.tool}
        aria-label="Drip painting canvas"
      />

      <header
        className={`safe-top pointer-events-none absolute inset-x-0 top-0 z-10 px-5 transition-opacity duration-500 ${
          introduced ? "opacity-0" : "opacity-100"
        }`}
      >
        <p className="pt-3 text-center font-display text-4xl italic tracking-tight text-ink">
          JPMM
        </p>
        <p className="hint-touch mt-2 text-center text-sm font-medium text-muted">
          Drag to drip. Double-tap for a new color.
        </p>
        <p className="hint-pen mt-2 text-center text-sm font-medium text-muted">
          Apple Pencil: press and tilt. A palm won’t paint.
        </p>
        <p className="hint-mouse mt-2 text-center text-sm font-medium text-muted">
          Move to drip. Double-click for a new color.
        </p>
      </header>

      {introduced ? (
        <p className="mark pointer-events-none absolute left-4 z-10 font-display text-sm tracking-[0.22em] text-ink/50">
          JPMM
        </p>
      ) : null}

      {snap.penLive ? (
        <div className="pen-meter pointer-events-none absolute right-4 z-10">
          <p className="text-[0.65rem] font-medium tracking-[0.16em] text-muted">PRESSURE</p>
          <div className="pen-meter-track mt-1" aria-hidden>
            <span
              style={{
                width: `${Math.round(pressureResponse(snap.penLevel, snap.curve) * 100)}%`,
              }}
            />
          </div>
        </div>
      ) : null}

      {snap.canLive ? (
        <>
          <svg className="pointer-events-none absolute inset-0 z-[15] h-full w-full" aria-hidden>
            <line
              x1={snap.handX}
              y1={snap.handY}
              x2={snap.canX}
              y2={snap.canY}
              stroke="#16130f"
              strokeWidth="1.4"
              strokeDasharray="2 5"
            />
          </svg>
          <div
            className="can-swing pointer-events-none absolute z-[16]"
            style={{
              left: snap.canX,
              top: snap.canY,
              transform: `translate(-50%, -50%) rotate(${snap.canAngle}deg)`,
            }}
          />
        </>
      ) : null}

      {toast ? (
        <p
          role="status"
          className="toast absolute right-4 z-30 rounded-full bg-dock px-3 py-2 text-sm text-cream"
        >
          {toast}
        </p>
      ) : null}

      {picker ? (
        <InkWheel
          turns={snap.turns}
          radius={snap.radius}
          opacity={snap.opacity}
          onPick={(turns, radius) => engineRef.current?.setChart(turns, radius)}
          onOpacity={(opacity) => engineRef.current?.setOpacity(opacity)}
        />
      ) : null}

      {brushes ? (
        <BrushPanel
          tool={snap.tool}
          spin={snap.spin}
          curve={snap.curve}
          penSize={snap.penSize}
          penFlow={snap.penFlow}
          penTilt={snap.penTilt}
          speedDyn={snap.speedDyn}
          drag={snap.drag}
          onTool={(tool) => engineRef.current?.setTool(tool)}
          onSpin={(spin) => engineRef.current?.setSpin(spin)}
          onCurve={(curve) => engineRef.current?.setCurve(curve)}
          onPenSize={(size) => engineRef.current?.setPenSize(size)}
          onPenFlow={(flow) => engineRef.current?.setPenFlow(flow)}
          onPenTilt={(tilt) => engineRef.current?.setPenTilt(tilt)}
          onSpeed={(amount) => engineRef.current?.setSpeedDyn(amount)}
          onDrag={(amount) => engineRef.current?.setDrag(amount)}
        />
      ) : null}

      <div className={`dock-pad absolute inset-x-0 bottom-0 z-20 px-3 ${toolsHidden ? "pointer-events-none" : ""}`}>
        <div
          className={`dock-row mx-auto flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-dock/95 px-1.5 py-1.5 text-cream shadow-lg backdrop-blur-md transition duration-200 ${
            toolsHidden ? "translate-y-3 opacity-0" : "translate-y-0 opacity-100"
          }`}
        >
          <button
            type="button"
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${picker ? "bg-cream/15" : ""}`}
            aria-label={picker ? "Close color wheel" : "Choose a CMYK color"}
            aria-expanded={picker}
            onClick={() => {
              setDockDim(false);
              setBrushes(false);
              setPicker((open) => !open);
            }}
          >
            <span className="checker h-6 w-6 overflow-hidden rounded-full ring-2 ring-cream/80">
              <span
                key={snap.color}
                className="swatch-pop block h-full w-full"
                style={{ backgroundColor: snap.color, opacity: snap.opacity }}
              />
            </span>
          </button>
          <ToolButton
            label="Undo"
            dimmed={!snap.canUndo}
            onClick={() => {
              if (!engineRef.current?.undo()) ping("Nothing to undo");
            }}
          >
            <Undo2 size={20} />
          </ToolButton>
          <ToolButton label="Place an image" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={20} />
          </ToolButton>
          <ToolButton label="Download painting" onClick={onSave}>
            <Download size={20} />
          </ToolButton>
          <ToolButton
            label="Clear canvas"
            onClick={() => {
              if (!snap.hasPaint) {
                ping("Canvas is already clear");
                return;
              }
              engineRef.current?.clear();
              ping("Canvas cleared");
            }}
          >
            <Trash2 size={20} />
          </ToolButton>
          <ToolButton
            label="Brushes and paint can"
            pressed={brushes}
            onClick={() => {
              setDockDim(false);
              setPicker(false);
              setBrushes((open) => !open);
            }}
          >
            {snap.tool === "can" ? <PaintBucket size={20} /> : <Paintbrush size={20} />}
          </ToolButton>
          <ToolButton
            label="Paintings on this phone"
            onClick={() => {
              setPicker(false);
              setBrushes(false);
              setSheet(true);
            }}
          >
            <Images size={20} />
          </ToolButton>
        </div>
        {toolsHidden ? (
          <button
            type="button"
            className="tools-chip pointer-events-auto absolute left-1/2 -translate-x-1/2 rounded-full bg-dock px-4 py-2 text-sm font-medium text-cream"
            onClick={() => setDockDim(false)}
          >
            Tools
          </button>
        ) : null}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onUpload(file);
        }}
      />

      {sheet ? (
        <div className="absolute inset-0 z-40 flex items-end">
          <button
            type="button"
            className="absolute inset-0 bg-ink/45"
            aria-label="Close"
            onClick={() => {
              setSheet(false);
              setViewing(null);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Studio"
            className="sheet-scroll relative max-h-[86%] w-full overflow-y-auto rounded-t-3xl bg-cream text-ink"
          >
            <div className="sticky top-0 z-10 flex items-center justify-center bg-cream/95 px-5 pt-3 pb-3 backdrop-blur-sm">
              <div className="h-1 w-10 rounded-full bg-line" />
              <button
                type="button"
                className="absolute top-3 right-3 grid h-11 w-11 place-items-center rounded-full bg-canvas"
                aria-label="Close sheet"
                onClick={() => {
                  setSheet(false);
                  setViewing(null);
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 pb-4">
              <h2 className="font-display text-3xl tracking-tight">On this phone</h2>
              <p className="mt-1 text-sm text-muted">Saved here only. A placed photo stays on the canvas.</p>
              {works.length === 0 ? (
                <p className="mt-4 rounded-2xl bg-canvas px-4 py-8 text-center text-sm text-muted">
                  The wall is empty. Paint, then tap download.
                </p>
              ) : (
                <ul className="mt-4 grid grid-cols-2 gap-3">
                  {works.map((work) => (
                    <li key={work.id}>
                      <button
                        type="button"
                        className="block w-full overflow-hidden rounded-2xl bg-canvas text-left"
                        onClick={() => setViewing(work)}
                      >
                        <img src={work.src} alt="Saved painting" className="work-frame w-full object-cover" />
                        <span className="block px-3 py-2 text-xs text-muted">
                          {new Date(work.at).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-8 px-5 pb-8">
              <section>
                <h2 className="font-display text-3xl tracking-tight">JPMM</h2>
                <p className="mt-2 text-base leading-relaxed text-ink/80">
                  A pocket studio for drip painting. Move and the line thins out. Slow down and
                  the paint pools, then drips. Double-tap for a random color from the wheel. One
                  tap keeps the color. The color dot sets the mix and how solid it is. Open the
                  brush for a thin hair, a thick bristle, or a paint can you can swing and spin.
                  On iPad, Apple Pencil pressure and tilt shape the stroke. Open the brush to
                  set a soft, even, or firm response, and how much size, flow, and tilt follow
                  the tip. Speed thins a fast stroke. Drag lets the hairs trail and open when
                  you turn. A resting palm is ignored.
                </p>
              </section>

              <section>
                <h3 className="font-display text-2xl">On your iPhone</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Add JPMM to your Home Screen and it opens full screen, without the browser
                  around it — the closest thing to an app icon until it is in the App Store.
                </p>
                <ol className="mt-3 space-y-2 text-sm leading-relaxed">
                  <li className="rounded-2xl bg-canvas px-4 py-3">
                    <span className="font-medium">1.</span> Open this in Safari.
                  </li>
                  <li className="rounded-2xl bg-canvas px-4 py-3">
                    <span className="font-medium">2.</span> Tap Share, then Add to Home Screen.
                  </li>
                  <li className="rounded-2xl bg-canvas px-4 py-3">
                    <span className="font-medium">3.</span> Tap Add. JPMM stays on your phone.
                  </li>
                </ol>
              </section>

              <section>
                <h3 className="font-display text-2xl">The App Store</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Apple still needs a developer account and a native package around this studio
                  before it can be listed. The painting, the gallery, and the home-screen version
                  are the app. Privacy is simple: no account, no tracking, paintings never leave
                  the phone. Copy the listing text when you are ready to submit.
                </p>
                <button
                  type="button"
                  className="mt-3 rounded-full bg-ink px-4 py-3 text-sm font-medium text-cream"
                  onClick={onCopyListing}
                >
                  Copy App Store text
                </button>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-canvas p-4 font-sans text-xs leading-relaxed whitespace-pre-wrap text-ink/80">
                  {LISTING}
                </pre>
              </section>

              <section className="text-sm leading-relaxed text-muted">
                <h3 className="font-display text-2xl text-ink">Where it comes from</h3>
                <p className="mt-2">
                  joshlevi.github.io/jpmm is the Flash piece “Jackson Pollock .org” by Miltos
                  Manetas, 2003 — a unique edition for Blow de la Barra Gallery — built on
                  Splatter by Michal Migurski at Stamen Design. That player does not run on a
                  modern iPhone. This is the same gesture, rebuilt for a finger.
                </p>
                <p className="mt-3 hidden md:block">
                  On a keyboard: Space clears, Z undoes. Double-click picks a color from the chart.
                </p>
              </section>
            </div>
          </div>
        </div>
      ) : null}

      {viewing ? (
        <div className="absolute inset-0 z-50 flex flex-col bg-ink text-cream">
          <div className="safe-top flex items-center justify-between px-3">
            <button
              type="button"
              className="grid h-11 w-11 place-items-center"
              aria-label="Close painting"
              onClick={() => setViewing(null)}
            >
              <X size={20} />
            </button>
            <div className="flex gap-1">
              <button
                type="button"
                className="grid h-11 w-11 place-items-center"
                aria-label="Share or download"
                onClick={() => onShareWork(viewing)}
              >
                <Download size={20} />
              </button>
              <button
                type="button"
                className="grid h-11 w-11 place-items-center"
                aria-label="Delete painting"
                onClick={() => {
                  setWorks(deleteWork(viewing.id));
                  setViewing(null);
                  ping("Painting removed");
                }}
              >
                <Trash2 size={20} />
              </button>
            </div>
          </div>
          <img
            src={viewing.src}
            alt="Saved painting, full screen"
            className="min-h-0 flex-1 object-contain p-4"
          />
        </div>
      ) : null}
    </main>
  );
}

function ToolButton({
  label,
  pressed,
  dimmed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  dimmed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${
        pressed ? "bg-cream text-ink" : "text-cream"
      } ${dimmed ? "opacity-40" : ""}`}
    >
      {children}
    </button>
  );
}
