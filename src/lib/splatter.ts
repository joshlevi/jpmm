import { chartCmyk, cmykToHex, randomChartPick, snapChart } from "@/lib/cmyk";

export type PenKind = "mouse" | "touch" | "pen";

export type BrushTool = "thin" | "thick" | "can";

export type PressureCurve = "soft" | "even" | "firm";

export type StudioSnapshot = {
  color: string;
  turns: number;
  radius: number;
  opacity: number;
  canUndo: boolean;
  hasPaint: boolean;
  tool: BrushTool;
  spin: number;
  canLive: boolean;
  canX: number;
  canY: number;
  handX: number;
  handY: number;
  canAngle: number;
  curve: PressureCurve;
  penSize: number;
  penFlow: number;
  penTilt: number;
  penLive: boolean;
  penLevel: number;
  speedDyn: number;
  drag: number;
};

const SIZE_INFLUENCE = 0.55;
const MID_PUSH = 0.8;
const UNDO_LIMIT = 6;
const THROW_MAX = 268;

/** How far a spinning can flings paint. Distance follows centripetal force, ω². */
export function throwDistance(spin: number) {
  const w = Math.min(1, Math.abs(spin));
  if (w < 0.02) return 0;
  return Math.max(18, THROW_MAX * w * w);
}

/** Pencil pressure after the response curve. 0 is a light touch, 1 is pressed hard. */
export function pressureResponse(pressure: number, curve: PressureCurve) {
  const p = Math.min(1, Math.max(0, pressure));
  if (curve === "soft") return p ** 0.42;
  if (curve === "firm") return p ** 2.15;
  return p;
}

/** Width multiplier. Size 0 ignores pressure; size 1 runs from a hairline to a loaded brush. */
export function pressureForce(pressure: number, curve: PressureCurve, size: number) {
  const shaped = pressureResponse(pressure, curve);
  const penWidth = 0.34 + shaped * 1.2;
  const amount = Math.min(1, Math.max(0, size));
  return 1 + (penWidth - 1) * amount;
}

/** Opacity multiplier. Flow 0 keeps the color-wheel opacity. */
export function pressureInk(pressure: number, curve: PressureCurve, flow: number) {
  const shaped = pressureResponse(pressure, curve);
  const amount = Math.min(1, Math.max(0, flow));
  return 1 + (0.18 + shaped * 0.82 - 1) * amount;
}

function inkIn(data: ImageData) {
  const pixels = data.data;
  for (let i = 3; i < pixels.length; i += 256) {
    if (pixels[i] !== 0) return true;
  }
  return false;
}

/**
 * Touch port of the 2003 Splatter gesture (Michal Migurski / Miltos Manetas):
 * stroke width falls as speed rises, and curves overshoot the last segment.
 * Color comes from the CMYK wheel. A double tap picks a random chart color.
 */
