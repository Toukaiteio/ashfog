import type { GameEngine } from '../core/GameEngine';
import { LAMP_SHELTER_BUFF_ID } from '../core/buffs';
import { REGION_IDS } from '../core/exploration';
import type { RegionIntelState } from '../core/exploration';
import { NOAH_CORRUPTION_MAX } from '../core/WorldSimulation';
import { regionMetaByNodeId } from '../core/systems/config';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';

/** 计算 Buff 剩余小时数（燃料型取魔石灯续航，时限型取 expiresAt 差值；无时限返回 null） */
export function getBuffRemainingHours(engine: GameEngine, buffId: string): number | null {
  const def = engine.reg.buffs.tryGet(buffId);
  const s = engine.store.getState();
  const active = s.buffs.find((b) => b.id === buffId);
  if (def?.fuel === 'dormLamp') return Math.max(0, s.dormLampFuelHours);
  if (active?.expiresAt !== undefined) return Math.max(0, (active.expiresAt - s.time) / 60);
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
export function renderBuffBarHtml(engine: GameEngine): string {
  const s = engine.store.getState();
  const reg = engine.reg;
  return s.buffs
    .map((active) => {
      const def = reg.buffs.tryGet(active.id);
      if (!def) return '';
      const hours = getBuffRemainingHours(engine, active.id);
      const remHtml = hours !== null && hours < 24
        ? `<span class="buff-rem">${escapeHtml(formatBuffRemainingShort(reg, hours))}</span>`
        : '';
      return `<button type="button" class="buff-tag" data-buff-id="${escapeHtml(def.id)}" aria-label="${escapeHtml(reg.t(def.nameKey))}"><span class="buff-name">${escapeHtml(reg.t(def.nameKey))}</span>${remHtml}</button>`;
    })
    .join('');
}

/** 诺亚昏迷时的污染细进度条 HTML（右侧态度栏与宿舍界面共用） */
export function renderNoahCorruptionBarHtml(engine: GameEngine): string {
  const s = engine.store.getState();
  const npc = s.npcs.noah;
  if (!npc || npc.status !== 'coma') return '';
  const val = Math.max(0, Math.min(NOAH_CORRUPTION_MAX, Math.round(s.noahCorruption)));
  const pct = Math.round((val / NOAH_CORRUPTION_MAX) * 100);
  return `<div class="noah-corruption-bar" data-value="${val}">
    <div class="ncb-head"><span>${escapeHtml(engine.reg.t('buff.noah_corruption_label', { value: val, max: NOAH_CORRUPTION_MAX }))}</span></div>
    <div class="ncb-track"><div class="ncb-fill" style="width:${pct}%"></div></div>
  </div>`;
}

function fogLabelForVisited(key: string | undefined): { textKey: string; cls: string } {
  const k = key ?? '';
  if (k.includes('fog_low') || k.includes('fog_low')) return { textKey: 'explore.intel.fog_low', cls: 'is-low' };
  if (k.includes('fog_high') || k.includes('fog_heavy')) return { textKey: 'explore.intel.fog_high', cls: 'is-high' };
  if (k.includes('fog_mid')) return { textKey: 'explore.intel.fog_mid', cls: 'is-mid' };
  // 外围固定低雾
  return { textKey: 'explore.intel.fog_low', cls: 'is-low' };
}

/** 区域情报迷雾列表 HTML（3 阶段：unknown / rumored / visited） */
export function renderRegionIntelListHtml(engine: GameEngine, currentNodeId: string): string {
  const reg = engine.reg;
  const s = engine.store.getState();
  const regions: Array<{ id: string; labelKey: string; nodeId?: string }> = [
    { id: REGION_IDS.dormHall, labelKey: 'explore.map.dorm_hall', nodeId: 'dorm_hall' },
    { id: REGION_IDS.dormOutskirts, labelKey: 'explore.map.dorm_outskirts', nodeId: 'dorm_outskirts' },
    { id: REGION_IDS.campusShop, labelKey: 'explore.map.campus_shop' },
    { id: REGION_IDS.teachingCorridor, labelKey: 'explore.map.teaching_corridor' },
  ];

  return regions
    .map(({ id, labelKey, nodeId }) => {
      const info: RegionIntelState | undefined = s.regionIntel?.[id];
      const intelLevel = info?.intelLevel ?? 'unknown';
      const exp = Math.max(0, Math.min(100, Math.round(info?.exploration ?? 0)));
      const name = escapeHtml(reg.t(labelKey));
      const isCurrent = (nodeId && nodeId === currentNodeId) || (id === REGION_IDS.dormHall && currentNodeId === 'dorm_hub');

      if (intelLevel === 'unknown') {
        return `<div class="region-intel-card is-unknown" data-region-id="${escapeHtml(id)}" data-intel-level="unknown">
          <div class="ric-head"><span class="ric-name">${name}</span><span class="ric-fog is-unknown">${escapeHtml(reg.t('explore.intel.unknown_fog'))}</span></div>
        </div>`;
      }

      if (intelLevel === 'rumored') {
        const rfKey =
          info?.rumoredFog === 'high'
            ? 'explore.intel.rumored_fog_high'
            : info?.rumoredFog === 'mid'
              ? 'explore.intel.rumored_fog_mid'
              : 'explore.intel.rumored_fog_low';
        return `<div class="region-intel-card is-rumored" data-region-id="${escapeHtml(id)}" data-intel-level="rumored">
          <div class="ric-head"><span class="ric-name">${name}</span><span class="ric-fog is-rumored">${escapeHtml(reg.t(rfKey))}</span></div>
          <div class="ric-meta"><span>${escapeHtml(reg.t('explore.intel.label_explore'))} 0%</span></div>
          <div class="ric-track"><div class="ric-fill" style="width:0%"></div></div>
          <div class="ric-note">${renderInlineRichHtml(reg, info?.noteKey ? reg.t(info.noteKey) : '')}</div>
        </div>`;
      }

      // visited
      const nodeDef = nodeId ? reg.nodes.tryGet(nodeId) : undefined;
      const fogKeyNode = nodeDef?.world?.env[0]?.valueKey;
      const fog = id === REGION_IDS.dormHall ? { textKey: 'buff.lamp_shelter.name', cls: 'is-safe' } : fogLabelForVisited(fogKeyNode);
      const discovered = id === REGION_IDS.dormOutskirts
        ? ['dorm_found_box', 'dorm_found_flyer', 'dorm_found_vending', 'dorm_found_dog'].filter((f) => s.player.flags[f]).length
        : 0;
      return `<div class="region-intel-card is-visited" data-region-id="${escapeHtml(id)}" data-intel-level="visited">
        <div class="ric-head"><span class="ric-name">${name}</span><span class="ric-fog ${fog.cls}">${escapeHtml(reg.t(fog.textKey))}</span></div>
        <div class="ric-meta"><span>${escapeHtml(reg.t('explore.intel.label_explore'))} ${exp}%</span>${discovered > 0 ? `<span class="ric-found">${discovered}/4</span>` : ''}</div>
        <div class="ric-track"><div class="ric-fill" style="width:${exp}%"></div></div>
        ${isCurrent ? `<div class="ric-note">${escapeHtml(reg.t('ui.hud.current_location'))}</div>` : ''}
      </div>`;
    })
    .join('');
}

/** 目标节点是否为室外灰雾污染区域（用于出口状态着色，室内据点保持安全绿） */
export function isExitPolluted(targetNodeId?: string): boolean {
  if (!targetNodeId) return false;
  const meta = regionMetaByNodeId(targetNodeId);
  return Boolean(meta && !meta.indoor);
}

/** 导出常量供 HUD 组件判断 Buff 显示 */
export { LAMP_SHELTER_BUFF_ID };
