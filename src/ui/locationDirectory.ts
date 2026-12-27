import type { GameEngine } from '../core/GameEngine';
import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { evaluateCondition, explainCondition } from '../core/ConditionEvaluator';
import { REGIONS_META, regionMetaByNodeId, type RegionMetaDef } from '../core/systems/config';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import { iconMarkup } from './components/Icon';

type LocAction = 'current' | 'travel' | 'region' | 'placeholder' | 'locked';
type LocTone = 'safe' | 'polluted' | 'locked' | 'muted' | 'current' | 'rumored';
type LocGroupKey = 'inner' | 'outer' | 'other';

interface LocationRow {
  nameHtml: string;
  infoHtml: string;
  infoTone: LocTone;
  barTone: LocTone;
  action: LocAction;
  targetNodeId?: string;
  regionId?: string;
  placeholderKey?: string;
  noteHtml?: string;
  title?: string;
}

interface RegionIntelView {
  info: string;
  tone: LocTone;
  note?: string;
}

function regionIntelView(reg: ContentRegistry, state: GameState, regionId: string): RegionIntelView {
  const intel = state.regionIntel?.[regionId];
  if (!intel || intel.intelLevel === 'unknown') {
    return { info: reg.t('ui.hud.loc_unexplored'), tone: 'muted' };
  }
  if (intel.intelLevel === 'rumored') {
    const fog = intel.rumoredFog === 'high' ? 'high' : intel.rumoredFog === 'mid' ? 'mid' : 'low';
    return {
      info: reg.t(`explore.intel.rumored_fog_${fog}`),
      tone: 'rumored',
      note: intel.noteKey ? reg.t(intel.noteKey) : undefined,
    };
  }
  const pct = Math.max(0, Math.min(100, Math.round(intel.exploration ?? 0)));
  return { info: `${pct}%`, tone: 'safe' };
}

function regionMetaByLabelKey(reg: ContentRegistry, labelKey: string): RegionMetaDef | undefined {
  for (const meta of REGIONS_META) {
    const def = reg.nodes.tryGet(meta.nodeId);
    if (def?.titleKey === labelKey) return meta;
  }
  return undefined;
}

function renderLocationRow(row: LocationRow): string {
  const clickable = row.action === 'travel' || row.action === 'region' || row.action === 'placeholder';
  const tag = clickable ? 'button' : 'div';
  const classes = ['loc-row'];
  if (row.action === 'current') classes.push('is-current');
  if (row.action === 'locked') classes.push('is-locked');
  if (row.action === 'placeholder') classes.push('is-placeholder');
  if (clickable) classes.push('is-travel');
  if (row.noteHtml) classes.push('has-note');

  let attrs = '';
  if (clickable) {
    attrs += ' type="button"';
    if (row.action === 'travel' && row.targetNodeId) {
      attrs += ` data-loc-action="travel" data-loc-node="${escapeHtml(row.targetNodeId)}"`;
    } else if (row.action === 'region' && row.regionId) {
      attrs += ` data-loc-action="region" data-loc-region="${escapeHtml(row.regionId)}"`;
    } else if (row.action === 'placeholder' && row.placeholderKey) {
      attrs += ` data-loc-action="placeholder" data-loc-placeholder="${escapeHtml(row.placeholderKey)}"`;
    }
  } else if (row.action === 'locked') {
    attrs += ' aria-disabled="true"';
  } else if (row.action === 'current') {
    attrs += ' aria-current="true"';
  }
  if (row.title) attrs += ` title="${escapeHtml(row.title)}"`;

  const noteHtml = row.noteHtml ? `<span class="loc-note">${row.noteHtml}</span>` : '';
  return `<${tag} class="${classes.join(' ')}"${attrs}><span class="loc-bar is-${row.barTone}" aria-hidden="true"></span><span class="loc-main"><span class="loc-head"><span class="loc-name">${row.nameHtml}</span><span class="loc-info is-${row.infoTone}">${row.infoHtml}</span></span>${noteHtml}</span></${tag}>`;
}

/**
 * 右栏 / 移动端区域页签共用的地点目录 HTML。
 * 结构：当前地点置顶 → 楼内分区 / 校园周边（按目标节点元数据分组）→ 其余周边。
 * 每个目的地只保留一个信息位：已探索显示探索度，传闻显示雾情与备注，未探索显示「未探索」，锁定显示原因。
 */
