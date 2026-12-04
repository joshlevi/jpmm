export type Cmyk = { c: number; m: number; y: number; k: number };

export const WEDGES = 30;
export const RINGS = 8;

/** Center is black. Moving out: deep process color, then pure, then a pale wash at the rim. */
const RING_INK: { k: number; ink: number }[] = [
  { k: 1, ink: 0 },
  { k: 0.78, ink: 1 },
  { k: 0.5, ink: 1 },
  { k: 0.22, ink: 1 },
  { k: 0, ink: 1 },
  { k: 0, ink: 0.7 },
  { k: 0, ink: 0.42 },
  { k: 0, ink: 0.16 },
];

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

/** Process hue around the wheel. 0 sits at the top and is cyan. */
export function cmyFromAngle(turns: number) {
  const t = ((turns % 1) + 1) % 1;
  const seg = t * 6;
  const i = Math.min(5, Math.floor(seg));
  const f = seg - i;
  if (i === 0) return { c: 1, m: f, y: 0 };
  if (i === 1) return { c: 1 - f, m: 1, y: 0 };
  if (i === 2) return { c: 0, m: 1, y: f };
  if (i === 3) return { c: 0, m: 1 - f, y: 1 };
  if (i === 4) return { c: f, m: 0, y: 1 };
  return { c: 1, m: 0, y: 1 - f };
}

export function cellAt(turns: number, radius: number) {
  const t = ((turns % 1) + 1) % 1;
  const r = Math.min(0.999, Math.max(0, radius));
  return {
    wedge: Math.round(t * WEDGES) % WEDGES,
    ring: Math.min(RINGS - 1, Math.floor(r * RINGS)),
  };
}

export function snapChart(turns: number, radius: number) {
  const { wedge, ring } = cellAt(turns, radius);
  return {
    turns: wedge / WEDGES,
    radius: (ring + 0.5) / RINGS,
  };
}

export function cmykAt(wedge: number, ring: number): Cmyk {
  const spec = RING_INK[ring] ?? RING_INK[0];
  if (spec.ink <= 0) return { c: 0, m: 0, y: 0, k: spec.k };
  const hue = cmyFromAngle(wedge / WEDGES);
  return {
    c: hue.c * spec.ink,
    m: hue.m * spec.ink,
    y: hue.y * spec.ink,
    k: spec.k,
  };
}

export function chartCmyk(turns: number, radius: number): Cmyk {
  const { wedge, ring } = cellAt(turns, radius);
  return cmykAt(wedge, ring);
}

export function cmykToRgb(cmyk: Cmyk) {
  const c = clamp01(cmyk.c);
  const m = clamp01(cmyk.m);
  const y = clamp01(cmyk.y);
  const k = clamp01(cmyk.k);
  return {
    r: Math.round(255 * (1 - c) * (1 - k)),
    g: Math.round(255 * (1 - m) * (1 - k)),
    b: Math.round(255 * (1 - y) * (1 - k)),
  };
}

export function cmykToHex(cmyk: Cmyk) {
  const { r, g, b } = cmykToRgb(cmyk);
  const byte = (n: number) => n.toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

export function cmykPercents(cmyk: Cmyk) {
  const p = (n: number) => Math.round(clamp01(n) * 100);
  return { c: p(cmyk.c), m: p(cmyk.m), y: p(cmyk.y), k: p(cmyk.k) };
}

/** A cell from the same chart the wheel draws. Black is uncommon, not absent. */
export function randomChartPick() {
  const wedge = Math.floor(Math.random() * WEDGES);
  const ring =
    Math.random() < 0.08 ? 0 : 1 + Math.floor(Math.random() * (RINGS - 1));
  return snapChart(wedge / WEDGES, (ring + 0.5) / RINGS);
}
