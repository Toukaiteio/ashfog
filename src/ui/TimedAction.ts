type PendingAction = {
  isCurrent: () => boolean;
  commit: () => void;
  cleanup: () => void;
};

/** 只管理表现层等待；作废、重复点击和过期回调都不能多结算一次。 */
export class TimedAction {
  private pending: PendingAction | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  get busy(): boolean { return this.pending !== null; }

  start(duration: number, action: PendingAction): void {
    this.cancel();
    this.pending = action;
    this.timer = setTimeout(() => {
      if (this.pending === action) this.complete();
    }, duration);
  }

  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const action = this.pending;
    this.pending = null;
    action?.cleanup();
  }

  complete(): void {
    const action = this.pending;
    if (!action) return;
    const current = action.isCurrent();
    this.cancel();
    if (current) action.commit();
  }
}
