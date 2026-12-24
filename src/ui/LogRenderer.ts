import type { LogEntry } from '../core/types';

interface RenderItem {
  entry: LogEntry;
  el: HTMLElement;
  done: boolean;
}

const BASE_TICK: Record<'instant' | 'normal' | 'slow', number> = {
  instant: 0,
  normal: 20,
  slow: 42,
};

/** 标点呼吸停顿（ms）：句号/叹问 230ms，破折号/省略 210ms，换行 200ms，逗号分号冒号 90ms */
function pauseAfter(ch: string, prev: string): number {
  if ('。！？!?'.includes(ch)) return 230;
  if (ch === '—' && prev === '—') return 210;
  if (ch === '…' || ch === '.' ) return ch === '.' ? 150 : 210;
  if (ch === '\n') return 200;
  if ('，,；;：:'.includes(ch)) return 90;
  return 0;
}

/**
 * 纸墨日志渲染器（纯表现层）：
 * - 零外框、无 [SYS] 徽章噪音，用字号/字重/语义墨色区分层级
 * - 标点呼吸停顿打字机；Space / Enter / 点击立即补全全部未完成段落
 * - 全部播完后触发 onSettled，供上层依次错峰揭示选项
 */
export class LogRenderer {
  private renderedSeq = 0;
  private items: RenderItem[] = [];
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private pumping = false;
  private speed: 'instant' | 'normal' | 'slow' = 'normal';
  private motion = true;
  private notifiedBatch = true;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks?: {
      onSettled?: () => void;
      onEntryStart?: () => void;
      onScroll?: () => void;
    },
  ) {
    this.container.addEventListener('click', () => this.completeAll());
  }

  configure(opts: { speed: 'instant' | 'normal' | 'slow'; motion: boolean }): void {
    this.speed = opts.speed;
    this.motion = opts.motion;
  }

  reset(log: readonly LogEntry[], replay = false): void {
    this.clearTimer();
    this.container.innerHTML = '';
    this.items = [];
    this.pumping = false;
    this.notifiedBatch = false;
    if (!replay || log.length === 0) {
      for (const entry of log) this.mountInstant(entry);
      this.renderedSeq = log[log.length - 1]?.seq ?? 0;
      this.notifySettled();
    } else {
      this.renderedSeq = log[log.length - 1]?.seq ?? 0;
      this.items = log.map((entry) => ({ entry, el: this.createElement(entry), done: false }));
      this.pump();
    }
  }

  push(entry: LogEntry): void {
    if (entry.seq <= this.renderedSeq) return;
    this.renderedSeq = entry.seq;

    // 新事件到达时，先把未完成的旧段直接补全，避免多段交错残字
    for (const it of this.items) {
      if (!it.done) {
        this.mountIfNeeded(it);
        this.finishItem(it);
      }
    }
    this.clearTimer();
    this.pumping = false;

    const item: RenderItem = { entry, el: this.createElement(entry), done: false };
    this.items.push(item);

    if (this.speed === 'instant') {
      this.mountIfNeeded(item);
      bodyOf(item.el).textContent = entry.text;
      item.done = true;
      this.playSlideIn(item.el);
      this.scrollBottom();
      this.checkQueueDone();
      return;
    }

    this.notifiedBatch = false;
    this.pump();
  }

  private pump(): void {
    if (this.pumping) return;
    const next = this.items.find((it) => !it.done);
    if (!next) {
      this.checkQueueDone();
      return;
    }
    this.pumping = true;
    this.mountIfNeeded(next);
    bodyOf(next.el).textContent = '';
    this.playSlideIn(next.el);
    this.callbacks?.onEntryStart?.();

    if (this.speed === 'instant') {
      this.finishItem(next);
      this.pumping = false;
      this.pump();
      return;
    }

    let idx = 0;
    const text = next.entry.text;
    const step = () => {
      if (!this.items.includes(next) || next.done) {
        this.pumping = false;
        this.pump();
        return;
      }
      // 每次吐出 2 个字符（英文与符号自然融合），遇到标点立即生效停顿
      const startIdx = idx;
      idx = Math.min(text.length, idx + 2);
      const justTyped = text.slice(startIdx, idx);
      bodyOf(next.el).textContent = text.slice(0, idx);
      this.scrollBottom();

      if (idx >= text.length) {
        this.finishItem(next);
        this.pumping = false;
        this.pumpTimer = setTimeout(() => this.pump(), this.motion ? 120 : 0);
        return;
      }

      const lastCh = justTyped.slice(-1);
      const prevCh = justTyped.length >= 2 ? justTyped.slice(-2, -1) : text[Math.max(0, idx - 3)] ?? '';
      const extra = pauseAfter(lastCh, prevCh) + (lastCh === '—' ? pauseAfter(prevCh, '') : 0);
      const base = BASE_TICK[this.speed];
      this.pumpTimer = setTimeout(step, base + extra);
    };

    this.pumpTimer = setTimeout(step, 40);
  }

  completeAll(): void {
    this.clearTimer();
    this.pumping = false;
    for (const item of this.items) {
      if (!item.done) {
        this.mountIfNeeded(item);
        this.finishItem(item);
      }
    }
    this.notifySettled();
  }

  isTyping(): boolean {
    return this.items.some((it) => !it.done);
  }

  private checkQueueDone(): void {
    if (!this.items.some((it) => !it.done)) this.notifySettled();
  }

  private notifySettled(): void {
    if (this.notifiedBatch) return;
    this.notifiedBatch = true;
    this.callbacks?.onSettled?.();
  }

  private finishItem(item: RenderItem): void {
    bodyOf(item.el).textContent = item.entry.text;
    item.done = true;
    item.el.classList.remove('is-entering');
    this.scrollBottom();
  }

  private mountIfNeeded(item: RenderItem): void {
    if (!item.el.parentNode) this.container.appendChild(item.el);
  }

  private playSlideIn(el: HTMLElement): void {
    if (!this.motion) {
      el.classList.remove('is-entering');
      return;
    }
    el.classList.remove('is-entering');
    void el.offsetWidth;
    el.classList.add('is-entering');
  }

  private mountInstant(entry: LogEntry): void {
    const el = this.createElement(entry);
    bodyOf(el).textContent = entry.text;
    this.container.appendChild(el);
    this.items.push({ entry, el, done: true });
  }

  private createElement(entry: LogEntry): HTMLElement {
    const el = document.createElement('div');
    el.className = `log-entry style-${entry.style}`;
    el.dataset.logKey = entry.key;
    el.dataset.logSeq = String(entry.seq);
    const span = document.createElement('span');
    span.className = 'log-body';
    el.appendChild(span);
    return el;
  }

  private clearTimer(): void {
    if (this.pumpTimer) {
      clearTimeout(this.pumpTimer);
      this.pumpTimer = null;
    }
  }

  private scrollBottom(): void {
    this.container.scrollTop = this.container.scrollHeight;
    this.callbacks?.onScroll?.();
  }
}

function bodyOf(el: HTMLElement): HTMLElement {
  return (el.querySelector('.log-body') as HTMLElement) ?? el;
}
