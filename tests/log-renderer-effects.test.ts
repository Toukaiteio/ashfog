import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogEntry } from '../src/core/types';
import { LogRenderer, type TextPresentationMode } from '../src/ui/LogRenderer';
import { StoryMapEffects, storySceneLog } from '../src/ui/StoryMapEffects';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { createContentRegistry } from '../src/content';

class TextNode {
  readonly nodeType = 3;
  constructor(public textContent: string) {}
}

class ElementNode extends EventTarget {
  readonly nodeType = 1;
  childNodes: Array<ElementNode | TextNode> = [];
  parentNode: ElementNode | null = null;
  parentElement: ElementNode | null = null;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  className = '';
  classList = { add() {}, remove() {}, toggle() {} };
  isConnected = true;
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 100;
  set innerHTML(_html: string) { this.childNodes = []; }
  set textContent(text: string) { this.childNodes = text ? [new TextNode(text)] : []; }
  appendChild(child: ElementNode | TextNode): void {
    this.childNodes.push(child);
    if (child instanceof ElementNode) child.parentElement = child.parentNode = this;
  }
  querySelector(): ElementNode | undefined { return this.childNodes.find((n) => n instanceof ElementNode) as ElementNode | undefined; }
  getBoundingClientRect(): { height: number; top: number; bottom: number } { return { height: 24, top: 0, bottom: 24 }; }
  remove(): void { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); }
}

let frames: Map<number, FrameRequestCallback>;
let frameId: number;
const log: LogEntry = { id: '1', seq: 1, key: 'fog', text: '塔裂开了，雾气喷出。', at: 0, style: 'narrative' };

