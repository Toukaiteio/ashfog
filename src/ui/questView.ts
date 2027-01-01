import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { isNpcPermanentlyRemoved } from '../core/npc';
import { campusObjective } from '../core/systems/campus';
import { ROAD_MAIN_QUESTS } from '../core/systems/roadStory';
import type { QuestDefinition } from '../core/quests';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';

export function hasVisibleObjective(
  reg: ContentRegistry,
  state: GameState,
  fallbackWorldObjectiveKeys: readonly string[] = [],
): boolean {
  return renderObjectivesHtml(reg, state, fallbackWorldObjectiveKeys).length > 0;
}

export function hasActiveTimedObjective(reg: ContentRegistry, state: GameState): boolean {
  return Object.values(state.timedObjectives ?? {}).some(
    (obj) => obj.status === 'active' && Boolean(reg.timedObjectives.tryGet(obj.id)),
  );
}

export function usesQuestPanel(reg: ContentRegistry, state: GameState): boolean {
  return (
    hasActiveTimedObjective(reg, state) ||
    Boolean(campusObjective(state)) ||
    Object.entries(state.quests ?? {}).some(
      ([id, p]) => p.status === 'active' && reg.quests.tryGet(id)?.type === 'main',
    )
  );
}

/** 只显示已发生与当前阶段，后续剧情的标题不提前展开。 */
function mainQuestStagesHtml(reg: ContentRegistry, state: GameState, def: QuestDefinition): string {
  if (!def.stages?.length) return '';
  const stages = def.stages.map(stage => ({ ...stage, done: stage.flags.every(flag => state.player.flags[flag] === true) }));
  const next = stages.find(stage => !stage.done);
  const count = stages.filter(stage => stage.done).length;
  const items = stages.filter(stage => stage.done || stage === next).map(stage =>
    `<li class="quest-stage${stage.done ? ' is-done' : ' is-current'}"${stage.done ? '' : ' aria-current="step"'}>${escapeHtml(reg.t(stage.titleKey))}</li>`).join('');
  return `<div class="quest-stage-count">${escapeHtml(reg.t('ai_main.progress', { done: count, total: stages.length }))}</div><ol class="quest-stages">${items}</ol>`;
}

/** 限时目标倒计时文案：优先显示天/小时，其次小时/分钟，最后一分钟内显示分钟或即将结束 */
export function formatTimedObjectiveRemaining(
  reg: ContentRegistry,
  state: GameState,
  deadlineAt: number,
): string {
  const remaining = Math.max(0, deadlineAt - state.time);
  if (remaining <= 0) return reg.t('objective.timer.ending');
  const days = Math.floor(remaining / 1440);
  const hours = Math.floor((remaining % 1440) / 60);
  const minutes = remaining % 60;
  if (days > 0) return reg.t('objective.timer.remaining_days_hours', { days, hours });
  if (hours > 0) return reg.t('objective.timer.remaining_hours_minutes', { hours, minutes });
  return reg.t('objective.timer.remaining_minutes', { minutes });
}

/**
 * 右栏与移动端共用的目标/任务列表 HTML：
 * - 有进行中主线任务时主线置顶，下方为进行中支线与 NPC 委托
 * - 无进行中主线任务时回退展示 objectiveKey（或当前节点 objectives）；若均无文案则返回空字符串，不渲染空目标组件
 */
