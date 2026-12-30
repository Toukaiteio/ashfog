import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import { protectedSite } from '../core/systems/campus';
import { LAMP_SHELTER_BUFF_ID } from '../core/buffs';
import { NOAH_CORRUPTION_MAX } from '../core/WorldSimulation';
import { escapeHtml } from './Modals';
import { renderClimateStatusHtml } from './climateView';

/** 计算 Buff 剩余小时数（燃料型取魔石灯续航，时限型取 expiresAt 差值；无时限返回 null） */
export function getBuffRemainingHours(engine: GameEngine, buffId: string, state: GameState = engine.store.getState()): number | null {
  const def = engine.reg.buffs.tryGet(buffId);
  const active = state.buffs.find((b) => b.id === buffId);
  if (def?.fuel === 'dormLamp') {
    if (protectedSite(state) || state.locationId === 'exile_drain_room') return null;
    return Math.max(0, state.dormLampFuelHours);
  }
  if (active?.expiresAt !== undefined) return Math.max(0, (active.expiresAt - state.time) / 60);
  return null;
}

/** 格式化剩余小时为小标签文本：>=10h 取整，<10h 保留小时+分钟，<1h 仅分钟 */
export function formatBuffRemainingShort(reg: GameEngine['reg'], hours: number): string {
  const totalMinutes = Math.max(1, Math.ceil(hours * 60));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return reg.t('buff.status.remaining_minutes_only', { minutes: m });
  if (m > 0) return reg.t('buff.status.remaining_hours_minutes', { hours: h, minutes: m });
  return reg.t('buff.status.remaining_hours', { hours: h });
}

/**
 * Buff 标签行 HTML（无边框、无图标、仅名字 + 剩余 <24h 时的迷你时间组件；点击打开详情卡）
 */
export function renderBuffBarHtml(engine: GameEngine, state: GameState = engine.store.getState()): string {
  const reg = engine.reg;
  const buffsHtml = state.buffs
    .map((active) => {
      const def = reg.buffs.tryGet(active.id);
      if (!def) return '';
      const hours = getBuffRemainingHours(engine, active.id, state);
      const remHtml = hours !== null && hours < 24
        ? `<span class="buff-rem">${escapeHtml(formatBuffRemainingShort(reg, hours))}</span>`
        : '';
      const stacksHtml = (active.stacks ?? 1) > 1
        ? `<span class="buff-rem">×${active.stacks}</span>`
        : '';
      return `<button type="button" class="buff-tag" data-buff-id="${escapeHtml(def.id)}" aria-label="${escapeHtml(reg.t(def.nameKey))}"><span class="buff-name">${escapeHtml(reg.t(def.nameKey))}</span>${stacksHtml}${remHtml}</button>`;
    })
    .join('');
  return buffsHtml + renderClimateStatusHtml(reg, state);
}

/** 诺亚昏迷时的污染细进度条 HTML（右侧态度栏与宿舍界面共用） */
export function renderNoahCorruptionBarHtml(engine: GameEngine, state: GameState = engine.store.getState()): string {
  const npc = state.npcs.noah;
  if (!npc || npc.status !== 'coma') return '';
  const val = Math.max(0, Math.min(NOAH_CORRUPTION_MAX, Math.round(state.noahCorruption)));
  const pct = Math.round((val / NOAH_CORRUPTION_MAX) * 100);
  return `<div class="noah-corruption-bar" data-value="${val}">
    <div class="ncb-head"><span>${escapeHtml(engine.reg.t('buff.noah_corruption_label', { value: val, max: NOAH_CORRUPTION_MAX }))}</span></div>
    <div class="ncb-track"><div class="ncb-fill" style="width:${pct}%"></div></div>
  </div>`;
}

/** 导出常量供 HUD 组件判断 Buff 显示 */
export { LAMP_SHELTER_BUFF_ID };