beforeEach(() => {
  frames = new Map();
  frameId = 0;
  vi.stubGlobal('Node', { TEXT_NODE: 3 });
  vi.stubGlobal('HTMLElement', ElementNode);
  vi.stubGlobal('document', { createElement: () => new ElementNode(), createTextNode: (text: string) => new TextNode(text) });
  vi.stubGlobal('getComputedStyle', () => ({ overflowY: 'visible' }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => { vi.unstubAllGlobals(); });

function render() {
  const shown: Array<{ count: number; mode: TextPresentationMode }> = [];
  const renderer = new LogRenderer(new ElementNode() as unknown as HTMLElement, {
    onEntryProgress: (_entry, count, mode) => shown.push({ count, mode }),
  });
  return { renderer, shown };
}

function step(now: number): void {
  const callbacks = [...frames.values()];
  frames.clear();
  for (const callback of callbacks) callback(now);
}

describe('正文实际显示回调', () => {
  it('预挂载和段落起始不触发，只有实际打出的字符才推进演出', () => {
    const { renderer, shown } = render();
    renderer.push(log);
    expect(shown).toEqual([]);
    step(100);
    expect(shown).toEqual([]);
    step(117);
    expect(shown).toEqual([{ count: 1, mode: 'typing' }]);
    renderer.dispose();
  });

  it('手动补全、瞬间显示都通知完整正文，而且不重复通知已经完成的段落', () => {
    for (const instant of [false, true]) {
      const { renderer, shown } = render();
      if (instant) renderer.configure({ speed: 'instant', motion: true });
      renderer.push(log);
      renderer.completeAll();
      renderer.completeAll();
      expect(shown).toEqual([{ count: log.text.length, mode: 'complete' }]);
      renderer.dispose();
    }
  });

  it('读档直显或重新打字都标记为历史恢复，不重放事件扩散', () => {
    const { renderer, shown } = render();
    renderer.reset([log], false);
    expect(shown).toEqual([{ count: log.text.length, mode: 'restore' }]);
    shown.length = 0;
    renderer.reset([log], true);
    expect(shown).toEqual([]);
    step(100);
    step(117);
    expect(shown).toEqual([{ count: 1, mode: 'restore' }]);
    renderer.completeAll();
    expect(shown.at(-1)).toEqual({ count: log.text.length, mode: 'restore' });
    renderer.dispose();
  });

  it('保存半段文字后从同一个字继续，未来文字仍按首次显示通知', () => {
    const { renderer, shown } = render();
    renderer.push(log);
    step(100);
    step(151);
    const progress = renderer.readingProgress()!;
    expect(progress.visibleChars).toBeGreaterThan(0);
    expect(progress.visibleChars).toBeLessThan(log.text.indexOf('雾气'));
    renderer.restoreReading([log], { ...progress, nodeId: 'scene', mapEffectTriggered: false });
    expect(renderer.readingProgress()).toEqual(progress);
    shown.length = 0;
    step(200);
    step(217);
    expect(shown).toEqual([{ count: progress.visibleChars + 1, mode: 'typing' }]);
    renderer.dispose();
  });

  it('已读内容不重打，未读内容补全时仍可以触发；旧档从完整场景第一段开始', () => {
    const first = { ...log, id: 'before', seq: 1, key: 'before', text: '典礼开始。' };
    const second = { ...log, id: 'fog', seq: 2 };
    const { renderer, shown } = render();
    renderer.restoreReading([first, second], { nodeId: 'scene', entryId: first.id, visibleChars: first.text.length, mapEffectTriggered: false });
    expect(shown).toEqual([{ count: first.text.length, mode: 'restore' }]);
    renderer.completeAll();
    expect(shown.at(-1)).toEqual({ count: second.text.length, mode: 'complete' });
    shown.length = 0;
    renderer.restoreReading([first, second]);
    expect(renderer.readingProgress()).toEqual({ entryId: first.id, visibleChars: 0 });
    expect(shown).toEqual([]);
    renderer.dispose();
  });
});

describe('灾变场景的真实存档往返', () => {
  it('扩散前手动存档、自动存档以及扩散后存档均恢复相同阅读位置和播放时机', () => {
    const reg = createContentRegistry('zh-CN');
    const saves = new SaveManager(new MemoryStorageAdapter(), reg);
    const engine = new GameEngine(reg, saves);
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 33 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_day2_disaster' }]);
    const node = engine.currentNode();
    const scene = engine.store.getState().log.filter((entry) => node.textKeys.includes(entry.key));
    let effects = new StoryMapEffects();
    let renderer = new LogRenderer(new ElementNode() as unknown as HTMLElement, {
      onEntryProgress: (entry, count, mode) => effects.reveal(engine.store.getState().runId, node, entry, count, mode),
    });
    for (const entry of scene) renderer.push(entry);
    const triggers: boolean[] = [];
    saves.setStoryReadingProvider((state) => {
      if (state !== engine.store.getState()) return undefined;
      return { ...renderer.readingProgress()!, nodeId: node.id, mapEffectTriggered: effects.presentation(state.runId, node, 'eruption').effect === 'eruption' };
    });
    const reload = (slot: string) => {
      const saved = saves.load(slot);
      renderer.dispose();
      engine.dispatch({ type: 'LOAD_SLOT', slotId: slot });
      effects = new StoryMapEffects();
      effects.restore(saved.runId, node, saved.storyReading!);
      renderer = new LogRenderer(new ElementNode() as unknown as HTMLElement, {
        onEntryProgress: (entry, count, mode) => {
          if (effects.reveal(saved.runId, node, entry, count, mode)) triggers.push(effects.presentation(saved.runId, node, 'eruption').animateIntro);
        },
      });
      renderer.restoreReading(scene, saved.storyReading);
      return saved;
    };

    step(100);
    step(151);
    const before = renderer.readingProgress();
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    saves.save('auto', engine.store.getState());
    expect(engine.store.getState().storyReading).toBeUndefined();
    for (const slot of ['manual_1', 'auto']) {
      const saved = reload(slot);
      expect(saved.storyReading).toMatchObject({ ...before, mapEffectTriggered: false });
      expect(renderer.readingProgress()).toEqual(before);
      expect(effects.presentation(saved.runId, node, 'eruption').effect).toBe('none');
    }

    // 未来的触发段虽然早已在引擎日志里，读档后仍须实际显示才播放。
    expect(triggers).toEqual([]);
    renderer.completeAll();
    expect(triggers).toEqual([true]);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_2' });
    const after = renderer.readingProgress();
    const savedAfter = reload('manual_2');
    expect(renderer.readingProgress()).toEqual(after);
    expect(savedAfter.storyReading?.mapEffectTriggered).toBe(true);
    expect(effects.presentation(savedAfter.runId, node, 'eruption')).toEqual({ effect: 'eruption', animateIntro: false });
    expect(renderer.isTyping()).toBe(false);
    expect(triggers).toEqual([true]);

    // 导入的是独立快照，不应被当前画面的进度覆盖。
    const old = saves.load('manual_1');
    saves.importToSlot(saves.exportSlot('manual_1'), 'manual_3');
    expect(saves.load('manual_3').storyReading).toEqual(old.storyReading);
    renderer.dispose();
  });
});

describe('选项对白的地图镜头与存档', () => {
  it('诺亚说出家乡前保存可续播，手动和自动档均不提前或重复定位', () => {
    const reg = createContentRegistry('zh-CN');
    const saves = new SaveManager(new MemoryStorageAdapter(), reg);
    const engine = new GameEngine(reg, saves);
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 52 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_dorm_chat' }]);
    const node = engine.currentNode();
    let effects = new StoryMapEffects();
    const focused: string[] = [];
    const createRenderer = () => new LogRenderer(new ElementNode() as unknown as HTMLElement, {
      onEntryProgress: (entry, count, mode) => {
        const cue = effects.revealFocus(engine.store.getState().runId, node, entry, count, mode);
        if (cue) {
          engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: count });
          focused.push(cue.nodeId);
        }
      },
    });
    let renderer = createRenderer();
    engine.bus.on('TEXT_RENDER_REQUEST', ({ entry }) => renderer.push(entry));
    engine.bus.on('MAP_PEEK_REQUESTED', ({ nodeId }) => focused.push(nodeId));
    saves.setStoryReadingProvider(state => state === engine.store.getState() ? {
      ...renderer.readingProgress()!, startEntryId: renderer.readingStartId(), nodeId: node.id, mapEffectTriggered: false,
    } : undefined);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town', waitForText: true })).toBe(true);
    expect(focused).toEqual([]);
    const state = engine.store.getState();
    const location = state.locationId;
    const visited = [...state.visitedNodes];
    const target = state.log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_2')!;
    let now = 100;
    for (let i = 0; i < 500; i++) {
      step(now += 17);
      const p = renderer.readingProgress()!;
      if (p.entryId === target.id && p.visibleChars >= 2) break;
    }
    const before = renderer.readingProgress()!;
    expect(before.entryId).toBe(target.id);
    expect(before.visibleChars).toBeLessThan(target.text.indexOf('青河镇'));
    expect(focused).toEqual([]);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    saves.save('auto', engine.store.getState());
    const reload = (slot: string) => {
      renderer.dispose();
      engine.dispatch({ type: 'LOAD_SLOT', slotId: slot });
      const saved = saves.load(slot);
      effects = new StoryMapEffects();
      effects.restore(saved.runId, node, saved.storyReading!);
      renderer = createRenderer();
      renderer.restoreReading(storySceneLog(node, saved.log, saved.storyReading?.startEntryId), saved.storyReading);
      return saved;
    };
    for (const slot of ['manual_1', 'auto']) {
      const saved = reload(slot);
      expect(saved.storyReading?.startEntryId).toBe(state.log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_1')?.id);
      expect(renderer.readingProgress()).toEqual(before);
      expect(focused).toEqual([]);
    }
    renderer.completeAll();
    expect(focused).toEqual(['qinghe_town']);
    expect(engine.store.getState().revealedMapNodes).toEqual(['qinghe_town']);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_2' });
    const after = renderer.readingProgress();
    reload('manual_2');
    expect(renderer.readingProgress()).toEqual(after);
    renderer.completeAll();
    expect(focused).toEqual(['qinghe_town']);
    expect(engine.store.getState().revealedMapNodes).toEqual(['qinghe_town']);
    expect(engine.store.getState().locationId).toBe(location);
    expect(engine.store.getState().visitedNodes).toEqual(visited);
    renderer.dispose();
    engine.stop();
  });
});
