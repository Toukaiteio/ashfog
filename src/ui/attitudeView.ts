import type { ContentRegistry } from '../core/Registry';
import { getAttitudeDisplayInfo, type AttitudeDisplayInfo } from '../core/relationship/AttitudeSystem';
import type { NpcRuntimeState } from '../core/npc/types';
import { escapeHtml } from './Modals';
import { ICONS } from './icons';
import type { GameState } from '../core/types';

export function renderPartnershipHtml(reg: ContentRegistry, state: GameState, npcId: string): string {
  const bond = state.partnerships?.partners[npcId];
  const status = bond ? (bond.exposed ? 'exposed' : 'hidden')
    : state.partnerships?.betrayed.includes(npcId) ? 'betrayed' : null;
  return status ? `<div class="partnership-status" data-partnership="${status}">${escapeHtml(reg.t(`romance.status.${status}`))}</div>` : '';
}

/** 扁平极简态度计量区：阶段标签 + 当前数值 + 细进度条 + 可触及未解锁上限时的 14px 锁头 */
export function renderAttitudeMeterHtml(
  reg: ContentRegistry,
  npcName: string,
  info: AttitudeDisplayInfo,
): string {
  const stageLabel = reg.t(info.labelKey);
  const line = reg.t('attitude.line', { stage: stageLabel });
  const valueText = reg.t('attitude.value', { value: info.value });
  let lockHtml = '';
  if (info.lockedCap && info.hintKey) {
    const hint = reg.t(info.hintKey, { name: npcName });
    lockHtml = `<span class="attitude-cap-wrap" data-cap-id="${info.lockedCap}">
      <button type="button" class="attitude-lock-btn" data-attitude-lock aria-label="${escapeHtml(hint)}" aria-expanded="false" title="${escapeHtml(hint)}">${ICONS.lock}</button>
      <span class="attitude-cap-tip" role="tooltip">${escapeHtml(hint)}</span>
    </span>`;
  }
  return `<div class="att-meter" data-attitude-stage="${info.stageId}" data-attitude-locked="${info.lockedCap ?? ''}">
    <div class="att-meter-line">
      <span class="att-stage">${escapeHtml(line)}</span>
      <span class="att-value">${escapeHtml(valueText)}</span>
    </div>
    ${lockHtml}
  </div>`;
}

export function attitudeInfoForRuntime(runtime: NpcRuntimeState): AttitudeDisplayInfo {
  return getAttitudeDisplayInfo(runtime);
}

function closeAttitudeTips(except?: HTMLElement): void {
  document.querySelectorAll<HTMLElement>('.attitude-cap-wrap.is-open').forEach((wrap) => {
    if (wrap === except) return;
    wrap.classList.remove('is-open');
    wrap.querySelector('.attitude-lock-btn')?.setAttribute('aria-expanded', 'false');
  });
}

/** 锁图标点击切换提示，并在点击外部时收起；悬停由 CSS :hover 展示 */
export function handleAttitudeLockClick(ev: MouseEvent): boolean {
  const target = ev.target as HTMLElement | null;
  const btn = target?.closest<HTMLElement>('.attitude-lock-btn');
  if (!btn) {
    closeAttitudeTips();
    return false;
  }
  const wrap = btn.closest<HTMLElement>('.attitude-cap-wrap');
  if (!wrap) return false;
  const wasOpen = wrap.classList.contains('is-open');
  closeAttitudeTips();
  if (!wasOpen) {
    wrap.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
  }
  ev.preventDefault();
  ev.stopImmediatePropagation();
  return true;
}

let lockDocBound = false;

export function ensureAttitudeLockDelegation(): void {
  if (lockDocBound || typeof document === 'undefined') return;
  lockDocBound = true;
  document.addEventListener(
    'click',
    (ev) => {
      handleAttitudeLockClick(ev);
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'Escape') closeAttitudeTips();
    },
    true,
  );
}
