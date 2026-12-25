import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import type { GlossaryType } from '../core/glossary';
import { escapeHtml } from './Modals';

interface QueueItem {
  kind: 'codex' | 'achievement';
  entryId: string;
  isNew: boolean;
  key: string;
}

const TYPE_COLOR: Record<GlossaryType, string> = {
  loc: 'var(--rt-color-loc)',
  npc: 'var(--rt-color-npc)',
  term: 'var(--rt-color-term)',
  item: 'var(--rt-color-item)',
};

const ACHIEVEMENT_ACCENT = '#C85A53';

const STAY_MS = 3200;
const OUT_MS = 240;

/**
 * 极简提示条队列（图鉴更新 + 成就解锁共用，顺序显示，绝不重叠堆砌）：
 * - PC：Header 下方 16px、右对齐；移动端：顶部属性栏/菜单栏下方 8px、居中
 * - 停留 3.2s 后平滑收起再播下一条；点击词条提示条直接打开图鉴并定位
 * - 纯色 #191D21、1px 描边、左侧 2px 语义色竖条，无红点/圆点
 * - 成就提示条单行纯文本展示（隐藏成就未解锁前不展示描述，点击不跳转）
 */
export class CodexToastQueue {
  private root: HTMLElement | null = null;
  private queue: QueueItem[] = [];
  private showing = false;
  private currentItem: QueueItem | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private outTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubBus: Array<() => void> = [];
  private destroyed = false;

  constructor(
    private readonly engine: GameEngine,
    private readonly reg: ContentRegistry,
    private readonly onOpenEntry: (entryId: string) => void,
    private readonly getMotionEnabled: () => boolean,
  ) {
    this.unsubBus.push(
      this.engine.bus.on('CODEX_UPDATED', ({ entryId, isNew, stageId }) => {
        // 同一词条同一类型事件在队列里已有未播项时不重复堆叠（合并一次）
        const key = `${entryId}:${isNew ? 'new' : (stageId ?? 'up')}`;
        this.enqueue({ kind: 'codex', entryId, isNew, key });
      }),
      this.engine.bus.on('ACHIEVEMENT_UNLOCKED', ({ achievementId }) => {
        this.enqueue({
          kind: 'achievement',
          entryId: achievementId,
          isNew: true,
          key: `ach:${achievementId}`,
        });
      }),
    );
  }

  private enqueue(item: QueueItem): void {
    if (this.queue.some((q) => q.key === item.key)) return;
    if (this.currentItem?.key === item.key) return;
    if (item.kind === 'achievement') {
      // 成就提示优先于尚未播放的词条提示，保证解锁后紧随当前提示展示、不被沿途图鉴提示挤掉
      this.queue.unshift(item);
    } else {
      this.queue.push(item);
    }
    // 队列上限 6 条：仅淘汰最早的未播词条提示，绝不丢弃成就提示
    while (this.queue.length > 6) {
      const idx = this.queue.findIndex((q) => q.kind === 'codex');
      if (idx === -1) break;
      this.queue.splice(idx, 1);
    }
    this.pump();
  }

  dispose(): void {
    this.destroyed = true;
    for (const u of this.unsubBus) u();
    this.unsubBus = [];
    if (this.hideTimer) clearTimeout(this.hideTimer);
    if (this.outTimer) clearTimeout(this.outTimer);
    this.root?.remove();
  }

  /** 重置队列（如返回标题页） */
  clear(): void {
    this.queue = [];
    this.currentItem = null;
    this.showing = false;
    if (this.hideTimer) clearTimeout(this.hideTimer);
    if (this.outTimer) clearTimeout(this.outTimer);
    this.root?.remove();
  }

  private ensureRoot(): HTMLElement {
    if (this.root && this.root.isConnected) return this.root;
    const el = document.createElement('div');
    el.className = 'codex-toast-host';
    el.hidden = true;
    document.body.appendChild(el);
    this.root = el;
    return el;
  }

  private pump(): void {
    if (this.showing || this.destroyed) return;
    const next = this.queue.shift();
    if (!next) return;

    const isAchievement = next.kind === 'achievement';
    const entry = isAchievement ? null : this.reg.glossary.tryGet(next.entryId);
    if (!isAchievement && !entry) {
      this.pump();
      return;
    }
    const achDef = isAchievement ? this.reg.achievements.tryGet(next.entryId) : undefined;
    if (isAchievement && !achDef) {
      this.pump();
      return;
    }

    this.showing = true;
    this.currentItem = next;
    const host = this.ensureRoot();
    host.hidden = false;
    host.style.setProperty('--codex-toast-accent', isAchievement ? ACHIEVEMENT_ACCENT : TYPE_COLOR[entry!.type]);

    if (isAchievement && achDef) {
      const name = this.reg.t(achDef.titleKey);
      const mainText = this.reg.t(achDef.hidden ? 'achievement.toast.hidden_unlocked' : 'achievement.toast.unlocked', { name });
      host.innerHTML = `<div class="codex-toast is-achievement" data-achievement-id="${escapeHtml(next.entryId)}" role="status">
        <span class="codex-toast-text">${escapeHtml(mainText)}</span>
      </div>`;
    } else if (entry) {
      const title = this.reg.t(entry.titleKey);
      const mainText = this.reg.t(next.isNew ? 'glossary.toast.new_entry' : 'glossary.toast.updated', { name: title });
      const hint = this.reg.t('glossary.toast.view_hint');

      host.innerHTML = `<button type="button" class="codex-toast" data-entry-id="${escapeHtml(next.entryId)}">
        <span class="codex-toast-text">${escapeHtml(mainText)}</span>
        <span class="codex-toast-hint">${escapeHtml(hint)}</span>
      </button>`;
    }

    let dismissed = false;
    const dismiss = (fast: boolean) => {
      if (dismissed || this.destroyed) return;
      dismissed = true;
      if (this.hideTimer) clearTimeout(this.hideTimer);
      host.classList.remove('is-in');
      host.classList.add('is-out');
      const wait = fast ? 90 : (this.getMotionEnabled() ? OUT_MS : 0);
      this.outTimer = setTimeout(() => {
        this.outTimer = null;
        host.classList.remove('is-out');
        host.hidden = true;
        this.showing = false;
        this.currentItem = null;
        this.pump();
      }, wait);
    };

    const clickable = host.querySelector<HTMLButtonElement>('button.codex-toast');
    if (clickable) {
      clickable.addEventListener('click', () => {
        dismiss(true);
        this.onOpenEntry(next.entryId);
      });
    }

    // 滑入动画
    if (this.getMotionEnabled()) {
      requestAnimationFrame(() => {
        if (!dismissed && !this.destroyed) host.classList.add('is-in');
      });
    } else {
      host.classList.add('is-in');
    }

    this.hideTimer = setTimeout(() => dismiss(false), STAY_MS);
  }
}
