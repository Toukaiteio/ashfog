import type { WorldMapEffect, WorldMapViewBox } from '../core/systems/worldMap';

interface BoltSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}

interface LightningBolt {
  segments: BoltSegment[];
  life: number;
  maxLife: number;
}

interface FogSource {
  x: number;
  y: number;
  delay: number;
  speed: number;
  crimson: number;
  primary: boolean;
}

interface SanctuaryLamp {
  x: number;
  y: number;
  radius: number;
  /** 已连通的分灯与观测窗口不随寝室总灯的燃料缩小。 */
  steady?: boolean;
}

interface SeepWisp {
  lampIndex: number;
  angle: number;
  angularDrift: number;
  startRatio: number;
  endRatio: number;
  radius: number;
  life: number;
  maxLife: number;
}

const NOISE_W = 144;
const NOISE_H = 70;
const WORLD_NOISE_SCALE = 370;

const PERM = (() => {
  const p = new Uint8Array(512);
  const src = new Uint8Array(256);
  for (let i = 0; i < 256; i++) src[i] = i;
  let s = 133791;
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = src[i];
    src[i] = src[j];
    src[j] = tmp;
  }
  for (let i = 0; i < 512; i++) p[i] = src[i & 255];
  return p;
})();

function hash2(ix: number, iy: number): number {
  return PERM[(PERM[ix & 255] + (iy & 255)) & 255] / 255;
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number): number {
  let val = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    val += vnoise(x * freq, y * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function subdivideBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  depth: number,
  thickness: number,
  out: BoltSegment[],
): void {
  if (depth <= 0) {
    out.push({ x1, y1, x2, y2, thickness });
    return;
  }
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = (Math.random() - 0.5) * 2 * jitter;
  const px = mx + nx * offset;
  const py = my + ny * offset;
  subdivideBolt(x1, y1, px, py, jitter * 0.58, depth - 1, thickness, out);
  subdivideBolt(px, py, x2, y2, jitter * 0.58, depth - 1, thickness, out);
}

function spawnBolt(originX: number, originY: number, intense: boolean): LightningBolt {
  const angle = Math.random() * Math.PI * 2;
  const startOff = Math.random() * (intense ? 50 : 80);
  const length = (intense ? 180 : 125) + Math.random() * (intense ? 230 : 155);
  const x1 = originX + Math.cos(angle) * startOff;
  const y1 = originY + Math.sin(angle) * startOff * 0.85;
  const endAngle = angle + (Math.random() - 0.5) * 0.62;
  const x2 = x1 + Math.cos(endAngle) * length;
  const y2 = y1 + Math.sin(endAngle) * length * 0.85;

  const segments: BoltSegment[] = [];
  subdivideBolt(x1, y1, x2, y2, length * 0.25, 4, intense ? 1.15 : 0.9, segments);

  const forkCount = intense ? (Math.random() < 0.75 ? 2 : 1) : (Math.random() < 0.55 ? 1 : 0);
  for (let i = 0; i < forkCount; i++) {
    const anchor = segments[Math.floor(segments.length * (0.25 + Math.random() * 0.45))];
    if (!anchor) continue;
    const forkAngle = endAngle + (Math.random() < 0.5 ? -1 : 1) * (0.42 + Math.random() * 0.48);
    const forkLen = length * (0.34 + Math.random() * 0.26);
    subdivideBolt(
      anchor.x1,
      anchor.y1,
      anchor.x1 + Math.cos(forkAngle) * forkLen,
      anchor.y1 + Math.sin(forkAngle) * forkLen * 0.85,
      forkLen * 0.26,
      3,
      intense ? 0.68 : 0.5,
      segments,
    );
  }

  return {
    segments,
    life: 0,
    maxLife: intense ? 0.28 + Math.random() * 0.14 : 0.24 + Math.random() * 0.12,
  };
}

export class WorldMapSmokeLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D | null;
  private imgData: ImageData | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private timeAcc = 0;
  private eruptionElapsed = 0;
  private fieldTimer = 0;
  private effect: WorldMapEffect = 'none';
  private sources: FogSource[] = [];
  private sanctuaries: SanctuaryLamp[] = [];
  private lampStrength = 1;
  private bolts: LightningBolt[] = [];
  private nextBoltIn = 1.0;
  private seepWisps: SeepWisp[] = [];
  private nextSeepIn = 1.2;
  private getViewBox: () => WorldMapViewBox;
  private motionEnabled: () => boolean;

  constructor(getViewBox: () => WorldMapViewBox, motionEnabled: () => boolean) {
    this.getViewBox = getViewBox;
    this.motionEnabled = motionEnabled;
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = NOISE_W;
    this.offscreen.height = NOISE_H;
    this.offCtx = this.offscreen.getContext('2d');
    if (this.offCtx) {
      this.imgData = this.offCtx.createImageData(NOISE_W, NOISE_H);
    }
  }

  attach(
    canvas: HTMLCanvasElement,
    effect: WorldMapEffect,
    primaryX: number,
    primaryY: number,
    sanctuaries: SanctuaryLamp[],
    lampStrength = 1,
    animateIntro = true,
  ): void {
    const effectChanged = this.effect !== effect;
    const canvasChanged = this.canvas !== canvas;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.effect = effect;
    this.sanctuaries = sanctuaries;
    this.lampStrength = Math.max(0.25, Math.min(1, lampStrength));
    this.sources = [
      { x: primaryX, y: primaryY, delay: 0, speed: 520, crimson: 1.0, primary: true },
      { x: 2250, y: 360, delay: 0.42, speed: 460, crimson: 0.62, primary: false },
      { x: 320, y: 240, delay: 0.72, speed: 480, crimson: 0.54, primary: false },
      { x: 520, y: 2560, delay: 0.92, speed: 460, crimson: 0.48, primary: false },
      { x: 4320, y: 2460, delay: 0.68, speed: 440, crimson: 0.56, primary: false },
    ];

    if (effect === 'none' || !this.ctx || !this.offCtx || !this.imgData) {
      this.stop();
      return;
    }

    if (effectChanged || canvasChanged) {
      if (effectChanged) {
        this.eruptionElapsed = effect === 'eruption' && animateIntro ? 0 : 99;
        this.bolts = [];
        this.seepWisps = [];
      }
      this.nextBoltIn = effect === 'eruption' ? 0.5 + Math.random() * 0.7 : 2.2 + Math.random() * 2.4;
      this.nextSeepIn = 0.8 + Math.random() * 1.4;
      this.fieldTimer = 1;
    }

    if (effect === 'eruption' && !animateIntro) this.eruptionElapsed = 99;

    this.resizeIfNeeded();
    if (!this.motionEnabled()) {
      this.stopLoopOnly();
      this.eruptionElapsed = effect === 'eruption' && animateIntro ? 3.8 : 99;
      this.renderSmokeField(2.1, 0);
      this.drawFrame();
      return;
    }
    this.renderSmokeField(this.timeAcc, 0);
    this.drawFrame();
    this.startLoop();
  }

  redrawNow(): void {
    if (!this.canvas || !this.ctx || this.effect === 'none') return;
    this.resizeIfNeeded();
    this.fieldTimer = 1;
    if (this.rafId === null) this.renderSmokeField(2.1, 0);
    this.drawFrame();
  }

  /** 保留最后一帧供场景淡出使用，同时停止后台雾层计算。 */
  pause(): void {
    this.stopLoopOnly();
  }

  stop(): void {
    this.stopLoopOnly();
    if (this.canvas && this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.effect = 'none';
    this.canvas = null;
    this.ctx = null;
    this.bolts = [];
    this.seepWisps = [];
  }

  private stopLoopOnly(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTs = 0;
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (!this.canvas?.isConnected || !this.ctx || this.effect === 'none') {
        this.stop();
        return;
      }
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.timeAcc += dt;
      if (this.effect === 'eruption') this.eruptionElapsed += dt;
      this.fieldTimer += dt;
      this.resizeIfNeeded();
      const flashBoost = this.stepBolts(dt);
      this.stepSeepWisps(dt);
      if (this.fieldTimer >= 0.048 || flashBoost > 0.05) {
        this.fieldTimer = 0;
        this.renderSmokeField(this.timeAcc, flashBoost);
      }
      this.drawFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private resizeIfNeeded(): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private stepBolts(dt: number): number {
    const intense = this.effect === 'eruption';
    let maxFlash = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life += dt;
      if (bolt.life >= bolt.maxLife) {
        this.bolts.splice(i, 1);
        continue;
      }
      const t = bolt.life / bolt.maxLife;
      const flicker = t < 0.24 ? 1 : t < 0.39 ? 0.35 : t < 0.6 ? 0.92 : Math.max(0, (1 - t) * 1.9);
      if (flicker > maxFlash) maxFlash = flicker;
    }

    this.nextBoltIn -= dt;
    if (this.nextBoltIn <= 0 && this.sources.length > 0) {
      const vb = this.getViewBox();
      let pick = this.sources[0];
      if (Math.random() < (intense ? 0.26 : 0.2)) {
        const secondary = this.sources.filter(
          (s) =>
            !s.primary &&
            s.x > vb.x - 160 &&
            s.x < vb.x + vb.w + 160 &&
            s.y > vb.y - 160 &&
            s.y < vb.y + vb.h + 160,
        );
        if (secondary.length > 0) {
          pick = secondary[Math.floor(Math.random() * secondary.length)];
        }
      }
      const active = this.effect === 'ashfog' || this.eruptionElapsed > pick.delay + 0.15;
      if (active) {
        this.bolts.push(spawnBolt(pick.x, pick.y, intense && pick.primary));
      }
      if (intense && Math.random() < 0.3) {
        this.nextBoltIn = 0.16 + Math.random() * 0.18;
      } else {
        this.nextBoltIn = intense ? 0.95 + Math.random() * 1.7 : 3.2 + Math.random() * 4.4;
      }
    }
    return maxFlash;
  }

  private stepSeepWisps(dt: number): void {
    if (this.sanctuaries.length === 0) return;
    for (let i = this.seepWisps.length - 1; i >= 0; i--) {
      const w = this.seepWisps[i];
      w.life += dt;
      w.angle += w.angularDrift * dt;
      if (w.life >= w.maxLife) this.seepWisps.splice(i, 1);
    }
    this.nextSeepIn -= dt;
    if (this.nextSeepIn <= 0 && this.seepWisps.length < 4) {
      const lamps = this.sanctuaries.filter((lamp) => !lamp.steady);
      if (lamps.length === 0) return;
      const lampIndex = this.sanctuaries.indexOf(lamps[Math.floor(Math.random() * lamps.length)]);
      this.seepWisps.push({
        lampIndex,
        angle: Math.random() * Math.PI * 2,
        angularDrift: (Math.random() - 0.5) * 0.18,
        startRatio: 1.06 + Math.random() * 0.14,
        endRatio: 0.42 + Math.random() * 0.24,
        radius: 105 + Math.random() * 75,
        life: 0,
        maxLife: 4.6 + Math.random() * 3.8,
      });
      this.nextSeepIn = 1.6 + Math.random() * 2.2;
    }
  }

  private renderSmokeField(timeSec: number, flashBoost: number): void {
    if (!this.offCtx || !this.imgData) return;
    const vb = this.getViewBox();
    if (vb.w <= 0 || vb.h <= 0) return;

    const intense = this.effect === 'eruption';
    const isExpanding = intense && this.eruptionElapsed < 11;
    const t = timeSec * (intense ? 0.28 : 0.12);
    const data = this.imgData.data;
    const lampScale = 0.62 + 0.38 * this.lampStrength;
    const windows = this.sanctuaries.map((lamp) => {
      const radius = lamp.steady ? lamp.radius : lamp.radius * lampScale;
      // 两项噪声最大能把边界向外推 (165 + 85) / 2。
      return { x: lamp.x, y: lamp.y, radius, extent: radius * 1.14 + 125 };
    }).filter((w) => w.x + w.extent >= vb.x && w.x - w.extent <= vb.x + vb.w &&
      w.y + w.extent >= vb.y && w.y - w.extent <= vb.y + vb.h);
    const activeWisps = this.seepWisps.map((w) => {
      const lamp = this.sanctuaries[w.lampIndex] ?? this.sanctuaries[0];
      const p = w.life / w.maxLife;
      const eased = 1 - Math.pow(1 - p, 2);
      const ratio = w.startRatio + (w.endRatio - w.startRatio) * eased;
      const dist = lamp.radius * lampScale * ratio;
      return {
        wx: lamp.x + Math.cos(w.angle) * dist,
        wy: lamp.y + Math.sin(w.angle) * dist,
        radius: w.radius,
        fade: Math.sin(p * Math.PI),
      };
    });

    for (let iy = 0; iy < NOISE_H; iy++) {
      const vNorm = (iy / (NOISE_H - 1) - 0.5) * 2;
      const wy = vb.y + (iy / (NOISE_H - 1)) * vb.h;
      const ny = wy / WORLD_NOISE_SCALE;
      for (let ix = 0; ix < NOISE_W; ix++) {
        const uNorm = (ix / (NOISE_W - 1) - 0.5) * 2;
        const wx = vb.x + (ix / (NOISE_W - 1)) * vb.w;
        const nx = wx / WORLD_NOISE_SCALE;
        const idx = (iy * NOISE_W + ix) * 4;

        const qx = fbm(nx * 0.9 + t * 0.72, ny * 0.9 - t * 0.48);
        const qy = fbm(nx * 0.9 - t * 0.52 + 5.2, ny * 0.9 + t * 0.62 + 1.3);
        const rx = fbm(nx * 1.15 + 1.85 * qx + 1.7 + t * 0.42, ny * 1.15 + 1.85 * qy + 9.2 - t * 0.34);
        const ry = fbm(nx * 1.15 + 1.85 * qx + 8.3 - t * 0.34, ny * 1.15 + 1.85 * qy + 2.8 + t * 0.48);
        const n = fbm(nx * 1.0 + 1.35 * rx, ny * 1.0 + 1.35 * ry);

        const vpEdge = smoothstep(1.18, 0.74, Math.hypot(uNorm * 0.92, vNorm * 0.96) + (n - 0.5) * 0.24);
        if (vpEdge <= 0.004) {
          data[idx + 3] = 0;
          continue;
        }

        let fogMask = 1;
        let frontBoost = 0;
        let crimsonWeight = 0;

        for (let s = 0; s < this.sources.length; s++) {
          const src = this.sources[s];
          const d = Math.hypot(wx - src.x, wy - src.y);
          crimsonWeight = Math.max(crimsonWeight, smoothstep(660, 40, d) * src.crimson);
          if (isExpanding) {
            const localT = Math.max(0, this.eruptionElapsed - src.delay);
            const spread = localT * src.speed;
            const warpedD = d - (n - 0.5) * 340 - (qx - 0.5) * 180;
            const localMask = localT > 0 ? smoothstep(spread + 200, spread - 180, warpedD) : 0;
            if (localMask > fogMask || s === 0) {
              if (s === 0) fogMask = localMask;
              else fogMask = Math.max(fogMask, localMask);
            }
            if (localT > 0) {
              const band = Math.exp(-Math.pow((warpedD - spread) / 145, 2));
              frontBoost = Math.max(frontBoost, band * src.crimson);
            }
          }
        }

        if (fogMask <= 0.005) {
          data[idx + 3] = 0;
          continue;
        }

        let minLampRatio = 9;
        for (const lamp of windows) {
          const dx = wx - lamp.x;
          const dy = wy - lamp.y;
          if (Math.abs(dx) > lamp.extent || Math.abs(dy) > lamp.extent) continue;
          const ld = Math.hypot(dx, dy) + (n - 0.5) * 165 + (ry - 0.5) * 85;
          minLampRatio = Math.min(minLampRatio, ld / lamp.radius);
          if (minLampRatio <= 0.5) break;
        }

        let repel = smoothstep(1.14, 0.5, minLampRatio);
        if (repel > 0.01 && activeWisps.length > 0) {
          let seep = 0;
          for (let k = 0; k < activeWisps.length; k++) {
            const w = activeWisps[k];
            const wd = Math.hypot(wx - w.wx, wy - w.wy) + (rx - 0.5) * 95 + (n - 0.5) * 80;
            if (wd < w.radius) {
              const sVal = smoothstep(w.radius, 0, wd) * w.fade;
              if (sVal > seep) seep = sVal;
            }
          }
          if (seep > 0) repel = Math.max(0, repel - seep * 0.88);
        }

        const smoke = smoothstep(0.08, 0.82, n) * fogMask * (1 - repel);

        const veinA = 1 - Math.abs(rx * 2 - 1);
        const veinB = 1 - Math.abs(ry * 2 - 1);
        const vein = Math.pow(Math.max(veinA, veinB * 0.86), 4.6);
        const localCrimson = Math.max(0.14, crimsonWeight);
        const thread = vein * smoothstep(0.14, 0.72, n) * (1 - repel);
        const crimsonCore = Math.pow(crimsonWeight, 1.8) * (intense ? 0.34 : 0.16) * smoothstep(0.2, 0.8, n) * (1 - repel);
        const redGlow = Math.min(
          1,
          thread * localCrimson * (intense ? 1.55 : 0.96)
            + crimsonCore
            + frontBoost * vein * 1.35
            + flashBoost * thread * localCrimson * 1.6,
        );

        const baseA = (intense ? 0.78 : 0.58) * fogMask * (1 - repel);
        const soot = smoke * baseA;
        const baseR = 6 + (1 - n) * 8;
        const baseG = 7 + (1 - n) * 9;
        const baseB = 10 + (1 - n) * 12;

        const r = baseR + redGlow * 204;
        const g = baseG + redGlow * redGlow * 34;
        const b = baseB + redGlow * 26;
        const a = Math.min(238, Math.round((soot * 0.9 + redGlow * 0.28 * fogMask * (1 - repel)) * vpEdge * 255));

        data[idx] = Math.min(255, Math.round(r));
        data[idx + 1] = Math.min(255, Math.round(g));
        data[idx + 2] = Math.min(255, Math.round(b));
        data[idx + 3] = a;
      }
    }

    this.offCtx.putImageData(this.imgData, 0, 0);
  }

  private drawFrame(): void {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.offscreen, 0, 0, w, h);

    if (this.bolts.length === 0) return;

    const vb = this.getViewBox();
    if (vb.w <= 0 || vb.h <= 0) return;
    const sx = w / vb.w;
    const sy = h / vb.h;
    const scale = (sx + sy) / 2;
    const toX = (wx: number) => (wx - vb.x) * sx;
    const toY = (wy: number) => (wy - vb.y) * sy;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const bolt of this.bolts) {
      const t = bolt.life / bolt.maxLife;
      const flicker = t < 0.24 ? 1 : t < 0.39 ? 0.35 : t < 0.6 ? 0.92 : Math.max(0, (1 - t) * 1.9);
      const a = Math.max(0, Math.min(1, flicker));
      if (a <= 0.02) continue;

      for (const seg of bolt.segments) {
        const sx1 = toX(seg.x1);
        const sy1 = toY(seg.y1);
        const sx2 = toX(seg.x2);
        const sy2 = toY(seg.y2);

        ctx.strokeStyle = `rgba(182, 26, 32, ${(0.36 * a).toFixed(3)})`;
        ctx.lineWidth = seg.thickness * 6.5 * Math.max(0.8, scale);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(238, 80, 72, ${(0.72 * a).toFixed(3)})`;
        ctx.lineWidth = seg.thickness * 2.4 * Math.max(0.8, scale);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 234, 228, ${(0.95 * a).toFixed(3)})`;
        ctx.lineWidth = seg.thickness * 1.0 * Math.max(0.75, scale);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