export function renderLocationDirectoryHtml(engine: GameEngine, state: GameState = engine.store.getState()): string {
  const reg = engine.reg;
  const node = engine.currentNode();
  const w = node.world;
  const groups: Record<LocGroupKey, LocationRow[]> = { inner: [], outer: [], other: [] };
  const seenNodes = new Set<string>([node.id]);
  const seenRegions = new Set<string>();
  const placeholderSet = new Set(engine.placeholderExits(node));
  const travelableSet = new Set(engine.travelableExits(node));

  for (const ex of w?.exits ?? []) {
    const target = ex.targetNodeId;
    if (target && seenNodes.has(target)) continue;
    const meta = target ? regionMetaByNodeId(target) : regionMetaByLabelKey(reg, ex.labelKey);
    const label = reg.t(ex.labelKey);
    const nameHtml = ex.richLabelKey ? renderInlineRichHtml(reg, reg.t(ex.richLabelKey), false) : escapeHtml(label);
    const groupKey: LocGroupKey = meta
      ? meta.indoor
        ? 'inner'
        : 'outer'
      : target === 'dorm_hub' || target === 'dorm_hall'
        ? 'inner'
        : 'other';
    const barTone: LocTone = meta ? (meta.indoor ? 'safe' : 'polluted') : groupKey === 'inner' ? 'safe' : 'muted';

    if (placeholderSet.has(ex)) {
      if (!ex.placeholderKey) continue;
      groups[groupKey].push({
        nameHtml,
        infoHtml: escapeHtml(reg.t('ui.hud.loc_placeholder')),
        infoTone: 'muted',
        barTone: 'muted',
        action: 'placeholder',
        placeholderKey: ex.placeholderKey,
        title: reg.t(ex.placeholderKey),
      });
      continue;
    }

    if (travelableSet.has(ex) && target) {
      seenNodes.add(target);
      if (meta) seenRegions.add(meta.id);
      const view = meta ? regionIntelView(reg, state, meta.id) : null;
      groups[groupKey].push({
        nameHtml,
        infoHtml: view ? escapeHtml(view.info) : iconMarkup({ name: 'arrow-right', size: 12 }),
        infoTone: view ? view.tone : 'muted',
        barTone,
        action: 'travel',
        targetNodeId: target,
        noteHtml: view?.note ? renderInlineRichHtml(reg, view.note, false) : undefined,
        title: meta?.risk ?? label,
      });
      continue;
    }

    let reason: string | null = null;
    const requiredItemId = meta?.requiredItemId;
    if (ex.lockedLabelKey) reason = reg.t(ex.lockedLabelKey);
    else if (ex.statusKey && ex.statusKey !== 'world.exitStatus.open') reason = reg.t(ex.statusKey);
    else if (ex.condition && !evaluateCondition(ex.condition, { state, reg })) {
      reason = explainCondition(ex.condition, state, reg);
    } else if (requiredItemId && (state.inventory[requiredItemId] ?? 0) <= 0) {
      const itemName = reg.items.has(requiredItemId) ? reg.t(reg.items.get(requiredItemId).nameKey) : requiredItemId;
      reason = reg.t('ui.hud.loc_need_item', { name: itemName });
    }
    groups[groupKey].push({
      nameHtml,
      infoHtml: escapeHtml(reason ?? reg.t('ui.hud.loc_locked')),
      infoTone: 'locked',
      barTone: 'locked',
      action: 'locked',
      title: label,
    });
  }

  // 宿舍楼大厅：把 6 个楼内探索分区并入「楼内分区」分组，不再占用中栏选项。
  if (node.id === 'dorm_hall' && (state.evacStep ?? 0) < 4) {
    for (const meta of REGIONS_META.filter((m) => m.listedInHall)) {
      if (seenRegions.has(meta.id) || seenNodes.has(meta.nodeId)) continue;
      const nodeDef = reg.nodes.tryGet(meta.nodeId);
      const name = nodeDef ? reg.t(nodeDef.titleKey) : meta.name;
      const req = meta.requiredItemId;
      if (req && (state.inventory[req] ?? 0) <= 0) {
        const itemName = reg.items.has(req) ? reg.t(reg.items.get(req).nameKey) : req;
        groups.inner.push({
          nameHtml: escapeHtml(name),
          infoHtml: escapeHtml(reg.t('ui.hud.loc_need_item', { name: itemName })),
          infoTone: 'locked',
          barTone: 'locked',
          action: 'locked',
          title: `${name} · ${meta.risk}`,
        });
        continue;
      }
      const view = regionIntelView(reg, state, meta.id);
      groups.inner.push({
        nameHtml: escapeHtml(name),
        infoHtml: escapeHtml(view.info),
        infoTone: view.tone,
        barTone: meta.indoor ? 'safe' : 'polluted',
        action: 'region',
        regionId: meta.id,
        noteHtml: view.note ? renderInlineRichHtml(reg, view.note, false) : undefined,
        title: `${name} · ${meta.risk}`,
      });
    }
  }

  const currentName = w ? reg.t(w.locationKey) : reg.t(node.titleKey);
  const parts: string[] = [
    renderLocationRow({
      nameHtml: escapeHtml(currentName),
      infoHtml: escapeHtml(reg.t('ui.hud.loc_current')),
      infoTone: 'current',
      barTone: 'current',
      action: 'current',
    }),
  ];

  const groupDefs: Array<{ key: LocGroupKey; captionKey?: string }> = [
    { key: 'inner', captionKey: 'ui.hud.loc_group_inner' },
    { key: 'outer', captionKey: 'ui.hud.loc_group_outer' },
    { key: 'other' },
  ];
  for (const def of groupDefs) {
    const rows = groups[def.key];
    if (rows.length === 0) continue;
    const caption = def.captionKey
      ? `<div class="loc-group-caption"><span>${escapeHtml(reg.t(def.captionKey))}</span><span class="loc-group-rule" aria-hidden="true"></span></div>`
      : '';
    parts.push(`<div class="loc-group" data-loc-group="${def.key}">${caption}${rows.map(renderLocationRow).join('')}</div>`);
  }
  return parts.join('');
}

/** 为地点目录中的可点击行绑定导航行为（TRAVEL / OPEN_EXPLORE_REGION / PLACEHOLDER_EXIT）。 */
export function bindLocationDirectory(host: HTMLElement, engine: GameEngine, onNavigate?: () => void): void {
  host.querySelectorAll<HTMLButtonElement>('button[data-loc-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.locAction;
      if (action === 'travel' && btn.dataset.locNode) {
        engine.dispatch({ type: 'TRAVEL', nodeId: btn.dataset.locNode });
      } else if (action === 'region' && btn.dataset.locRegion) {
        engine.dispatch({ type: 'OPEN_EXPLORE_REGION', regionId: btn.dataset.locRegion });
      } else if (action === 'placeholder' && btn.dataset.locPlaceholder) {
        engine.dispatch({ type: 'PLACEHOLDER_EXIT', placeholderKey: btn.dataset.locPlaceholder });
      } else {
        return;
      }
      onNavigate?.();
    });
  });
}