export function renderObjectivesHtml(
  reg: ContentRegistry,
  state: GameState,
  fallbackWorldObjectiveKeys: readonly string[] = [],
): string {
  const activeEntries = Object.entries(state.quests ?? {})
    .filter(([, p]) => p.status === 'active')
    .map(([id]) => ({ def: reg.quests.tryGet(id) }))
    .filter((x): x is { def: NonNullable<typeof x.def> } => Boolean(x.def));

  const visible = activeEntries.filter(({ def }) =>
    def.giverNpcId ? !isNpcPermanentlyRemoved(state, def.giverNpcId) : true,
  );

  const mains = visible.filter((x) => x.def.type === 'main');
  const timedEntries = Object.values(state.timedObjectives ?? {})
    .filter((obj) => obj.status === 'active')
    .map((obj) => ({ obj, def: reg.timedObjectives.tryGet(obj.id) }))
    .filter((x): x is { obj: typeof x.obj; def: NonNullable<typeof x.def> } => Boolean(x.def));

  const timedParts: string[] = timedEntries.map(({ obj, def }) => {
    const title = reg.t(def.titleKey);
    const remainingText = formatTimedObjectiveRemaining(reg, state, obj.deadlineAt);
    return `<li class="quest-item quest-item-timed" data-timed-objective-id="${escapeHtml(def.id)}"><div class="quest-item-head"><span class="quest-item-title">${escapeHtml(title)}</span><span class="quest-item-timer">${escapeHtml(remainingText)}</span></div></li>`;
  });

  const parts = [...timedParts];
  const chevron = `<svg class="quest-chevron" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg>`;
  const step = campusObjective(state);
  for (const m of mains) {
    const current = ['main_survive_campus', 'main_return_home', 'main_restore_poplar', ...ROAD_MAIN_QUESTS].includes(m.def.id) ? step : undefined;
    const title = current?.title ?? reg.t(m.def.titleKey);
    const desc = current?.description ?? reg.t(m.def.descriptionKey);
    parts.push(
      `<li class="quest-item quest-item-main is-open" data-quest-id="${escapeHtml(m.def.id)}"><button type="button" class="quest-item-head" aria-expanded="true"><span class="quest-item-title">${escapeHtml(title)}</span>${chevron}</button><div class="quest-item-collapse"><div class="quest-item-desc">${renderInlineRichHtml(reg, desc, false)}${mainQuestStagesHtml(reg, state, m.def)}</div></div></li>`,
    );
  }
  if (mains.length === 0 && state.player.flags.campus_restored && step) {
    parts.push(`<li class="quest-item quest-item-main is-open"><div class="quest-item-head"><span class="quest-item-title">${escapeHtml(step.title)}</span></div><div class="quest-item-desc">${escapeHtml(step.description)}</div></li>`);
  }
  if (mains.length === 0 && !state.player.flags.campus_restored) {
    const keys = state.objectiveKey ? [state.objectiveKey] : fallbackWorldObjectiveKeys;
    const plainParts = keys
      .map((k) => ({ key: k, text: k ? reg.t(k).trim() : '' }))
      .filter(({ text }) => text.length > 0 && !text.startsWith('[missing:'))
      .map(({ text }) => `<li${parts.length > 0 ? ' class="objective-plain"' : ''}>${escapeHtml(text)}</li>`);
    return [...parts, ...plainParts].join('');
  }

  const others = visible.filter((x) => x.def.type !== 'main');
  for (const o of others) {
    const giver = o.def.giverNpcId ? reg.npcs.tryGet(o.def.giverNpcId) : undefined;
    const giverTag = giver ? `<span class="quest-giver">${escapeHtml(giver.name)}</span>` : '';
    parts.push(
      `<li class="quest-item quest-item-side quest-item-${escapeHtml(o.def.type)}" data-quest-id="${escapeHtml(o.def.id)}"><button type="button" class="quest-item-head" aria-expanded="false"><span class="quest-item-title">${escapeHtml(reg.t(o.def.titleKey))}${giverTag}</span>${chevron}</button><div class="quest-item-collapse"><div class="quest-item-desc">${renderInlineRichHtml(reg, reg.t(o.def.descriptionKey), false)}</div></div></li>`,
    );
  }
  return parts.join('');
}

export const QUEST_COMPLETE_HOLD_MS = 260;
export const QUEST_COMPLETE_COLLAPSE_MS = 300;

/**
 * 目标完成退场动画：
 * 1) 前 260ms 边框与标题变为柔和的苔绿（CSS transition 平滑过渡），卡片微亮停留；
 * 2) 随后 300ms 高度/间距/透明度同步收起并向右轻微滑出，移除节点；
 * 3) 若这是最后一个目标，由 onDone 回调隐藏整个目标组件，不残留空标题。
 */
