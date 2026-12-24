import type { GameState } from './types';

type Listener = (state: GameState) => void;

/**
 * 单一数据源 Store。
 * - 所有写操作必须经由 mutate()（内部由 GameEngine / EffectDispatcher 调用）
 * - 支持 batch() 合并多次变更，只通知一次订阅者
 * - 读档时整体替换状态（replace）
 */
export class StateStore {
  private state: GameState;
  private listeners = new Set<Listener>();
  private batchDepth = 0;
  private dirty = false;

  constructor(initial: GameState) {
    this.state = initial;
  }

  getState(): Readonly<GameState> {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  mutate(recipe: (draft: GameState) => void): void {
    recipe(this.state);
    this.state = { ...this.state };
    this.markDirty();
  }

  replace(next: GameState): void {
    this.state = next;
    this.markDirty();
  }

  batch(recipe: () => void): void {
    this.batchDepth++;
    try {
      recipe();
    } finally {
      this.batchDepth--;
      if (this.batchDepth === 0 && this.dirty) {
        this.flush();
      }
    }
  }

  private markDirty(): void {
    this.dirty = true;
    if (this.batchDepth === 0) this.flush();
  }

  private flush(): void {
    this.dirty = false;
    for (const fn of [...this.listeners]) fn(this.state);
  }
}
