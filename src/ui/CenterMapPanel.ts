import type { GameEngine } from '../core/GameEngine';
import type { WorldMapLandmark, WorldMapTextCue } from '../core/systems/worldMapTypes';
import {
  buildWorldMapGraph,
  canShowPersistentWorldMap,
  findWorldMapPath,
  isFreeWorldMap,
  type WorldMapEdgeView,
  type WorldMapEffect,
  type WorldMapNodeView,
  type WorldMapViewBox,
} from '../core/systems/worldMap';
import { escapeHtml } from './Modals';
import { iconMarkup } from './components/Icon';
import { WorldMapSmokeLayer } from './worldMapFogCanvas';
import { buildWarFogSvg, edgePath, storyMapViewBox } from './worldMapPresentation';
import { StoryMapEffects } from './StoryMapEffects';
import { roadTerrainSvg, roadViewBox } from './roadMapPresentation';
import { MapSceneStage } from './MapSceneStage';
import { MapCameraTransition } from './MapCameraTransition';
import { findStoryMapPath } from '../core/systems/storyMapTravel';

export interface WorldMapPeekOptions {
  duration?: number;
  returnAfter?: boolean;
  zoomWidth?: number;
}

interface TravelAnimState {
  pathIds: string[];
  targetNodeId: string;
  action: 'pathfind' | 'none';
  stepIndex: number;
  rafId: number | null;
  timerId: number | null;
  cancelled: boolean;
}

interface PeekAnimState {
  originViewBox: WorldMapViewBox;
  rafId: number | null;
  timerId: number | null;
  cancelled: boolean;
}

const BOARD_ASPECT = 820 / 400;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildViewportMask(vb: WorldMapViewBox): string {
  // 视口只做宽幅羽化，不用椭圆裁剪，避免连续雾层显出一圈硬轮廓。
  return `<defs class="wmap-edge-defs">
      <linearGradient id="wmap-edge-x">
        <stop offset="0" stop-color="white" stop-opacity="0" />
        <stop offset="0.14" stop-color="white" />
        <stop offset="0.86" stop-color="white" />
        <stop offset="1" stop-color="white" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="wmap-edge-y" x2="0" y2="1">
        <stop offset="0" stop-color="white" stop-opacity="0" />
        <stop offset="0.2" stop-color="white" />
        <stop offset="0.8" stop-color="white" />
        <stop offset="1" stop-color="white" stop-opacity="0" />
      </linearGradient>
      <mask id="wmap-edge-y-mask" maskUnits="userSpaceOnUse" x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}">
        <rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="url(#wmap-edge-y)" />
      </mask>
      <mask id="wmap-edge-mask" maskUnits="userSpaceOnUse" x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}">
        <rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="url(#wmap-edge-x)" mask="url(#wmap-edge-y-mask)" />
      </mask>
    </defs>`;
}

