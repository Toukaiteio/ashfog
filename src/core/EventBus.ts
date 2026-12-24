import type { EventPayloadMap, EventType } from './types';

type Handler<K extends EventType> = (payload: EventPayloadMap[K]) => void;

interface Subscription {
  id: number;
  priority: number;
  once: boolean;
  handler: (payload: unknown) => void;
}

export type InterceptorContext = {
  [K in EventType]: {
    type: K;
    payload: EventPayloadMap[K];
    cancelled: boolean;
    cancel(): void;
  };
}[EventType];

export type Interceptor = (ctx: InterceptorContext) => void;

/**
 * 类型安全事件总线：
 * - on / once / off / emit
 * - 优先级排序（priority 越大越先执行，默认 0）
 * - 拦截器（可修改 payload 或 cancel() 中断本次分发）
 */
export class EventBus {
  private listeners = new Map<EventType, Set<Subscription>>();
  private interceptors: Array<{ priority: number; fn: Interceptor }> = [];
  private nextId = 1;

  on<K extends EventType>(
    type: K,
    handler: (payload: EventPayloadMap[K]) => void,
    options?: { priority?: number },
  ): () => void {
    return this.add(type, handler as Handler<K>, false, options?.priority ?? 0);
  }

  once<K extends EventType>(
    type: K,
    handler: (payload: EventPayloadMap[K]) => void,
    options?: { priority?: number },
  ): () => void {
    return this.add(type, handler as Handler<K>, true, options?.priority ?? 0);
  }

  off<K extends EventType>(type: K, handler: (payload: EventPayloadMap[K]) => void): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const sub of set) {
      if (sub.handler === (handler as unknown as (p: unknown) => void)) {
        set.delete(sub);
      }
    }
  }

  private add<K extends EventType>(type: K, handler: Handler<K>, once: boolean, priority: number): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    const sub: Subscription = {
      id: this.nextId++,
      priority,
      once,
      handler: handler as (payload: unknown) => void,
    };
    set.add(sub);
    return () => {
      set.delete(sub);
    };
  }

  use(interceptor: Interceptor, priority = 0): () => void {
    const entry = { priority, fn: interceptor };
    this.interceptors.push(entry);
    this.interceptors.sort((a, b) => b.priority - a.priority);
    return () => {
      const idx = this.interceptors.indexOf(entry);
      if (idx >= 0) this.interceptors.splice(idx, 1);
    };
  }

  emit<K extends EventType>(type: K, payload: EventPayloadMap[K]): boolean {
    if (this.interceptors.length > 0) {
      const ctx = {
        type,
        payload,
        cancelled: false,
        cancel() {
          this.cancelled = true;
        },
      };
      for (const it of this.interceptors) {
        it.fn(ctx as unknown as InterceptorContext);
        if (ctx.cancelled) return false;
      }
      payload = ctx.payload;
    }

    const set = this.listeners.get(type);
    if (!set || set.size === 0) return true;

    const sorted = [...set].sort((a, b) => b.priority - a.priority || a.id - b.id);
    for (const sub of sorted) {
      if (!set.has(sub)) continue; // 本轮已被前序取消订阅
      if (sub.once) set.delete(sub);
      sub.handler(payload);
    }
    return true;
  }

  clear(): void {
    this.listeners.clear();
    this.interceptors = [];
  }
}
