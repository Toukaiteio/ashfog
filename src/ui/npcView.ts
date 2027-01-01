import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { isNpcPermanentlyRemoved, type NpcDefinition, type NpcRuntimeState } from '../core/npc';
import { getAttitudeDisplayInfo } from '../core/relationship/AttitudeSystem';
import { escapeHtml } from './Modals';
import { renderAttitudeMeterHtml, renderPartnershipHtml } from './attitudeView';

export interface MetNpcView {
  def: NpcDefinition;
  runtime: NpcRuntimeState;
}

/** 已结识的 NPC 列表（按内容注册顺序）。 */
export function getMetNpcViews(reg: ContentRegistry, state: GameState): MetNpcView[] {
  const out: MetNpcView[] = [];
  for (const def of reg.npcs.all()) {
    const runtime = state.npcs[def.id];
    // 永久离场 NPC 不在同行与态度面板显示
    if (runtime?.met && !isNpcPermanentlyRemoved(state, def.id)) out.push({ def, runtime });
  }
  return out;
}

function statusView(runtime: NpcRuntimeState): { key: string; tone: 'danger' | 'warn' | 'safe' | 'neutral' | 'coma' } {
  if (runtime.permanentlyRemoved || runtime.status === 'estranged') return { key: 'npc.status.estranged', tone: 'danger' };
  if (runtime.status === 'coma') return { key: 'npc.status.coma', tone: 'coma' };
  if (runtime.status === 'missing') return { key: 'npc.status.missing', tone: 'danger' };
  if (runtime.status === 'injured') return { key: 'npc.status.injured', tone: 'warn' };
  if (runtime.status === 'dead') return { key: 'npc.status.dead', tone: 'danger' };
  if (runtime.isCompanion) return { key: 'npc.status.companion', tone: 'safe' };
  return { key: 'npc.status.normal', tone: 'neutral' };
}

/** 渲染已结识 NPC 的紧凑态度行；没有已结识 NPC 时返回空字符串。 */
export function renderNpcRowsHtml(reg: ContentRegistry, state: GameState): string {
  const views = getMetNpcViews(reg, state);
  if (views.length === 0) return '';

  return views
    .map(({ def, runtime }) => {
      const status = statusView(runtime);
      const statusText = reg.t(status.key);
      const showAttitude = def.noAttitude !== true;
      const attitude = showAttitude ? getAttitudeDisplayInfo(runtime) : null;
      const meterHtml = attitude ? renderAttitudeMeterHtml(reg, def.name, attitude) : '';
      const attitudeAttrs = attitude
        ? ` data-attitude-stage="${attitude.stageId}" data-relationship="${attitude.stageId}"`
        : '';
      return `<div class="npc-row${showAttitude ? '' : ' is-status-only'}" data-npc-id="${escapeHtml(def.id)}" data-entity-id="npc:${escapeHtml(def.id)}" data-status="${escapeHtml(runtime.status)}"${attitudeAttrs} tabindex="0">
        <div class="npc-row-head">
          <span class="npc-name">${escapeHtml(def.name)}</span>
          <span class="npc-status tone-${status.tone}">${escapeHtml(statusText)}</span>
        </div>
        ${meterHtml}
        ${renderPartnershipHtml(reg, state, def.id)}
      </div>`;
    })
    .join('');
}