function findEdgeBetween(edges: readonly WorldMapEdgeView[], a: string, b: string): WorldMapEdgeView | undefined {
  return edges.find((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
}

function sampleEdgePoint(
  from: WorldMapNodeView,
  to: WorldMapNodeView,
  edge: WorldMapEdgeView | undefined,
  t: number,
): { x: number; y: number } {
  if (edge?.style === 'elbow') {
    const cornerX = edge.from === from.id ? from.x : to.x;
    const cornerY = edge.from === from.id ? to.y : from.y;
    const len1 = Math.hypot(cornerX - from.x, cornerY - from.y);
    const len2 = Math.hypot(to.x - cornerX, to.y - cornerY);
    const total = len1 + len2;
    if (total > 0) {
      const dist = t * total;
      if (dist <= len1) {
        const k = len1 > 0 ? dist / len1 : 0;
        return { x: from.x + (cornerX - from.x) * k, y: from.y + (cornerY - from.y) * k };
      }
      const k = len2 > 0 ? (dist - len1) / len2 : 1;
      return { x: cornerX + (to.x - cornerX) * k, y: cornerY + (to.y - cornerY) * k };
    }
  }
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + 2 * t * (1 - t) * (edge?.bendY ?? 0),
  };
}

export class CenterMapPanel {
  private root: HTMLElement | null = null;
  private stage: MapSceneStage | null = null;
  private lastSig = '';
  private lastFogSig = '';
  private lastFocusMapId = '';
  private lastCurrentId: string | null = null;
  private lastLocId: string | null = null;
  private lastNodesById = new Map<string, WorldMapNodeView>();
  private lastNodes: WorldMapNodeView[] = [];
  private lastEdges: WorldMapEdgeView[] = [];
  private lastFoggedIds: Set<string> | null = null;
  private lastMapId = 'oran_campus';
  private mapEffect: WorldMapEffect = 'none';
  private lastStoryFocus = '';
  private travelAnim: TravelAnimState | null = null;
  private peekAnim: PeekAnimState | null = null;
  private peekNodeId: string | null = null;
  private storyLandmark: WorldMapLandmark | null = null;
  private storyLandmarkUntil = 0;
  private viewBox: WorldMapViewBox = { x: 0, y: 0, w: 1230, h: 600 };
  private worldW = 4680;
  private worldH = 1320;
  private smokeLayer: WorldMapSmokeLayer;
  private readonly camera: MapCameraTransition;
  private dragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOriginX = 0;
  private dragOriginY = 0;

  constructor(
    private readonly engine: GameEngine,
    private readonly onChoice: (choiceId: string) => void,
    private readonly storyEffects = new StoryMapEffects(),
  ) {
    this.camera = new MapCameraTransition(
      () => this.viewBox,
      (view) => {
        this.viewBox = this.clampViewBox(view);
        const board = this.root?.querySelector<HTMLElement>('.wmap-board');
        if (board) this.syncViewport(board);
      },
      () => this.motionEnabled(),
    );
    this.smokeLayer = new WorldMapSmokeLayer(
      () => this.viewBox,
      () => this.motionEnabled(),
    );
  }

  mount(): void {
    if (this.root?.isConnected) return;
    const el = document.createElement('div');
    el.id = 'world-map-host';
    el.className = 'wmap-host';
    const logBox = document.getElementById('log-box');
    if (logBox?.parentElement) {
      logBox.parentElement.insertBefore(el, document.getElementById('festival-scene') ?? logBox);
    } else {
      document.querySelector('.center-inner')?.prepend(el);
    }
    this.root = el;
    this.stage?.dispose();
    this.stage = new MapSceneStage(el);
    this.lastSig = '';
    this.lastFogSig = '';
    this.lastFoggedIds = null;
    this.lastFocusMapId = '';
    this.lastStoryFocus = '';
    this.lastCurrentId = null;
    this.lastLocId = null;
  }

  unmount(): void {
    this.camera.cancel();
    this.cancelTravel();
    this.cancelPeekAnim();
    this.smokeLayer.stop();
    this.peekNodeId = null;
    this.storyLandmark = null;
    this.stage?.dispose();
    this.stage = null;
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
    this.lastFogSig = '';
    this.lastFoggedIds = null;
    this.lastFocusMapId = '';
    this.lastStoryFocus = '';
    this.lastCurrentId = null;
    this.lastLocId = null;
    this.lastNodesById.clear();
    this.lastNodes = [];
    this.lastEdges = [];
  }

  cancelTravel(): void {
    if (!this.travelAnim) return;
    const anim = this.travelAnim;
    anim.cancelled = true;
    if (anim.rafId !== null) cancelAnimationFrame(anim.rafId);
    if (anim.timerId !== null) window.clearTimeout(anim.timerId);
    this.travelAnim = null;
    this.clearTravelVisuals();
  }

  private cancelPeekAnim(): void {
    if (!this.peekAnim) return;
    const anim = this.peekAnim;
    anim.cancelled = true;
    if (anim.rafId !== null) cancelAnimationFrame(anim.rafId);
    if (anim.timerId !== null) window.clearTimeout(anim.timerId);
    this.peekAnim = null;
  }

  resetHistory(): void {
    this.stage?.resetTransition();
    this.camera.cancel();
    this.cancelTravel();
    this.clearPeek(false);
    this.lastCurrentId = null;
    this.lastLocId = null;
    this.lastSig = '';
    this.lastFogSig = '';
    this.lastFoggedIds = null;
    this.lastStoryFocus = '';
    this.lastFocusMapId = '';
  }

  showStoryCue(cue: WorldMapTextCue): void {
    this.peek(cue.nodeId, { duration: cue.duration, returnAfter: !cue.landmark }, cue.landmark);
  }

  clearStoryLandmark(holdBriefly = false): void {
    if (!this.storyLandmark) return;
    const anim = this.peekAnim;
    const remaining = this.storyLandmarkUntil - performance.now();
    if (holdBriefly && anim && remaining > 0) {
      if (anim.timerId !== null) window.clearTimeout(anim.timerId);
      anim.timerId = window.setTimeout(() => {
        if (this.peekAnim === anim) this.clearPeek(true);
      }, remaining);
    } else {
      this.clearPeek(true);
    }
  }

  peek(targetKey: string, options: WorldMapPeekOptions = {}, landmark: WorldMapLandmark | null = null): boolean {
    if (!this.root?.isConnected || this.lastNodes.length === 0) {
      this.render();
    }
    if (!this.isVisible()) return false;
    const board = this.root?.querySelector<HTMLElement>('.wmap-board');
    if (!board) return false;
    const targetNode = this.lastNodes.find(
      (n) => n.id === targetKey || n.nodeId === targetKey || n.regionId === targetKey,
    );
    if (!targetNode) return false;

    this.camera.cancel();
    this.cancelTravel();
    const originViewBox = this.peekAnim?.originViewBox ?? { ...this.viewBox };
    this.cancelPeekAnim();

    const targetW = Math.min(this.worldW, this.worldH * BOARD_ASPECT, options.zoomWidth ?? 1260);
    const targetH = targetW / BOARD_ASPECT;
    const targetVb = this.clampViewBox({
      x: targetNode.x + (landmark?.dx ?? 0) - targetW / 2,
      y: targetNode.y + (landmark?.dy ?? 0) - targetH / 2,
      w: targetW,
      h: targetH,
    });

    this.storyLandmark = landmark;
    // 补全或瞬间显示整段对白时，也给标注留出可见时间。
    this.storyLandmarkUntil = landmark ? performance.now() + 2400 : 0;
    this.peekNodeId = targetNode.id;
    this.syncFogAndPeekVisuals(board);

    const anim: PeekAnimState = {
      originViewBox,
      rafId: null,
      timerId: null,
      cancelled: false,
    };
    this.peekAnim = anim;

    const holdMs = options.duration ?? 2600;
    const returnAfter = options.returnAfter !== false;

    const scheduleReturn = () => {
      if (anim.cancelled || !returnAfter) return;
      anim.timerId = window.setTimeout(() => {
        anim.timerId = null;
        if (anim.cancelled || !board.isConnected) return;
        this.animateCamera(anim, board, anim.originViewBox, 720, () => {
          if (anim.cancelled) return;
          this.peekAnim = null;
          this.peekNodeId = null;
          this.syncFogAndPeekVisuals(board);
        });
      }, holdMs);
    };

    if (!this.motionEnabled()) {
      this.viewBox = targetVb;
      this.syncViewport(board);
      if (returnAfter) {
        anim.timerId = window.setTimeout(() => {
          anim.timerId = null;
          if (anim.cancelled || !board.isConnected) return;
          this.viewBox = this.clampViewBox(anim.originViewBox);
          this.syncViewport(board);
          this.peekAnim = null;
          this.peekNodeId = null;
          this.syncFogAndPeekVisuals(board);
        }, holdMs);
      }
      return true;
    }

    this.animateCamera(anim, board, targetVb, 780, scheduleReturn);
    return true;
  }

  clearPeek(returnView = false): void {
    const board = this.root?.querySelector<HTMLElement>('.wmap-board');
    const origin = this.peekAnim?.originViewBox ?? null;
    this.cancelPeekAnim();
    this.peekNodeId = null;
    this.storyLandmark = null;
    this.storyLandmarkUntil = 0;
    if (board) {
      if (returnView && origin) {
        this.camera.moveTo(this.clampViewBox(origin));
      }
      this.syncFogAndPeekVisuals(board);
    }
  }

  private animateCamera(
    anim: PeekAnimState,
    board: HTMLElement,
    to: WorldMapViewBox,
    durationMs: number,
    onDone: () => void,
  ): void {
    const from = { ...this.viewBox };
    const startAt = performance.now();
    const tick = (now: number) => {
      if (anim.cancelled || !board.isConnected) return;
      const rawT = Math.min(1, (now - startAt) / durationMs);
      const t = easeInOutCubic(rawT);
      this.viewBox = this.clampViewBox({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        w: from.w + (to.w - from.w) * t,
        h: from.h + (to.h - from.h) * t,
      });
      this.syncViewport(board);
      if (rawT < 1) {
        anim.rafId = requestAnimationFrame(tick);
        return;
      }
      anim.rafId = null;
      onDone();
    };
    anim.rafId = requestAnimationFrame(tick);
  }

  private syncFogAndPeekVisuals(board: HTMLElement): void {
    const fogSig = JSON.stringify({
      mapId: this.lastMapId,
      effect: this.mapEffect,
      peek: this.peekNodeId,
      nodes: this.lastNodes.map((n) => [n.id, n.isCurrent, n.visited, n.revealed, n.safe, n.action, Boolean(n.choice), Boolean(n.objective)]),
      edges: this.lastEdges.map((e) => [e.from, e.to, e.safe, e.style, e.bendY]),
    });
    const svgEl = board.querySelector<SVGSVGElement>('.wmap-svg');
    const hasWarFog = Boolean(svgEl?.querySelector('.wmap-war-fog'));
    const needFogRebuild = fogSig !== this.lastFogSig || hasWarFog !== (this.mapEffect === 'none');
    if (needFogRebuild || !this.lastFoggedIds) {
      this.lastFogSig = fogSig;
      const { svg: fogSvg, foggedIds } = buildWarFogSvg(
        this.worldW,
        this.worldH,
        this.mapEffect,
        this.lastNodes,
        this.lastEdges,
        this.peekNodeId,
      );
      this.lastFoggedIds = foggedIds;
      if (svgEl) {
        const maskedRoot = svgEl.querySelector('.wmap-masked-layer') ?? svgEl;
        svgEl.querySelector('.wmap-fog-defs')?.remove();
        svgEl.querySelector('.wmap-war-fog')?.remove();
        const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        tmp.innerHTML = fogSvg;
        const defs = tmp.querySelector('.wmap-fog-defs');
        const fogGroup = tmp.querySelector('.wmap-war-fog');
        if (defs) svgEl.prepend(defs);
        if (fogGroup) maskedRoot.appendChild(fogGroup);
      }
    }
    const foggedIds = this.lastFoggedIds;
    // 只借用附近地点的镜头和可见范围。回忆中的物件不是可前往的地图节点。
    board.querySelector('.wmap-landmark')?.remove();
    const landmark = this.storyLandmark;
    const anchor = landmark && this.lastNodesById.get(landmark.nodeId);
    if (landmark && anchor) {
      const marker = document.createElement('span');
      marker.className = 'wmap-node wmap-landmark';
      marker.dataset.wx = String(anchor.x + landmark.dx);
      marker.dataset.wy = String(anchor.y + landmark.dy);
      marker.dataset.labelPos = 'top';
      marker.innerHTML = `<span class="wmap-dot" aria-hidden="true"></span><span class="wmap-label">${escapeHtml(this.engine.reg.t(landmark.labelKey))}</span>`;
      board.querySelector('.wmap-nodes')?.appendChild(marker);
      this.syncViewport(board);
    }
    board.querySelectorAll<HTMLButtonElement>('[data-wmap-id]').forEach((btn) => {
      const id = btn.dataset.wmapId ?? '';
      const isPeeked = !landmark && this.peekNodeId === id;
      btn.classList.toggle('is-fogged', foggedIds.has(id));
      btn.classList.toggle('is-peeked', isPeeked);
      const existingRing = btn.querySelector('.wmap-peek-ring');
      if (isPeeked && !existingRing) {
        const ring = document.createElement('span');
        ring.className = 'wmap-peek-ring';
        ring.setAttribute('aria-hidden', 'true');
        btn.prepend(ring);
      } else if (!isPeeked && existingRing) {
        existingRing.remove();
      }
    });
  }

  isVisible(): boolean {
    return Boolean(this.root?.isConnected && this.stage?.mapVisible);
  }

  private motionEnabled(): boolean {
    if (typeof document === 'undefined' || document.documentElement.dataset.motion === 'off') return false;
    return !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  private clearTravelVisuals(): void {
    const board = this.root?.querySelector<HTMLElement>('.wmap-board');
    if (!board) return;
    board.classList.remove('is-traveling');
    board.querySelector('.wmap-travel-marker')?.remove();
    board.querySelectorAll('.is-route-ahead, .is-hot, .is-step-passed, .is-step-current, .is-route-dest, .is-route').forEach((el) => {
      el.classList.remove('is-route-ahead', 'is-hot', 'is-step-passed', 'is-step-current', 'is-route-dest', 'is-route');
    });
  }

  private clampViewBox(vb: WorldMapViewBox): WorldMapViewBox {
    const maxW = Math.min(this.worldW, this.worldH * BOARD_ASPECT);
    const w = Math.max(620, Math.min(maxW, vb.w));
    const h = w / BOARD_ASPECT;
    const x = Math.max(0, Math.min(this.worldW - w, vb.x));
    const y = Math.max(0, Math.min(this.worldH - h, vb.y));
    return { x, y, w, h };
  }

  private viewBoxKeepingPoint(view: WorldMapViewBox, wx: number, wy: number): WorldMapViewBox {
    if (this.dragging) return view;
    const padX = view.w * 0.14;
    const padY = view.h * 0.16;
    let nx = view.x;
    let ny = view.y;
    if (wx < view.x + padX) nx = wx - padX;
    else if (wx > view.x + view.w - padX) nx = wx - (view.w - padX);
    if (wy < view.y + padY) ny = wy - padY;
    else if (wy > view.y + view.h - padY) ny = wy - (view.h - padY);
    return this.clampViewBox({ ...view, x: nx, y: ny });
  }

  private panToKeepInView(board: HTMLElement, wx: number, wy: number): void {
    const next = this.viewBoxKeepingPoint(this.viewBox, wx, wy);
    if (next.x !== this.viewBox.x || next.y !== this.viewBox.y) {
      this.viewBox = next;
      this.syncViewport(board);
    }
  }

  private syncViewport(board: HTMLElement): void {
    const svg = board.querySelector<SVGSVGElement>('.wmap-svg');
    if (svg) {
      svg.setAttribute('viewBox', `${this.viewBox.x} ${this.viewBox.y} ${this.viewBox.w} ${this.viewBox.h}`);
      svg.querySelector('.wmap-edge-defs')?.remove();
      const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      tmp.innerHTML = buildViewportMask(this.viewBox);
      const defs = tmp.querySelector('.wmap-edge-defs');
      if (defs) svg.prepend(defs);
    }
    board.querySelectorAll<HTMLElement>('[data-wx]').forEach((el) => {
      const wx = Number(el.dataset.wx);
      const wy = Number(el.dataset.wy);
      const rx = (wx - this.viewBox.x) / this.viewBox.w;
      const ry = (wy - this.viewBox.y) / this.viewBox.h;
      el.style.left = `${(rx * 100).toFixed(2)}%`;
      el.style.top = `${(ry * 100).toFixed(2)}%`;
      if (el.classList.contains('wmap-node')) {
        const pos = el.dataset.labelPos;
        const padLeft = pos === 'left' ? 0.05 : 0.01;
        const padRight = pos === 'right' ? 0.05 : 0.01;
        const padTop = pos === 'top' ? 0.03 : 0.01;
        const padBottom = pos === 'bottom' ? 0.035 : 0.01;
        const fx = smoothstep(padLeft, padLeft + 0.085, rx) * smoothstep(padRight, padRight + 0.085, 1 - rx);
        const fy = smoothstep(padTop, padTop + 0.085, ry) * smoothstep(padBottom, padBottom + 0.085, 1 - ry);
        const alpha = fx * fy;
        el.style.setProperty('--wmap-edge-a', alpha.toFixed(3));
        el.style.pointerEvents = alpha <= 0.04 ? 'none' : '';
      }
    });
    this.smokeLayer.redrawNow();
  }

  private startTravelAnimation(pathIds: string[], targetNodeId: string, action: 'pathfind' | 'none'): void {
    if (pathIds.length < 2) {
      if (action === 'pathfind') this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId });
      return;
    }
    if (!this.motionEnabled()) {
      if (action === 'pathfind') {
        this.lastCurrentId = pathIds[pathIds.length - 1];
        this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId });
      }
      return;
    }
    const board = this.root?.querySelector<HTMLElement>('.wmap-board');
    if (!board) {
      if (action === 'pathfind') this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId });
      return;
    }
    const nodes = pathIds.map((id) => this.lastNodesById.get(id));
    if (nodes.some((n) => !n)) {
      if (action === 'pathfind') this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId });
      return;
    }
    const pathNodes = nodes as WorldMapNodeView[];

    this.cancelTravel();
    const anim: TravelAnimState = {
      pathIds,
      targetNodeId,
      action,
      stepIndex: 0,
      rafId: null,
      timerId: null,
      cancelled: false,
    };
    this.travelAnim = anim;

    this.camera.cancel();
    this.cancelPeekAnim();
    board.classList.add('is-traveling');
    const nodesLayer = board.querySelector<HTMLElement>('.wmap-nodes');
    const marker = document.createElement('span');
    marker.className = 'wmap-travel-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.dataset.wx = String(pathNodes[0].x);
    marker.dataset.wy = String(pathNodes[0].y);
    nodesLayer?.appendChild(marker);
    this.panToKeepInView(board, pathNodes[0].x, pathNodes[0].y);
    this.syncViewport(board);

    const edgeEls = Array.from(board.querySelectorAll<SVGElement>('.wmap-edge'));
    const nodeBtns = new Map<string, HTMLButtonElement>();
    board.querySelectorAll<HTMLButtonElement>('[data-wmap-id]').forEach((btn) => {
      if (btn.dataset.wmapId) nodeBtns.set(btn.dataset.wmapId, btn);
    });

    const edgeKey = (a: string, b: string) => `${a}|${b}`;
    const routeEdgeMap = new Map<string, number>();
    for (let i = 0; i < pathIds.length - 1; i++) {
      routeEdgeMap.set(edgeKey(pathIds[i], pathIds[i + 1]), i);
      routeEdgeMap.set(edgeKey(pathIds[i + 1], pathIds[i]), i);
    }

    const applyStepClasses = (activeStep: number, arrived: boolean) => {
      const passedLimit = arrived ? activeStep : activeStep - 1;
      for (const el of edgeEls) {
        const idx = routeEdgeMap.get(edgeKey(el.dataset.wmapFrom ?? '', el.dataset.wmapTo ?? ''));
        if (idx === undefined) continue;
        el.classList.toggle('is-hot', idx <= activeStep);
        el.classList.toggle('is-route-ahead', idx > activeStep);
      }
      for (let i = 0; i < pathIds.length; i++) {
        const btn = nodeBtns.get(pathIds[i]);
        if (!btn) continue;
        const isDest = i === pathIds.length - 1;
        btn.classList.toggle('is-step-passed', i <= passedLimit && !isDest);
        btn.classList.toggle('is-step-current', arrived && i === activeStep);
        btn.classList.toggle('is-route-dest', isDest && !(arrived && i === activeStep));
      }
    };

    const glideMs = pathIds.length > 7 ? 160 : 220;
    const pauseMs = pathIds.length > 7 ? 75 : 105;

    const finish = () => {
      if (anim.cancelled) return;
      this.travelAnim = null;
      this.clearTravelVisuals();
      if (anim.action === 'pathfind' && !this.engine.store.getState().practice) {
        this.lastSig = '';
        this.lastCurrentId = anim.pathIds[anim.pathIds.length - 1];
        this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: anim.targetNodeId });
      } else {
        // 快进时字幕可能先于路线结束，补上期间变更的可用行动。
        const refocus = !isFreeWorldMap(this.engine.store.getState()) && !this.peekNodeId;
        if (refocus) {
          this.lastSig = '';
          this.lastStoryFocus = '';
        }
        this.render(this.root?.classList.contains('is-story-focus'));
      }
    };

    const runStep = (step: number) => {
      if (anim.cancelled || !board.isConnected) return;
      anim.stepIndex = step;
      const from = pathNodes[step];
      const to = pathNodes[step + 1];
      const edge = findEdgeBetween(this.lastEdges, from.id, to.id);
      applyStepClasses(step, false);

      const startAt = performance.now();
      const tick = (now: number) => {
        if (anim.cancelled || !board.isConnected) return;
        const rawT = Math.min(1, (now - startAt) / glideMs);
        const eased = easeInOutCubic(rawT);
        const pt = sampleEdgePoint(from, to, edge, eased);
        marker.dataset.wx = pt.x.toFixed(2);
        marker.dataset.wy = pt.y.toFixed(2);
        this.panToKeepInView(board, pt.x, pt.y);
        const leftPct = ((pt.x - this.viewBox.x) / this.viewBox.w) * 100;
        const topPct = ((pt.y - this.viewBox.y) / this.viewBox.h) * 100;
        marker.style.left = `${leftPct.toFixed(2)}%`;
        marker.style.top = `${topPct.toFixed(2)}%`;

        if (rawT < 1) {
          anim.rafId = requestAnimationFrame(tick);
          return;
        }
        anim.rafId = null;
        applyStepClasses(step + 1, true);
        const isLast = step + 1 >= pathIds.length - 1;
        anim.timerId = window.setTimeout(() => {
          anim.timerId = null;
          if (isLast) finish();
          else runStep(step + 1);
        }, isLast ? Math.min(80, pauseMs) : pauseMs);
      };
      anim.rafId = requestAnimationFrame(tick);
    };

    applyStepClasses(0, true);
    anim.timerId = window.setTimeout(() => {
      anim.timerId = null;
      runStep(0);
    }, 45);
  }

  render(pinForStory = false): boolean {
    const state = this.engine.store.getState();
    const node = this.engine.currentNode();
    const visible = canShowPersistentWorldMap(state, node);
    if (!this.root || !this.root.isConnected) {
      this.root = null;
      this.lastSig = '';
      this.lastFocusMapId = '';
      this.mount();
    }
    if (!this.root) return false;
    const hadVisibleMap = this.stage!.mapVisible && this.lastCurrentId !== null;
    this.root.classList.toggle('is-story-focus', pinForStory || node.mapChoicesOnly === true);
    if (!visible) {
      this.stage!.showScene(this.engine.reg, node);
      this.camera.cancel();
      this.cancelTravel();
      this.clearPeek(false);
      this.cancelPeekAnim();
      this.smokeLayer.pause();
      this.peekNodeId = null;
      this.lastSig = '';
      this.lastFocusMapId = '';
      this.lastCurrentId = null;
      this.lastLocId = null;
      this.dragging = false;
      this.root.querySelector('.wmap-board')?.classList.remove('is-dragging');
      return false;
    }
    this.stage!.showMap();

    const graph = buildWorldMapGraph(this.engine, state);
    const presentation = this.storyEffects.presentation(state.runId, node, graph.effect);
    graph.effect = presentation.effect;
    this.worldW = graph.width;
    this.worldH = graph.height;
    const mapChanged = this.lastFocusMapId !== graph.mapId;
    let cameraTarget: WorldMapViewBox | null = null;
    if (mapChanged) {
      this.camera.cancel();
      this.cancelTravel();
      this.cancelPeekAnim();
      this.peekNodeId = null;
      this.storyLandmark = null;
      this.lastFocusMapId = graph.mapId;
      cameraTarget = this.clampViewBox(graph.focusBox);
      this.lastCurrentId = null;
      this.lastLocId = null;
    }

    const currentNodeView = graph.nodes.find((n) => n.isCurrent) ?? null;
    const newCurrentId = currentNodeView?.id ?? null;
    if (mapChanged && currentNodeView && window.matchMedia?.('(max-width: 767px)').matches) {
      // 手机先看清当前位置附近，避免把桌面全景压缩成相互重叠的地名。
      // 有明确目的地的剧情仍由下方的剧情镜头覆盖，保留完整路线提示。
      const width = this.stage!.mapSurface.getBoundingClientRect().width;
      const w = Math.min(graph.focusBox.w, Math.max(920, width * 3));
      const h = w / BOARD_ASPECT;
      cameraTarget = this.clampViewBox({
        x: currentNodeView.x - w / 2,
        y: currentNodeView.y - h / 2,
        w, h,
      });
    }

    if (this.travelAnim) {
      const destId = this.travelAnim.pathIds[this.travelAnim.pathIds.length - 1];
      const externalLocJump =
        this.travelAnim.action === 'pathfind'
          ? state.locationId !== this.lastLocId
          : newCurrentId !== destId;
      const routeBlocked = this.travelAnim.action === 'pathfind' &&
        !graph.nodes.some((n) => n.id === destId && n.action === 'pathfind');
      if (state.combat || state.practice || routeBlocked || externalLocJump) {
        this.cancelTravel();
      } else {
        return true;
      }
    }

    this.root.classList.toggle('is-eruption', graph.effect === 'eruption');
    this.root.classList.toggle('is-ashfog', graph.effect === 'ashfog');

    const sig = JSON.stringify({
      mapId: graph.mapId,
      effect: graph.effect,
      animateIntro: presentation.animateIntro,
      restored: graph.campusRestored,
      lamp: state.dormLampFuelHours,
      loc: state.locationId,
      combat: Boolean(state.combat),
      nodes: graph.nodes.map((n) => [n.id, n.status, n.action, n.choice, n.objective, n.partners, n.safe, n.visited, n.revealed, n.exploration, n.lockReason, n.travelMinutes, n.pathIds]),
      edges: graph.edges.map((e) => [e.from, e.to, e.active, e.dashed, e.safe, e.bendY]),
    });
    if (this.lastSig === sig) return true;

    const prevCurrentId = this.lastCurrentId;
    this.lastSig = sig;
    this.lastLocId = state.locationId;
    this.lastCurrentId = newCurrentId;
    this.lastMapId = graph.mapId;
    this.mapEffect = graph.effect;
    const storyFocus = `${state.locationId}:${graph.nodes.filter((n) => n.action === 'travel' || n.action === 'choice').map((n) => n.id).join(',')}`;
    if (isFreeWorldMap(state) && state.player.flags.homecoming_departed && newCurrentId !== prevCurrentId && !this.peekNodeId && !this.dragging) {
      const focus = roadViewBox(graph);
      if (focus) cameraTarget = this.clampViewBox(focus);
    }
    if (!isFreeWorldMap(state) && !this.peekNodeId && !this.dragging && storyFocus !== this.lastStoryFocus) {
      const focus = storyMapViewBox(graph);
      if (focus) cameraTarget = this.clampViewBox(focus);
    }
    this.lastStoryFocus = storyFocus;
    this.lastNodes = graph.nodes;
    this.lastNodesById = new Map(graph.nodes.map((n) => [n.id, n]));
    this.lastEdges = graph.edges;

    const edgesSvg = graph.edges
      .map((e) => {
        const cls = ['wmap-edge', `tier-${e.tier}`, e.active ? 'is-active' : '', e.dashed ? 'is-dashed' : '', e.safe ? 'is-sheltered' : ''].filter(Boolean).join(' ');
        const attrs = `data-wmap-from="${escapeHtml(e.from)}" data-wmap-to="${escapeHtml(e.to)}"`;
        return `<path class="${cls}" ${attrs} d="${edgePath(e)}" />`;
      })
      .join('');

    const nodesHtml = graph.nodes
      .map((n) => {
        const towerDanger = (graph.effect === 'eruption' || graph.effect === 'ashfog') && n.id === 'magic_tower';
        const storyDestination = !isFreeWorldMap(state) && n.action === 'travel' && n.reachable && !n.isCurrent;
        const cls = [
          'wmap-node',
          `is-${n.status}`,
          n.action === 'pathfind' ? 'is-pathfind' : '',
          n.action === 'survey' ? 'is-survey' : '',
          n.safe ? 'is-sheltered' : '',
          n.choice ? 'is-choice' : '',
          n.objective ? 'has-objective' : '',
          n.partners.length ? 'has-partners' : '',
          storyDestination ? 'is-story-destination' : '',
          towerDanger ? 'is-tower-danger' : '',
        ].filter(Boolean).join(' ');
        const expHtml = n.exploration !== null && !n.isCurrent ? `<span class="wmap-exp">${n.exploration}%</span>` : '';
        const routeHint = n.action === 'pathfind' && n.travelMinutes > 0
          ? this.engine.reg.t('worldMap.route', { segments: n.pathIds.length - 1, minutes: n.travelMinutes })
          : '';
        const cost = n.choice && n.choice.minutes > 0
          ? this.engine.reg.t('worldMap.minutes', { minutes: n.choice.minutes })
          : '';
        const hint = n.action === 'survey' ? this.engine.reg.t('worldMap.survey')
          : n.choice ? [n.choice.label, cost].filter(Boolean).join(' · ') : n.objective;
        const hintHtml = hint ? `<span class="wmap-hint">${escapeHtml(hint)}</span>` : '';
        const safe = n.safe ? this.engine.reg.t('worldMap.sheltered') : '';
        const partnerHint = n.partners.length
          ? this.engine.reg.t('worldMap.partner_location', { names: n.partners.map(p => p.name).join('、') })
          : '';
        const partnerHtml = partnerHint
          ? `<span class="wmap-partner" title="${escapeHtml(partnerHint)}" aria-hidden="true">${iconMarkup({ name: 'heart', size: 14 })}</span>`
          : '';
        const title = [n.label, partnerHint, n.lockReason ?? routeHint, safe, hint, storyDestination ? this.engine.reg.t('worldMap.proceed') : ''].filter(Boolean).join(' · ');
        const disabled = !n.reachable;
        const target = n.action === 'survey' ? n.id : n.choice?.id ?? n.nodeId;
        return `<button type="button" class="${cls}" data-wx="${n.x}" data-wy="${n.y}" data-label-pos="${n.labelPos}" data-wmap-id="${escapeHtml(n.id)}" data-wmap-action="${n.action}" data-wmap-target="${escapeHtml(target)}" data-wmap-path="${escapeHtml(n.pathIds.join(','))}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"${disabled ? ' disabled' : ''}>
          ${storyDestination ? '<span class="wmap-destination-cue" aria-hidden="true"></span>' : ''}
          <span class="wmap-dot" aria-hidden="true"></span>
          <span class="wmap-label">${escapeHtml(n.label)}${partnerHtml}${expHtml}</span>${hintHtml}
        </button>`;
      })
      .join('');

    let board = this.root.querySelector<HTMLElement>('.wmap-board');
    if (!board) {
      this.stage!.mapSurface.innerHTML = `<div class="wmap-board" role="navigation" aria-label="${escapeHtml(this.engine.reg.t('worldMap.title'))}">
        <canvas class="wmap-smoke-canvas" aria-hidden="true"></canvas>
        <svg class="wmap-svg" viewBox="${this.viewBox.x} ${this.viewBox.y} ${this.viewBox.w} ${this.viewBox.h}" preserveAspectRatio="none" aria-hidden="true">
          <g class="wmap-masked-layer" mask="url(#wmap-edge-mask)">
            <g class="wmap-edges-layer"></g>
          </g>
        </svg>
        <div class="wmap-nodes"></div>
      </div>`;
      board = this.root.querySelector<HTMLElement>('.wmap-board')!;

      board.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        this.camera.cancel();
        this.cancelPeekAnim();
        this.dragging = true;
        this.dragMoved = false;
        this.dragStartX = ev.clientX;
        this.dragStartY = ev.clientY;
        this.dragOriginX = this.viewBox.x;
        this.dragOriginY = this.viewBox.y;
        board!.classList.add('is-dragging');
      });
      board.addEventListener('pointermove', (ev) => {
        if (!this.dragging) return;
        const rect = board!.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const dx = ev.clientX - this.dragStartX;
        const dy = ev.clientY - this.dragStartY;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.viewBox = this.clampViewBox({
          x: this.dragOriginX - (dx / rect.width) * this.viewBox.w,
          y: this.dragOriginY - (dy / rect.height) * this.viewBox.h,
          w: this.viewBox.w,
          h: this.viewBox.h,
        });
        this.syncViewport(board!);
      });
      const endDrag = () => {
        this.dragging = false;
        board!.classList.remove('is-dragging');
      };
      board.addEventListener('pointerup', endDrag);
      board.addEventListener('pointercancel', endDrag);
      board.addEventListener('pointerleave', endDrag);

      board.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        this.cancelPeekAnim();
        const rect = board!.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const factor = ev.deltaY > 0 ? 1.15 : 0.87;
        const maxW = Math.min(this.worldW, this.worldH * BOARD_ASPECT);
        const nextW = Math.max(620, Math.min(maxW, this.viewBox.w * factor));
        const nextH = nextW / BOARD_ASPECT;
        const rx = (ev.clientX - rect.left) / rect.width;
        const ry = (ev.clientY - rect.top) / rect.height;
        const cx = this.viewBox.x + this.viewBox.w * rx;
        const cy = this.viewBox.y + this.viewBox.h * ry;
        const targetView = this.clampViewBox({
          x: cx - nextW * rx,
          y: cy - nextH * ry,
          w: nextW,
          h: nextH,
        });
        this.camera.moveTo(targetView, 180);
      }, { passive: false });
    }

    const edgesLayer = board.querySelector<SVGGElement>('.wmap-edges-layer');
    if (edgesLayer) edgesLayer.innerHTML = roadTerrainSvg(graph, state.player.flags.homecoming_departed === true) + edgesSvg;
    const nodesLayer = board.querySelector<HTMLElement>('.wmap-nodes');
    if (nodesLayer) nodesLayer.innerHTML = nodesHtml;

    const smokeCanvas = board.querySelector<HTMLCanvasElement>('.wmap-smoke-canvas');
    const towerNode = graph.nodes.find((n) => n.id === 'magic_tower');
    const dormHubNode = graph.nodes.find((n) => n.id === 'dorm_hub');
    const dormHallNode = graph.nodes.find((n) => n.id === 'dorm_hall');
    const sanctuaries = [
      ...(dormHubNode ? [{ x: dormHubNode.x + 80, y: dormHubNode.y + 20, radius: 420 }] : []),
      ...(dormHallNode ? [{ x: dormHallNode.x + 20, y: dormHallNode.y + 10, radius: 370 }] : []),
      ...graph.nodes
        .filter((n) => n !== dormHubNode && n !== dormHallNode && (n.safe || n.objective || n.action === 'survey'))
        .map((n) => ({ x: n.x, y: n.y, radius: n.safe ? 230 : 165, steady: true })),
    ];
    const fuel = state.dormLampFuelHours;
    const lampStrength =
      graph.effect === 'eruption' || typeof fuel !== 'number'
        ? 1
        : Math.max(0.3, Math.min(1, fuel / 24));
    if (smokeCanvas && towerNode && (graph.effect === 'eruption' || graph.effect === 'ashfog')) {
      this.smokeLayer.attach(smokeCanvas, graph.effect, towerNode.x, towerNode.y, sanctuaries, lampStrength, presentation.animateIntro);
    } else {
      this.smokeLayer.stop();
    }
    if (currentNodeView && newCurrentId !== prevCurrentId && !this.peekNodeId && isFreeWorldMap(state)) {
      cameraTarget = this.viewBoxKeepingPoint(cameraTarget ?? this.viewBox, currentNodeView.x, currentNodeView.y);
    }
    this.syncViewport(board);
    this.syncFogAndPeekVisuals(board);

    const edges = Array.from(board.querySelectorAll<SVGElement>('.wmap-edge'));
    const nodeBtns = Array.from(board.querySelectorAll<HTMLButtonElement>('[data-wmap-id]'));
    const journeyPath = state.journey?.path.slice(state.journey.cursor) ?? [];
    const setRouteHighlight = (hoverPath: string[]) => {
      if (this.travelAnim) return;
      const pathIds = hoverPath.length ? hoverPath : journeyPath;
      const pathSet = new Set(pathIds);
      const edgePairs = new Set<string>();
      for (let i = 0; i < pathIds.length - 1; i++) {
        edgePairs.add(`${pathIds[i]}|${pathIds[i + 1]}`);
        edgePairs.add(`${pathIds[i + 1]}|${pathIds[i]}`);
      }
      for (const el of edges) {
        const key = `${el.dataset.wmapFrom}|${el.dataset.wmapTo}`;
        el.classList.toggle('is-hot', edgePairs.has(key));
      }
      for (const btn of nodeBtns) {
        const id = btn.dataset.wmapId ?? '';
        btn.classList.toggle('is-route', pathIds.length > 1 && pathSet.has(id));
      }
    };
    setRouteHighlight([]);

    nodeBtns.forEach((btn) => {
      const pathIds = (btn.dataset.wmapPath ?? '').split(',').filter(Boolean);
      btn.addEventListener('mouseenter', () => setRouteHighlight(pathIds));
      btn.addEventListener('mouseleave', () => setRouteHighlight([]));
      btn.addEventListener('focus', () => setRouteHighlight(pathIds));
      btn.addEventListener('blur', () => setRouteHighlight([]));
      btn.addEventListener('click', () => {
        if (this.dragMoved || this.travelAnim) return;
        if (this.peekNodeId) this.clearPeek(false);
        const action = btn.dataset.wmapAction;
        const target = btn.dataset.wmapTarget;
        if (!target) return;
        const live = this.engine.store.getState();
        if (live.practice) {
          if (action === 'survey' && buildWorldMapGraph(this.engine).nodes.some((n) => n.id === target && n.action === 'survey')) {
            this.engine.dispatch({ type: 'PRACTICE_INPUT', input: `site:${target}`, waitForText: true });
          }
          return;
        }
        if (action === 'choice') {
          this.onChoice(target);
        } else if (action === 'travel' && !isFreeWorldMap(live)) {
          this.engine.dispatch({ type: 'TRAVEL', nodeId: target });
        } else if (action === 'pathfind' && isFreeWorldMap(live)) {
          // 出门事件在起点发生；实际移动前由引擎再次校验路线与状态。
          const mode = this.engine.departureMode();
          if (mode === 'event') {
            this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: target });
          } else if (mode === 'travel') {
            this.engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: target, deferred: true });
          }
        }
      });
    });

    if (!mapChanged && !state.combat && !state.practice && prevCurrentId && newCurrentId && prevCurrentId !== newCurrentId) {
      // 只有序章和 304 借用整图演出；目录等外部移动仍按实际准入条件重放。
      const story = !isFreeWorldMap(state) || prevCurrentId === 'dorm_304' || newCurrentId === 'dorm_304';
      const passivePath = story
        ? findStoryMapPath(state, prevCurrentId, newCurrentId)?.map(n => n.id)
        : findWorldMapPath(state, prevCurrentId, newCurrentId, graph.mapId)?.map((n) => n.id);
      if (story && passivePath && passivePath.length >= 3 && this.motionEnabled()) {
        // 先从出发时的镜头走完整段路，抵达后再展开下一处目的地。
        this.startTravelAnimation(passivePath, currentNodeView!.nodeId, 'none');
        return true;
      }
    }

    if (cameraTarget) this.camera.moveTo(cameraTarget, hadVisibleMap ? 640 : 0);
    return true;
  }
}