export class SplatterEngine {
  private ctx: CanvasRenderingContext2D | null = null;
  private scale = 1;
  private startX = 0;
  private startY = 0;
  private endX = 0;
  private endY = 0;
  private size = 0;
  private beginWait = true;
  private color = "#000000";
  private turns = 0;
  private radius = 0;
  private opacity = 1;
  private tool: BrushTool = "thick";
  private spin = 0;
  private curve: PressureCurve = "even";
  private penSize = 1;
  private penFlow = 0;
  private penTilt = 1;
  private penLive = false;
  private penLevel = 0;
  private speedDyn = 1;
  private drag = 0.35;
  private headX = 1;
  private headY = 0;
  private headReady = false;
  private hairOff: number[] = [];
  private force = 1;
  private inkFlow = 1;
  private spread = 1;
  private leanX = 0;
  private leanY = 0;
  private history: ImageData[] = [];
  private hasPaint = false;
  private strokeOpen = false;
  private contact = false;
  private moved = false;
  private downX = 0;
  private downY = 0;
  private canX = 0;
  private canY = 0;
  private canVx = 0;
  private canVy = 0;
  private handX = 0;
  private handY = 0;
  private canAngle = 0;
  private canLive = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private onChange: (snapshot: StudioSnapshot) => void,
  ) {}

  snapshot(): StudioSnapshot {
    return {
      color: this.color,
      turns: this.turns,
      radius: this.radius,
      opacity: this.opacity,
      canUndo: this.history.length > 0,
      hasPaint: this.hasPaint,
      tool: this.tool,
      spin: this.spin,
      canLive: this.canLive,
      canX: this.canX,
      canY: this.canY,
      handX: this.handX,
      handY: this.handY,
      canAngle: this.canAngle,
      curve: this.curve,
      penSize: this.penSize,
      penFlow: this.penFlow,
      penTilt: this.penTilt,
      penLive: this.penLive,
      penLevel: this.penLevel,
      speedDyn: this.speedDyn,
      drag: this.drag,
    };
  }

  private emit() {
    this.onChange(this.snapshot());
  }

  resize() {
    const canvas = this.canvas;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW < 2 || cssH < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let bw = Math.round(cssW * dpr);
    let bh = Math.round(cssH * dpr);
    const edge = Math.max(bw, bh);
    if (edge > 2200) {
      const fit = 2200 / edge;
      bw = Math.round(bw * fit);
      bh = Math.round(bh * fit);
    }

    if (canvas.width === bw && canvas.height === bh && this.ctx) return;

    const prev = document.createElement("canvas");
    const keep = this.hasPaint && canvas.width > 0 && canvas.height > 0;
    if (keep) {
      prev.width = canvas.width;
      prev.height = canvas.height;
      prev.getContext("2d")?.drawImage(canvas, 0, 0);
    }

    canvas.width = bw;
    canvas.height = bh;
    this.scale = bw / cssW;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    this.ctx = ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    if (keep && prev.width > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(prev, 0, 0, bw, bh);
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    }
    this.history = [];
    this.emit();
  }

  private maxLine() {
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 600;
    const scale = Math.min(w, h) / 420;
    return 91 * Math.max(0.55, Math.min(scale, 1.35));
  }

  private widthCap() {
    const base = this.maxLine();
    if (this.tool === "thin") return base * 0.3;
    if (this.tool === "thick") return base * 1.05;
    return base * 0.45;
  }

  private anchor(x: number, y: number) {
    this.startX = x;
    this.startY = y;
    this.endX = x;
    this.endY = y;
    this.beginWait = true;
  }

  private pushUndo() {
    const ctx = this.ctx;
    if (!ctx || this.canvas.width === 0) return;
    try {
      this.history.push(ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
      if (this.history.length > UNDO_LIMIT) this.history.shift();
    } catch {
      /* a failed snapshot just means this stroke can't be undone */
    }
  }

  private ensureUndo() {
    if (this.strokeOpen) return;
    this.pushUndo();
    this.strokeOpen = true;
  }

  private splat(x1: number, y1: number, x2: number, y2: number, cx: number, cy: number, width: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const ink = this.opacity * this.inkFlow;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.globalAlpha = ink;
    ctx.lineWidth = Math.max(0.7, width);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();

    const dd = Math.hypot(x2 - x1, y2 - y1);
    const specks = this.tool === "thin"
      ? (Math.random() < 0.4 ? 1 : 0)
      : Math.floor(5 * Math.random() ** 4) + (dd > 28 ? Math.min(10, Math.floor(dd / 22)) : 0);
    for (let i = 0; i < specks; i++) {
      const ox = dd * (this.tool === "thick" ? 1.35 : 1.15) * (Math.random() ** 2 - 0.5);
      const oy = dd * (this.tool === "thick" ? 1.35 : 1.15) * (Math.random() ** 2 - 0.5);
      const speck = this.tool === "thin"
        ? Math.max(0.35, width * 0.14)
        : Math.max(0.7, width * (0.06 + Math.random() * (this.tool === "thick" ? 0.22 : 0.16)));
      ctx.globalAlpha = ink * (0.75 + Math.random() * 0.25);
      ctx.beginPath();
      ctx.arc(x1 + ox, y1 + oy, speck, 0, Math.PI * 2);
      ctx.fill();
    }

    if (width > (this.tool === "thick" ? 6 : 9) && Math.random() < (this.tool === "thick" ? 0.72 : 0.4)) {
      const drip = width * (0.45 + Math.random() * 0.9);
      ctx.globalAlpha = ink * 0.92;
      ctx.lineWidth = Math.max(0.6, width * 0.18);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.quadraticCurveTo(
        x2 + (Math.random() - 0.5) * 8,
        y2 + drip * 0.55,
        x2 + (Math.random() - 0.5) * 14,
        y2 + drip,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private bristles(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cx: number,
    cy: number,
    width: number,
    turn: number,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const thin = this.tool === "thin";
    const hairs = thin ? 3 : 7;
    const splay = 1 + Math.min(1.15, turn / 1.05) * this.drag;
    const span = (thin ? Math.max(1.1, width * 1.15) : Math.max(7, width * 0.82)) * this.spread * splay;
    let axisX = px;
    let axisY = py;
    if (this.spread > 1.05 && (this.leanX !== 0 || this.leanY !== 0)) {
      axisX = px * 0.35 + this.leanX * 0.65;
      axisY = py * 0.35 + this.leanY * 0.65;
      const axis = Math.hypot(axisX, axisY) || 1;
      axisX /= axis;
      axisY /= axis;
    }
    const follow = 1 - this.drag * 0.72;
    for (let i = 0; i < hairs; i++) {
      const t = i / (hairs - 1) - 0.5;
      const aim = t * span;
      const prev = this.hairOff[i] ?? aim;
      const lagged = prev + (aim - prev) * follow;
      this.hairOff[i] = lagged;
      const off = lagged + (Math.random() - 0.5) * span * 0.14 * (1 - this.drag * 0.35);
      const behind = this.drag * (0.2 + Math.abs(t) * 1.15) * Math.min(22, len * 0.55 + width * 0.35);
      const ox = axisX * off - (dx / len) * behind;
      const oy = axisY * off - (dy / len) * behind;
      const ox1 = axisX * off * 0.92 - (dx / len) * behind * 1.25;
      const oy1 = axisY * off * 0.92 - (dy / len) * behind * 1.25;
      ctx.globalAlpha = this.opacity * this.inkFlow * (thin ? 0.72 : 0.5);
      ctx.lineWidth = thin ? Math.max(0.28, width * 0.16) : Math.max(1.15, width * 0.13);
      ctx.beginPath();
      ctx.moveTo(x1 + ox1, y1 + oy1);
      ctx.quadraticCurveTo(cx + ox * 0.75, cy + oy * 0.75, x2 + ox, y2 + oy);
      ctx.stroke();
      if (!thin) {
        ctx.save();
        ctx.translate(x2 + ox, y2 + oy);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.scale(1.55, 0.38);
        ctx.globalAlpha = this.opacity * this.inkFlow * 0.42;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.3, width * 0.15), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    this.hairOff.length = hairs;
    ctx.globalAlpha = 1;
  }

  private fling(x: number, y: number, dirX: number, dirY: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const reach = throwDistance(this.spin);
    if (reach <= 0) return;
    const n = Math.hypot(dirX, dirY) || 1;
    const ux = dirX / n;
    const uy = dirY / n;
    const count = 1 + Math.round(Math.abs(this.spin) * 5);
    for (let i = 0; i < count; i++) {
      const ang = (Math.random() - 0.5) * (0.35 + Math.abs(this.spin) * 0.7);
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const rx = ux * cos - uy * sin;
      const ry = ux * sin + uy * cos;
      const dist = reach * (0.28 + Math.random() * 0.72);
      const px = x + rx * dist;
      const py = y + ry * dist;
      const rad = Math.max(0.45, 3.1 - dist / 80) * (0.45 + Math.random() * 0.7);
      ctx.globalAlpha = this.opacity * (0.45 + Math.random() * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + rx * rad, y + ry * rad);
      ctx.lineWidth = Math.max(0.4, rad * 0.7);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private burst(x: number, y: number) {
    const ctx = this.ctx;
    const reach = throwDistance(this.spin);
    if (!ctx || reach <= 0) return;
    this.ensureUndo();
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.lineCap = "round";
    const count = 10 + Math.round(Math.abs(this.spin) * 16);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + this.spin * 0.35;
      const dist = reach * (0.35 + Math.random() * 0.65);
      const px = x + Math.cos(ang) * dist;
      const py = y + Math.sin(ang) * dist;
      const rad = Math.max(0.5, 2.8 - dist / 90);
      ctx.globalAlpha = this.opacity * (0.55 + Math.random() * 0.4);
      ctx.lineWidth = Math.max(0.4, rad * 0.65);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * 8, y + Math.sin(ang) * 8);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.hasPaint = true;
  }

  private stepCan(handX: number, handY: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const prevX = this.canX;
    const prevY = this.canY;
    this.canVx = (this.canVx + (handX - this.canX) * 0.22) * 0.78;
    this.canVy = (this.canVy + (handY - this.canY) * 0.22) * 0.78;
    this.canX += this.canVx;
    this.canY += this.canVy;
    const maxLen = 92;
    const sx = this.canX - handX;
    const sy = this.canY - handY;
    const sl = Math.hypot(sx, sy);
    if (sl > maxLen) {
      const nx = sx / sl;
      const ny = sy / sl;
      this.canX = handX + nx * maxLen;
      this.canY = handY + ny * maxLen;
      const outward = this.canVx * nx + this.canVy * ny;
      if (outward > 0) {
        this.canVx -= nx * outward;
        this.canVy -= ny * outward;
      }
    }
    this.handX = handX;
    this.handY = handY;
    this.canAngle += this.spin * 14;

    const speed = Math.hypot(this.canVx, this.canVy);
    const moved = Math.hypot(this.canX - prevX, this.canY - prevY);
    if (moved < 0.35 && speed < 0.35) return;

    this.ensureUndo();
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.lineCap = "round";
    ctx.globalAlpha = this.opacity * 0.92;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(prevX, prevY);
    ctx.lineTo(this.canX, this.canY);
    ctx.stroke();

    if (Math.random() < 0.55) {
      const drip = 8 + Math.random() * 18;
      ctx.globalAlpha = this.opacity * 0.8;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(this.canX, this.canY);
      ctx.quadraticCurveTo(
        this.canX + (Math.random() - 0.5) * 6,
        this.canY + drip * 0.5,
        this.canX + (Math.random() - 0.5) * 10,
        this.canY + drip,
      );
      ctx.stroke();
    }

    let dirX = -sy;
    let dirY = sx;
    if (this.spin < 0) {
      dirX = -dirX;
      dirY = -dirY;
    }
    const push = 0.42;
    dirX = dirX + this.canVx * push;
    dirY = dirY + this.canVy * push;
    if (Math.hypot(dirX, dirY) < 0.2) {
      dirX = this.spin >= 0 ? 1 : -1;
      dirY = 0.15;
    }
    this.fling(this.canX, this.canY, dirX, dirY);
    this.hasPaint = true;
  }

  private drawSegment(x: number, y: number) {
    if (this.beginWait) {
      this.anchor(x, y);
      this.beginWait = false;
      return false;
    }

    const midX = (this.endX - this.startX) * (1 + MID_PUSH) + this.startX;
    const midY = (this.endY - this.startY) * (1 + MID_PUSH) + this.startY;
    const x1 = this.endX;
    const y1 = this.endY;
    const dist = Math.hypot(x - x1, y - y1);
    if (dist < 0.4) return false;

    const nx = (x - x1) / dist;
    const ny = (y - y1) / dist;
    let turn = 0;
    if (this.headReady) {
      const dot = Math.min(1, Math.max(-1, this.headX * nx + this.headY * ny));
      turn = Math.acos(dot);
    }
    this.headX = nx;
    this.headY = ny;
    this.headReady = true;

    const cap = this.widthCap();
    const next = cap / dist;
    const flicked = Math.min(cap, SIZE_INFLUENCE * next + (1 - SIZE_INFLUENCE) * this.size);
    const steady = cap * (this.tool === "thin" ? 0.42 : 0.48);
    this.size = this.speedDyn >= 0.995 ? flicked : steady + (flicked - steady) * this.speedDyn;
    const blot = 1 + Math.min(0.4, turn * this.drag * 0.5);
    const width = Math.max(this.tool === "thin" ? 0.4 : 1.1, this.size * this.force * blot);
    this.ensureUndo();
    this.splat(x1, y1, x, y, midX, midY, width);
    this.bristles(x1, y1, x, y, midX, midY, width, turn);
    this.startX = x1;
    this.startY = y1;
    this.endX = x;
    this.endY = y;
    this.hasPaint = true;
    return true;
  }

  pointerDown(x: number, y: number) {
    this.contact = true;
    this.moved = false;
    this.downX = x;
    this.downY = y;
    this.anchor(x, y);
    this.hairOff = [];
    this.headReady = false;
    if (this.tool === "can") {
      this.canX = x;
      this.canY = y;
      this.handX = x;
      this.handY = y;
      this.canVx = 0;
      this.canVy = 0;
      this.canLive = true;
      this.emit();
    }
  }

  private notePen(kind: PenKind, pressure: number, tiltX: number, tiltY: number) {
    if (kind !== "pen") {
      this.force = 1;
      this.inkFlow = 1;
      this.spread = 1;
      this.leanX = 0;
      this.leanY = 0;
      return;
    }
    const pressed = Number.isFinite(pressure) ? Math.min(1, Math.max(0, pressure)) : 0.5;
    this.penLive = true;
    this.penLevel = pressed;
    this.force = pressureForce(pressed, this.curve, this.penSize);
    this.inkFlow = pressureInk(pressed, this.curve, this.penFlow);
    const mag = Math.hypot(tiltX, tiltY);
    this.spread = 1 + Math.min(1, mag / 50) * 1.7 * this.penTilt;
    if (mag > 2 && this.penTilt > 0.02) {
      this.leanX = tiltX / mag;
      this.leanY = tiltY / mag;
    } else {
      this.leanX = 0;
      this.leanY = 0;
    }
  }

  pointerMove(x: number, y: number, kind: PenKind, pressure = 0.5, tiltX = 0, tiltY = 0): boolean {
    this.notePen(kind, pressure, tiltX, tiltY);
    if (kind !== "mouse" && !this.contact) return false;
    if (!this.moved && Math.hypot(x - this.downX, y - this.downY) > 6) this.moved = true;
    if (this.tool === "can") {
      if (!this.contact) return false;
      this.stepCan(x, y);
      this.emit();
      return this.hasPaint;
    }
    const painted = this.drawSegment(x, y);
    if (painted) this.emit();
    return painted;
  }

  pointerUp(kind: PenKind): "tap" | "stroke" | "none" {
    const wasContact = this.contact;
    const tapped = wasContact && !this.moved;
    this.contact = false;
    this.penLive = false;
    if (this.tool === "can") this.canLive = false;
    if (tapped) {
      if (this.tool === "can" && Math.abs(this.spin) > 0.03) {
        this.burst(this.downX, this.downY);
        this.strokeOpen = false;
        this.beginWait = true;
        this.emit();
        return "stroke";
      }
      if ((kind === "touch" || kind === "pen") && this.strokeOpen) this.undo();
      this.strokeOpen = false;
      this.beginWait = true;
      this.emit();
      return "tap";
    }
    const drew = this.strokeOpen;
    this.strokeOpen = false;
    this.beginWait = true;
    this.emit();
    return drew ? "stroke" : "none";
  }

  lift() {
    this.contact = false;
    this.strokeOpen = false;
    this.beginWait = true;
    const notify = this.canLive || this.penLive;
    this.canLive = false;
    this.penLive = false;
    if (notify) this.emit();
  }

  setTool(tool: BrushTool) {
    if (this.tool === tool) return;
    this.tool = tool;
    this.size = 0;
    this.canLive = false;
    this.hairOff = [];
    this.headReady = false;
    this.emit();
  }

  setSpin(spin: number) {
    this.spin = Math.min(1, Math.max(-1, spin));
    this.emit();
  }

  setCurve(curve: PressureCurve) {
    if (this.curve === curve) return;
    this.curve = curve;
    this.emit();
  }

  setPenSize(size: number) {
    this.penSize = Math.min(1, Math.max(0, size));
    this.emit();
  }

  setPenFlow(flow: number) {
    this.penFlow = Math.min(1, Math.max(0, flow));
    this.emit();
  }

  setPenTilt(tilt: number) {
    this.penTilt = Math.min(1, Math.max(0, tilt));
    this.emit();
  }

  setSpeedDyn(amount: number) {
    this.speedDyn = Math.min(1, Math.max(0, amount));
    this.emit();
  }

  setDrag(amount: number) {
    this.drag = Math.min(1, Math.max(0, amount));
    this.emit();
  }

  setChart(turns: number, radius: number) {
    const snapped = snapChart(turns, radius);
    this.turns = snapped.turns;
    this.radius = snapped.radius;
    this.color = cmykToHex(chartCmyk(this.turns, this.radius));
    this.emit();
    return this.color;
  }

  setOpacity(opacity: number) {
    this.opacity = Math.min(1, Math.max(0.08, opacity));
    this.emit();
  }

  randomColor() {
    const pick = randomChartPick();
    return this.setChart(pick.turns, pick.radius);
  }

  placeImage(image: CanvasImageSource, srcW: number, srcH: number) {
    const ctx = this.ctx;
    if (!ctx || srcW < 1 || srcH < 1) return;
    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;
    const fit = Math.min(cssW / srcW, cssH / srcH);
    const w = srcW * fit;
    const h = srcH * fit;
    this.pushUndo();
    ctx.drawImage(image, (cssW - w) / 2, (cssH - h) / 2, w, h);
    this.hasPaint = true;
    this.strokeOpen = false;
    this.emit();
  }

  clear() {
    if (!this.ctx) return;
    if (this.hasPaint) this.pushUndo();
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    this.hasPaint = false;
    this.strokeOpen = false;
    this.size = 0;
    this.beginWait = true;
    this.emit();
  }

  undo(): boolean {
    const data = this.history.pop();
    this.strokeOpen = false;
    if (!data || !this.ctx) {
      this.emit();
      return false;
    }
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.putImageData(data, 0, 0);
    this.ctx.restore();
    this.hasPaint = inkIn(data);
    this.emit();
    return true;
  }

  async exportImage(): Promise<string> {
    const src = this.canvas;
    const maxEdge = 1600;
    const fit = Math.min(1, maxEdge / Math.max(src.width, src.height));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(src.width * fit));
    out.height = Math.max(1, Math.round(src.height * fit));
    const ctx = out.getContext("2d");
    if (!ctx) return "";
    ctx.fillStyle = "#f3efe6";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.86);
  }
}
