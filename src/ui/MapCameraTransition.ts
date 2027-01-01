import type { WorldMapViewBox } from '../core/systems/worldMap';

/** 镜头从屏幕上的实际位置接续；重定向和手动拖动都能取消旧动画。 */
export class MapCameraTransition {
  private frame: number | null = null;

  constructor(
    private readonly current: () => WorldMapViewBox,
    private readonly apply: (view: WorldMapViewBox) => void,
    private readonly motionEnabled: () => boolean,
  ) {}

  moveTo(target: WorldMapViewBox, duration = 640): void {
    this.cancel();
    const from = { ...this.current() };
    const to = { ...target };
    if (duration <= 0 || !this.motionEnabled() ||
      Math.max(...(['x', 'y', 'w', 'h'] as const).map(k => Math.abs(from[k] - to[k]))) < 0.1) {
      this.apply(to);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      this.frame = null;
      const progress = this.motionEnabled() ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      const t = progress * progress * (3 - 2 * progress);
      this.apply({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        w: from.w + (to.w - from.w) * t,
        h: from.h + (to.h - from.h) * t,
      });
      if (progress < 1) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  cancel(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }
}
