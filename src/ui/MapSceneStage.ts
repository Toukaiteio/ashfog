import type { ContentRegistry } from '../core/Registry';
import type { EventNode } from '../core/types';

const TRAIN_ART = `<svg class="map-scene-animation" viewBox="0 0 260 80" fill="none" aria-hidden="true" focusable="false">
  <g aria-hidden="true">
    <path class="scene-speed-line scene-loop" d="M28 31H66" />
    <path class="scene-speed-line scene-loop" d="M16 43H58" />
    <path class="scene-speed-line scene-loop" d="M35 55H66" />
  </g>
  <g class="scene-car">
    <path d="M78 32Q78 28 82 28H139Q143 28 143 32V57H78ZM152 28H204Q211 28 216 35L233 51V57H152ZM143 49H152" />
    <rect x="88" y="36" width="14" height="10" rx="1" />
    <rect x="117" y="36" width="14" height="10" rx="1" />
    <rect x="163" y="36" width="14" height="10" rx="1" />
    <rect x="188" y="36" width="14" height="10" rx="1" />
    <path d="M211 36H214L226 47H211Z" />
  </g>
</svg>`;

const SCENE_ART = `<svg class="map-scene-animation" viewBox="0 0 260 80" fill="none" aria-hidden="true" focusable="false">
  <path d="M130 63Q115 53 92 57V25Q115 21 130 31Q145 21 168 25V57Q145 53 130 63ZM130 31V63M86 33V64Q111 60 130 69Q149 60 174 64V33" />
  <g class="scene-page scene-loop"><path d="M101 35Q113 34 121 39M101 44Q113 43 121 48M139 39Q148 34 159 35M139 48Q148 43 159 44" /></g>
</svg>`;

/** 只使用节点明确提供的信息，不从尚未显示的正文或下一节点提取内容。 */
export function mapSceneContent(reg: ContentRegistry, node: EventNode): { kind: 'scene' | 'journey'; title: string } {
  const scene = node.mapScene;
  return {
    kind: scene?.kind ?? 'scene',
    title: reg.t(scene?.titleKey ?? node.world?.locationKey ?? node.titleKey),
  };
}

/** 地图淡出后收成紧凑的场景插画，高度变化与正文一起平滑过渡。 */
export class MapSceneStage {
  readonly mapSurface: HTMLElement;
  private readonly sceneSurface: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readyFrame: number | null = null;
  private sceneSignature = '';
  private showingMap = false;
  private lastWidth = 0;

  constructor(private readonly host: HTMLElement) {
    host.innerHTML = `<div class="wmap-stage">
      <div class="wmap-surface wmap-surface-map" aria-hidden="true" inert></div>
      <section class="wmap-surface wmap-surface-scene" aria-hidden="true" inert></section>
    </div>`;
    this.mapSurface = host.querySelector<HTMLElement>('.wmap-surface-map')!;
    this.sceneSurface = host.querySelector<HTMLElement>('.wmap-surface-scene')!;
    this.stage = host.querySelector<HTMLElement>('.wmap-stage')!;
    this.resizeObserver = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width !== this.lastWidth) this.syncHeight(entry.contentRect.width);
    });
    this.resizeObserver.observe(this.stage);
    this.resetTransition();
  }

  get mapVisible(): boolean { return this.showingMap; }

  showMap(): void { this.setMode(true); }

  showScene(reg: ContentRegistry, node: EventNode): void {
    const scene = mapSceneContent(reg, node);
    const signature = JSON.stringify(scene);
    if (signature !== this.sceneSignature) {
      this.sceneSignature = signature;
      this.sceneSurface.setAttribute('aria-label', scene.title);
      this.sceneSurface.innerHTML = scene.kind === 'journey' ? TRAIN_ART : SCENE_ART;
    }
    this.setMode(false);
  }

  private setMode(map: boolean): void {
    const outgoing = map ? this.sceneSurface : this.mapSurface;
    // 不把键盘焦点留在即将淡出的地图按钮上，也不抢走正文中的焦点。
    if (outgoing.contains(document.activeElement)) (document.activeElement as HTMLElement | null)?.blur();
    const modeChanged = this.showingMap !== map;
    this.showingMap = map;
    this.host.dataset.view = map ? 'map' : 'scene';
    if (modeChanged || this.lastWidth === 0) this.syncHeight(this.stage.getBoundingClientRect().width);
    for (const [surface, active] of [[this.mapSurface, map], [this.sceneSurface, !map]] as const) {
      surface.inert = !active;
      surface.setAttribute('aria-hidden', String(!active));
    }
  }

  private syncHeight(width: number): void {
    this.lastWidth = width;
    this.stage.style.height = `${this.showingMap ? width * 400 / 820 : 80}px`;
  }

  /** 初次挂载与读档直接呈现当前场景，不播放上一个存档的退场动画。 */
  resetTransition(): void {
    if (this.readyFrame !== null) cancelAnimationFrame(this.readyFrame);
    this.host.classList.remove('is-stage-ready');
    this.readyFrame = requestAnimationFrame(() => {
      this.readyFrame = null;
      if (this.host.isConnected) this.host.classList.add('is-stage-ready');
    });
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    if (this.readyFrame !== null) cancelAnimationFrame(this.readyFrame);
    this.readyFrame = null;
  }
}
