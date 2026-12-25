import type { EffectDispatcher } from './EffectDispatcher';
import type { EventBus } from './EventBus';
import type { ContentRegistry } from './Registry';
import type { StateStore } from './StateStore';
import type { EventPayloadMap, EventType, TriggerDef } from './types';
import { evaluateCondition } from './ConditionEvaluator';
import { isNpcPermanentlyRemoved } from './npc/state';

const MAX_CHAIN_DEPTH = 8;

/**
 * 触发器系统：监听 EventBus 上的标准化事件，按数据定义的 condition 与 effects 响应。
 * 业务数值/副作用不写进 Store 或 UI，全部声明在 content/triggers/*.ts。
 */
export class TriggerSystem {
  private unsubs: Array<() => void> = [];
  private depth = 0;
  private enabled = false;

  constructor(
    private readonly bus: EventBus,
    private readonly store: StateStore,
    private readonly reg: ContentRegistry,
    private readonly effects: EffectDispatcher,
  ) {}

  start(): void {
    if (this.enabled) return;
    this.enabled = true;

    const byEvent = new Map<EventType, TriggerDef[]>();
    for (const trigger of this.reg.triggers.all()) {
      const list = byEvent.get(trigger.on) ?? [];
      list.push(trigger);
      byEvent.set(trigger.on, list);
    }

    for (const [eventType, defs] of byEvent) {
      defs.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
      for (const def of defs) {
        const handler = (payload: EventPayloadMap[EventType]) => this.fire(def, eventType, payload);
        this.unsubs.push(this.bus.on(eventType, handler, { priority: def.priority ?? -50 }));
      }
    }
  }

  stop(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.enabled = false;
  }

  private fire(def: TriggerDef, eventType: EventType, payload: EventPayloadMap[EventType]): void {
    const state = this.store.getState();
    if (def.once && state.triggeredOnce.includes(def.id)) return;
    if (this.depth >= MAX_CHAIN_DEPTH) return;
    // 全局永久离场规则：绑定 NPC 的触发器或携带该 NPC 增益/掉落的效果在该 NPC 永久离场后永久跳过
    if (def.npcId && isNpcPermanentlyRemoved(state, def.npcId)) return;
    if (def.effects.some((e) => ('npcId' in e && typeof e.npcId === 'string' && isNpcPermanentlyRemoved(state, e.npcId)))) return;

    const ctx = { state: state as never, reg: this.reg, event: { type: eventType, payload } };
    if (def.condition && !evaluateCondition(def.condition, ctx)) return;

    this.depth++;
    try {
      if (def.once) {
        this.store.mutate((s) => {
          if (!s.triggeredOnce.includes(def.id)) s.triggeredOnce.push(def.id);
        });
      }
      this.bus.emit('TRIGGER_FIRED', { triggerId: def.id, event: eventType });
      this.effects.dispatch(def.effects);
    } finally {
      this.depth--;
    }
  }
}
