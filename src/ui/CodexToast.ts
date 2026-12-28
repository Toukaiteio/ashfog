import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import type { GlossaryType } from '../core/glossary';
import { CRAFT_RECIPES } from '../core/systems/config';
import { escapeHtml } from './Modals';
import { TOAST_SHARDS_SVG } from './icons';

interface QueueItem {
  kind: 'codex' | 'achievement' | 'quest' | 'recipe' | 'objective';
  entryId: string;
  isNew: boolean;
  /** 任务提示子类型，决定提示模板（side_new / npc_new / completed） */
  variant?: string;
  key: string;
}

const TYPE_COLOR: Record<GlossaryType, string> = {
  loc: 'var(--rt-color-loc)',
  npc: 'var(--rt-color-npc)',
  term: 'var(--rt-color-term)',
  item: 'var(--rt-color-item)',
};

const ACHIEVEMENT_ACCENT = '#C85A53';
const QUEST_ACCEPT_ACCENT = '#4A8F99'; // 冷石青
const QUEST_COMPLETE_ACCENT = '#CFA66B'; // 暖沙金
const QUEST_FAILED_ACCENT = '#8B949E'; // 雾灰

const STAY_MS = 3200;
const OUT_MS = 280;

/**
 * 极简提示条队列（图鉴更新 + 成就解锁 + 任务更新共用，顺序显示，绝不重叠堆砌）：
 * - 纯色 #191D21、1px 描边、左侧 2px 语义色竖条，无红点/圆点
 * - 成就与任务提示优先于未播词条提示（unshift 至队首且不被淘汰），保证关键反馈及时展示
 */