export function startQuestCompleteExit(el: HTMLElement, motionEnabled: boolean, onDone: () => void): void {
  if (el.classList.contains('is-completing')) return;
  el.classList.add('is-completing');

  if (!motionEnabled || typeof el.animate !== 'function') {
    el.remove();
    onDone();
    return;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    el.remove();
    onDone();
  };

  setTimeout(() => {
    if (finished || !el.isConnected) {
      finish();
      return;
    }
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const mb = cs.marginBottom;
    el.style.overflow = 'hidden';
    el.style.height = `${rect.height}px`;
    const anim = el.animate(
      [
        {
          height: `${rect.height}px`,
          marginBottom: mb,
          opacity: 1,
          transform: 'translate3d(3px, 0, 0)',
        },
        {
          height: '0px',
          marginBottom: '0px',
          opacity: 0,
          transform: 'translate3d(14px, 0, 0)',
        },
      ],
      { duration: QUEST_COMPLETE_COLLAPSE_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
    );
    anim.onfinish = finish;
    setTimeout(finish, QUEST_COMPLETE_COLLAPSE_MS + 120); // 兜底确保一定移除
  }, QUEST_COMPLETE_HOLD_MS);
}

/**
 * 协调目标列表 DOM：新 HTML 只含进行中目标；已完成或正在播放变绿退场的节点保留到动画结束再移除。
 * 返回列表中当前非退场态的子项数量（用于判断目标组件是否应整体隐藏）。
 */
export function reconcileObjectiveList(
  host: HTMLElement,
  nextHtml: string,
  questPanel: boolean,
  state: GameState,
  allowCompleteAnim: boolean,
  motionEnabled: boolean,
  onDone: () => void,
): number {
  const completing: Array<{ el: HTMLElement; idx: number }> = [];
  Array.from(host.children).forEach((child, idx) => {
    if (!(child instanceof HTMLElement) || !child.classList.contains('quest-item')) return;
    if (child.classList.contains('is-completing')) {
      completing.push({ el: child, idx });
      return;
    }
    const qid = child.dataset.questId ?? '';
    if (allowCompleteAnim && state.quests?.[qid]?.status === 'completed') {
      startQuestCompleteExit(child, motionEnabled, onDone);
      completing.push({ el: child, idx });
    }
  });

  const clsChanged = host.classList.contains('quest-panel') !== questPanel;
  if (completing.length === 0 && !clsChanged && host.dataset.sig === nextHtml) {
    return host.children.length;
  }

  // 保留用户手动展开/收起过的目标状态
  const openStateById = new Map<string, boolean>();
  Array.from(host.children).forEach((child) => {
    if (child instanceof HTMLElement && child.classList.contains('quest-item') && child.dataset.questId) {
      openStateById.set(child.dataset.questId, child.classList.contains('is-open'));
    }
  });

  const tpl = document.createElement('template');
  tpl.innerHTML = nextHtml;
  tpl.content.querySelectorAll<HTMLElement>('.quest-item[data-quest-id]').forEach((li) => {
    const id = li.dataset.questId!;
    if (openStateById.has(id)) {
      const open = openStateById.get(id)!;
      li.classList.toggle('is-open', open);
      li.querySelector('.quest-item-head')?.setAttribute('aria-expanded', String(open));
    }
  });

  host.classList.toggle('quest-panel', questPanel);
  host.dataset.sig = nextHtml;

  // 移除非退场的旧子项，按新顺序插入新子项，再把正在退场的节点放回原来的位置
  Array.from(host.children).forEach((child) => {
    if (!child.classList.contains('is-completing')) child.remove();
  });
  host.appendChild(tpl.content);
  for (const { el, idx } of completing) {
    const activeDup = Array.from(host.children).some(
      (c) => c !== el && (c as HTMLElement).dataset?.questId === el.dataset.questId,
    );
    if (activeDup) continue;
    host.insertBefore(el, host.children[idx] ?? null);
  }
  return host.children.length - completing.length;
}
