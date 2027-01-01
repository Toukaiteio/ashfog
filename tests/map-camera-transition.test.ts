import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapCameraTransition } from '../src/ui/MapCameraTransition';
import type { WorldMapViewBox } from '../src/core/systems/worldMap';

let now: number;
let nextFrame: number;
let frames: Map<number, FrameRequestCallback>;

beforeEach(() => {
  now = 1000;
  nextFrame = 0;
  frames = new Map();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function step(ms: number): void {
  now += ms;
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach(callback => callback(now));
}

function setup() {
  let view: WorldMapViewBox = { x: 2800, y: 600, w: 2000, h: 2000 / 2.05 };
  let motion = true;
  const camera = new MapCameraTransition(() => view, next => { view = next; }, () => motion);
  return { camera, view: () => ({ ...view }), motion: (value: boolean) => { motion = value; } };
}

describe('地图镜头连续过渡', () => {
  it('自动取景同时平滑移动和缩放，不在入场帧跳到放大的视角', () => {
    const s = setup();
    const start = s.view();
    const target = { x: 3700, y: 760, w: 1260, h: 1260 / 2.05 };
    s.camera.moveTo(target);
    expect(s.view()).toEqual(start);
    step(16);
    expect(s.view().w).toBeLessThan(start.w);
    expect(s.view().w).toBeGreaterThan(start.w - 5);
    step(304);
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      expect(s.view()[key]).toBeCloseTo((start[key] + target[key]) / 2);
    }
    expect(s.view().w / s.view().h).toBeCloseTo(2.05);
    step(320);
    expect(s.view()).toEqual(target);
    expect(frames.size).toBe(0);
  });

  it('连续切剧情时从正在显示的位置接续，旧动画不能把镜头拉回去', () => {
    const s = setup();
    s.camera.moveTo({ x: 3700, y: 760, w: 1260, h: 1260 / 2.05 });
    step(220);
    const interrupted = s.view();
    const target = { x: 3200, y: 500, w: 1700, h: 1700 / 2.05 };
    s.camera.moveTo(target);
    expect(s.view()).toEqual(interrupted);
    expect(frames.size).toBe(1);
    step(320);
    expect(s.view().x).toBeCloseTo((interrupted.x + target.x) / 2);
    step(320);
    expect(s.view()).toEqual(target);
    step(1000);
    expect(s.view()).toEqual(target);
  });

  it('拖动、切出或读档取消动画后不再被未结束的镜头覆盖', () => {
    const s = setup();
    s.camera.moveTo({ x: 3700, y: 760, w: 1260, h: 1260 / 2.05 });
    step(180);
    const interrupted = s.view();
    s.camera.cancel();
    step(1000);
    expect(s.view()).toEqual(interrupted);
    expect(frames.size).toBe(0);
    const restored = { x: 3000, y: 640, w: 1800, h: 1800 / 2.05 };
    s.camera.moveTo(restored, 0);
    expect(s.view()).toEqual(restored);
    expect(frames.size).toBe(0);
  });

  it('关闭动效时直接显示正确落点，动画中途关闭也不会留在半途', () => {
    const s = setup();
    const target = { x: 3700, y: 760, w: 1260, h: 1260 / 2.05 };
    s.motion(false);
    s.camera.moveTo(target);
    expect(s.view()).toEqual(target);
    expect(frames.size).toBe(0);
    s.motion(true);
    const next = { x: 3200, y: 500, w: 1700, h: 1700 / 2.05 };
    s.camera.moveTo(next);
    step(100);
    s.motion(false);
    step(16);
    expect(s.view()).toEqual(next);
    expect(frames.size).toBe(0);
  });
});