/** 将「新词条 · 魔导卡」拆成安静的类别小字 + 加粗主体名，textContent 保持原文逐字不变 */
function formatToastParts(text: string): { kind: string; name: string } {
  const sep = ' · ';
  const idx = text.indexOf(sep);
  if (idx <= 0) return { kind: '', name: text };
  return { kind: text.slice(0, idx), name: text.slice(idx + sep.length) };
}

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
        const key = `${entryId}:${isNew ? 'new' : (stageId ?? 'up')}`;
        this.enqueue({ kind: 'codex', entryId, isNew, key }, false);
      }),
      this.engine.bus.on('ACHIEVEMENT_UNLOCKED', ({ achievementId }) => {
        this.enqueue(
          { kind: 'achievement', entryId: achievementId, isNew: true, key: `ach:${achievementId}` },
          true,
        );
      }),
      this.engine.bus.on('RECIPE_UNLOCKED', ({ recipeId }) => {
        this.enqueue(
          { kind: 'recipe', entryId: recipeId, isNew: true, key: `recipe:${recipeId}` },
          true,
        );
      }),
      this.engine.bus.on('QUEST_UPDATED', ({ questId, action }) => {
        const q = this.reg.quests.tryGet(questId);
        if (!q || q.type === 'main') return;
        if (action === 'failed' && questId !== 'side_find_noah_estranged') return;
        const variant = action === 'completed' ? 'completed' : action === 'failed' ? 'failed' : q.type === 'npc' ? 'npc_new' : 'side_new';
        this.enqueue(
          {
            kind: 'quest',
            entryId: questId,
            isNew: action === 'accepted',
            variant,
            key: `quest:${questId}:${action}`,
          },
          true,
        );
      }),
      this.engine.bus.on('TIMED_OBJECTIVE_UPDATED', ({ objectiveId, action }) => {
        if (!this.reg.timedObjectives.tryGet(objectiveId)) return;
        this.enqueue(
          {
            kind: 'objective',
            entryId: objectiveId,
            isNew: action === 'accepted',
            variant: action,
            key: `objective:${objectiveId}:${action}`,
          },
          true,
        );
      }),
    );
  }

  private enqueue(item: QueueItem, priority: boolean): void {
    if (this.queue.some((q) => q.key === item.key)) return;
    if (this.currentItem?.key === item.key) return;
    if (priority) {
      // 优先于未播词条提示，但同级成就/任务提示之间保持先进先出顺序
      const firstCodexIdx = this.queue.findIndex((q) => q.kind === 'codex');
      this.queue.splice(firstCodexIdx === -1 ? this.queue.length : firstCodexIdx, 0, item);
    } else {
      this.queue.push(item);
    }
    // 队列上限 6 条：优先淘汰最早的未播图鉴提示，不丢成就/任务提示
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

  /** 移动端把提示条嵌进底部标签栏上方（出现时顶起内容区而不是盖住属性带）；标签栏不可见时退回 body 顶部悬浮 */
  private mountHost(): HTMLElement {
    const host = this.ensureRoot();
    const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
    const tabbar = mobile ? document.querySelector<HTMLElement>('.m-tabbar') : null;
    if (tabbar && tabbar.getClientRects().length > 0) {
      if (host.parentElement !== tabbar) tabbar.prepend(host);
    } else if (host.parentElement !== document.body) {
      document.body.appendChild(host);
    }
    return host;
  }

  private pump(): void {
    if (this.showing || this.destroyed) return;
    const next = this.queue.shift();
    if (!next) return;

    let mainText = '';
    let accent = ACHIEVEMENT_ACCENT;
    if (next.kind === 'achievement') {
      const achDef = this.reg.achievements.tryGet(next.entryId);
      if (!achDef) { this.pump(); return; }
      accent = ACHIEVEMENT_ACCENT;
      mainText = this.reg.t(achDef.hidden ? 'achievement.toast.hidden_unlocked' : 'achievement.toast.unlocked', { name: this.reg.t(achDef.titleKey) });
    } else if (next.kind === 'quest') {
      const q = this.reg.quests.tryGet(next.entryId);
      if (!q) { this.pump(); return; }
      accent = next.variant === 'completed' ? QUEST_COMPLETE_ACCENT : next.variant === 'failed' ? QUEST_FAILED_ACCENT : QUEST_ACCEPT_ACCENT;
      mainText = this.reg.t(`ui.quest_toast.${next.variant ?? 'side_new'}`, { name: this.reg.t(q.titleKey) });
    } else if (next.kind === 'recipe') {
      const recipe = CRAFT_RECIPES.find((r) => r.id === next.entryId);
      if (!recipe) { this.pump(); return; }
      accent = QUEST_ACCEPT_ACCENT;
      mainText = this.reg.t('ui.recipe_toast.unlocked', { name: recipe.name });
    } else if (next.kind === 'objective') {
      const obj = this.reg.timedObjectives.tryGet(next.entryId);
      if (!obj) { this.pump(); return; }
      accent = next.variant === 'completed' ? QUEST_COMPLETE_ACCENT : QUEST_ACCEPT_ACCENT;
      mainText = this.reg.t(next.variant === 'completed' ? 'objective.toast.completed' : 'objective.toast.accepted', { name: this.reg.t(obj.titleKey) });
    } else {
      const entry = this.reg.glossary.tryGet(next.entryId);
      if (!entry) { this.pump(); return; }
      accent = TYPE_COLOR[entry.type];
      mainText = this.reg.t(next.isNew ? 'glossary.toast.new_entry' : 'glossary.toast.updated', { name: this.reg.t(entry.titleKey) });
    }

    this.showing = true;
    this.currentItem = next;
    const host = this.mountHost();
    host.hidden = false;
    host.style.setProperty('--codex-toast-accent', accent);
    host.style.setProperty('--codex-toast-stay', `${STAY_MS}ms`);
    host.style.setProperty('--codex-toast-timer-dur', `${Math.max(0, STAY_MS - 260)}ms`);
    host.classList.remove('is-in', 'is-out');

    const parts = formatToastParts(mainText);
    const kindLabel = next.kind === 'codex' && next.isNew ? '词条' : parts.kind;
    const isNewBadge = next.kind === 'codex' && next.isNew;
    const metaTop = kindLabel
      ? `<span class="codex-toast-meta">
          <span class="codex-toast-kind">${escapeHtml(kindLabel)}</span>
        </span>`
      : '';
    const newBadgeHtml = isNewBadge ? `<span class="codex-toast-new" aria-hidden="true">新</span>` : '';

    if (next.kind === 'codex') {
      host.innerHTML = `<button type="button" class="codex-toast" data-entry-id="${escapeHtml(next.entryId)}">
        <span class="codex-toast-shards" aria-hidden="true">${TOAST_SHARDS_SVG}</span>
        ${newBadgeHtml}
        <span class="codex-toast-body">
          ${metaTop}
          <span class="codex-toast-name">${escapeHtml(parts.name)}</span>
        </span>
        <span class="codex-toast-timer" aria-hidden="true"></span>
        <span class="codex-toast-curtain" aria-hidden="true"></span>
      </button>`;
    } else {
      const dataAttr = next.kind === 'achievement'
        ? `data-achievement-id="${escapeHtml(next.entryId)}"`
        : next.kind === 'recipe'
          ? `data-recipe-id="${escapeHtml(next.entryId)}"`
          : next.kind === 'objective'
            ? `data-objective-id="${escapeHtml(next.entryId)}"`
            : `data-quest-id="${escapeHtml(next.entryId)}"`;
      const toastClass = next.kind === 'recipe' ? 'is-recipe' : next.kind === 'objective' ? 'is-objective' : 'is-achievement';
      host.innerHTML = `<div class="codex-toast ${toastClass}" ${dataAttr} role="status">
        <span class="codex-toast-shards" aria-hidden="true">${TOAST_SHARDS_SVG}</span>
        <span class="codex-toast-body">
          ${metaTop}
          <span class="codex-toast-name">${escapeHtml(parts.name)}</span>
        </span>
        <span class="codex-toast-timer" aria-hidden="true"></span>
        <span class="codex-toast-curtain" aria-hidden="true"></span>
      </div>`;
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

    if (this.getMotionEnabled()) {
      // 强制一次重排再加 is-in，确保新注入节点的进场动画稳定触发
      void host.offsetWidth;
      requestAnimationFrame(() => {
        if (!dismissed && !this.destroyed) host.classList.add('is-in');
      });
    } else {
      host.classList.add('is-in');
    }

    this.hideTimer = setTimeout(() => dismiss(false), STAY_MS);
  }
}
