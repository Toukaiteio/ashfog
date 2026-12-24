import type { Effect, GameState, LogEntry, LogStyle, StatDef } from './types';
import type { ContentRegistry } from './Registry';
import type { EventBus } from './EventBus';
import type { StateStore } from './StateStore';
import { RNG } from './RNG';

export const MAX_LOG_ENTRIES = 300;

export type EffectHandler = (effect: Effect, runtime: EffectRuntime) => void;

export interface EffectRuntime {
  store: StateStore;
  bus: EventBus;
  reg: ContentRegistry;
  rng: RNG;
  appendLog(key: string, style: LogStyle, params?: Record<string, string | number>): LogEntry;
}

/**
 * 效果执行器：纯数据驱动。
 * 每个 effect.type 对应一个处理器，支持外部通过 registerHandler 扩展新的效果类型，
 * 无需修改 switch 分支或 UI。
 */
export class EffectDispatcher {
  private handlers = new Map<string, EffectHandler>();

  constructor(private readonly runtime: Omit<EffectRuntime, 'appendLog'> & { appendLog: EffectRuntime['appendLog'] }) {
    this.registerBuiltins();
  }

  registerHandler(type: string, handler: EffectHandler): void {
    this.handlers.set(type, handler);
  }

  dispatch(effects: readonly Effect[]): void {
    for (const effect of effects) {
      const handler = this.handlers.get(effect.type);
      if (!handler) throw new Error(`[EffectDispatcher] 未注册的效果类型: ${(effect as Effect).type}`);
      handler(effect, this.runtime as EffectRuntime);
    }
  }

  dispatchOne(effect: Effect): void {
    this.dispatch([effect]);
  }

  private registerBuiltins(): void {
    this.registerHandler('modifyStat', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyStat' }>;
      const def: StatDef | undefined = rt.reg.stats.tryGet(e.target);
      const min = def?.min ?? -Infinity;
      const max = def?.max ?? Infinity;
      let variance = 0;
      if (e.variance && e.variance > 0) variance = rt.rng.int(-e.variance, e.variance);

      rt.store.mutate((s) => {
        if (e.set !== undefined) {
          s.stats[e.target] = e.set;
        } else {
          s.stats[e.target] = (s.stats[e.target] ?? 0) + (e.delta ?? 0);
        }
        s.stats[e.target] = Math.max(min, Math.min(max, Math.round(s.stats[e.target] + variance)));
      });

      const after = rt.store.getState().stats[e.target];
      const before = e.set !== undefined ? e.set : after - (e.delta ?? 0) - variance;
      const actualDelta = after - before;
      if (actualDelta !== 0) {
        rt.bus.emit('STAT_CHANGED', { stat: e.target, before, after, delta: actualDelta });
        if (e.target === 'corruption') {
          rt.bus.emit('CORRUPTION_CHANGED', { before, after, delta: actualDelta });
        }
      }
      if (e.reasonKey) {
        rt.appendLog(e.reasonKey, after - before >= 0 ? 'system' : 'warn');
      }
    });

    this.registerHandler('addItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'addItem' }>;
      const count = e.count ?? 1;
      const maxStack = rt.reg.items.tryGet(e.itemId)?.maxStack ?? 999;
      let added = 0;
      rt.store.mutate((s) => {
        const cur = s.inventory[e.itemId] ?? 0;
        const next = Math.min(maxStack, cur + count);
        added = next - cur;
        s.inventory[e.itemId] = next;
      });
      if (added > 0) rt.bus.emit('ITEM_ADDED', { itemId: e.itemId, count: added });
    });

    this.registerHandler('removeItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeItem' }>;
      const count = e.count ?? 1;
      let removed = 0;
      rt.store.mutate((s) => {
        const cur = s.inventory[e.itemId] ?? 0;
        removed = Math.min(cur, count);
        const left = cur - removed;
        if (left <= 0) delete s.inventory[e.itemId];
        else s.inventory[e.itemId] = left;
      });
      if (removed > 0) rt.bus.emit('ITEM_REMOVED', { itemId: e.itemId, count: removed });
    });

    this.registerHandler('addTag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'addTag' }>;
      let added = false;
      rt.store.mutate((s) => {
        if (!s.tags.includes(e.tagId)) {
          s.tags.push(e.tagId);
          added = true;
        }
      });
      if (added) rt.bus.emit('TAG_ADDED', { tagId: e.tagId });
    });

    this.registerHandler('removeTag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeTag' }>;
      let removed = false;
      rt.store.mutate((s) => {
        const idx = s.tags.indexOf(e.tagId);
        if (idx >= 0) {
          s.tags.splice(idx, 1);
          removed = true;
        }
      });
      if (removed) rt.bus.emit('TAG_REMOVED', { tagId: e.tagId });
    });

    this.registerHandler('advanceTime', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'advanceTime' }>;
      rt.store.mutate((s) => {
        s.time += e.minutes;
      });
      rt.bus.emit('TIME_ADVANCED', { delta: e.minutes, total: rt.store.getState().time });
    });

    this.registerHandler('setFlag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setFlag' }>;
      rt.store.mutate((s) => {
        s.flags[e.key] = e.value;
      });
    });

    this.registerHandler('gotoNode', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'gotoNode' }>;
      const node = rt.reg.nodes.get(e.nodeId);
      const prev = rt.store.getState().locationId;
      rt.store.mutate((s) => {
        s.locationId = e.nodeId;
        s.phase = node.phase;
      });
      rt.bus.emit('NODE_ENTERED', { nodeId: e.nodeId, previousId: prev });
    });

    this.registerHandler('emitLog', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'emitLog' }>;
      rt.appendLog(e.key, e.style ?? 'narrative', e.params);
    });

    this.registerHandler('feedback', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'feedback' }>;
      if (e.kind === 'shake') rt.bus.emit('FEEDBACK_SHAKE', {});
      else if (e.kind === 'flash') rt.bus.emit('FEEDBACK_FLASH', { tone: e.tone ?? 'danger' });
      else if (e.kind === 'pop') rt.bus.emit('FEEDBACK_POP', {});
    });
  }
}

export type { GameState };
