import type { GameEngine } from '../core/GameEngine';
import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { evaluateCondition, explainCondition } from '../core/ConditionEvaluator';
import { regionMetaById } from '../core/systems/config';
import { buildWorldMapGraph, isFreeWorldMap, type WorldMapNodeView } from '../core/systems/worldMap';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import { iconMarkup } from './components/Icon';

type LocAction = 'current' | 'travel' | 'pathfind' | 'survey' | 'placeholder' | 'locked';
type LocGroupKey = 'inner' | 'outer' | 'exile' | 'other';

interface LocationRow {
  nameHtml: string;
  infoHtml: string;
  infoTone: 'safe' | 'locked' | 'muted' | 'current' | 'rumored';
  action: LocAction;
  target?: string;
  current?: boolean;
  safe?: boolean;
  objective?: string;
  noteHtml?: string;
  title?: string;
}

function renderLocationRow(row: LocationRow): string {
  const clickable = row.action !== 'current' && row.action !== 'locked';
  const tag = clickable ? 'button' : 'div';
  const classes = ['loc-row'];
  if (row.current) classes.push('is-current');
  if (row.safe) classes.push('is-sheltered');
  if (row.objective) classes.push('has-objective');
  if (row.action === 'survey') classes.push('is-survey');
  if (row.action === 'locked') classes.push('is-locked');
  if (row.action === 'placeholder') classes.push('is-placeholder');
  if (clickable) classes.push('is-travel');
  if (row.noteHtml) classes.push('has-note');

  let attrs = '';
  if (clickable && row.target) {
    const attr = row.action === 'survey' ? 'site' : row.action === 'placeholder' ? 'placeholder' : 'node';
    attrs += ` type="button" data-loc-action="${row.action}" data-loc-${attr}="${escapeHtml(row.target)}"`;
  } else if (row.action === 'locked') {
    attrs += ' aria-disabled="true"';
  }
  if (row.current) attrs += ' aria-current="true"';
  if (row.title) attrs += ` title="${escapeHtml(row.title)}"`;

  const noteHtml = row.noteHtml ? `<span class="loc-note">${row.noteHtml}</span>` : '';
  return `<${tag} class="${classes.join(' ')}"${attrs}><span class="loc-main"><span class="loc-head"><span class="loc-name">${row.nameHtml}</span><span class="loc-info is-${row.infoTone}">${row.infoHtml}</span></span>${noteHtml}</span></${tag}>`;
}

function mapRow(reg: ContentRegistry, state: GameState, site: WorldMapNodeView, currentName?: string): LocationRow {
  const survey = site.action === 'survey';
  const action: LocAction = survey ? 'survey' : site.isCurrent ? 'current' : site.lockReason ? 'locked' : 'pathfind';
  const name = currentName ?? site.label;
  const info = survey ? reg.t('worldMap.survey')
    : site.isCurrent ? reg.t('ui.hud.loc_current')
    : site.lockReason ?? reg.t('explore.deck.explore_minutes', { minutes: site.travelMinutes });
  const notes: string[] = [];
  if (site.objective) notes.push(escapeHtml(reg.t('worldMap.objective', { title: site.objective })));
  if (site.safe) notes.push(escapeHtml(reg.t('worldMap.sheltered')));

  const intel = state.regionIntel?.[site.regionId ?? site.id];
  const meta = site.regionId ? regionMetaById(site.regionId) : undefined;
  if (action === 'pathfind' && intel?.intelLevel === 'rumored') {
    const fog = intel.rumoredFog === 'high' ? 'high' : intel.rumoredFog === 'mid' ? 'mid' : 'low';
    notes.push(escapeHtml(reg.t(`explore.intel.rumored_fog_${fog}`)));
    if (intel.noteKey) notes.push(renderInlineRichHtml(reg, reg.t(intel.noteKey), false));
  } else if (action === 'pathfind' && site.exploration !== null) {
    notes.push(`${site.exploration}%`);
    if (meta && site.exploration >= 25) notes.push(renderInlineRichHtml(reg, site.safe ? meta.findings : `${meta.findings} · ${meta.risk}`, false));
  }
  return {
    nameHtml: escapeHtml(name),
    infoHtml: escapeHtml(info),
    infoTone: site.lockReason ? 'locked' : site.isCurrent ? 'current' : intel?.intelLevel === 'rumored' ? 'rumored' : 'safe',
    action,
    target: survey ? site.id : site.nodeId,
    current: site.isCurrent,
    safe: site.safe,
    objective: site.objective,
    noteHtml: notes.join(' · '),
    title: [name, info, site.objective, meta?.risk].filter(Boolean).join(' · '),
  };
}

/** 序章按节点实际开放的出口演出；觉醒抉择等未绑定目标的说明行不可点击。 */
function storyRows(engine: GameEngine, state: GameState): LocationRow[] {
  const reg = engine.reg;
  const node = engine.currentNode();
  const placeholders = new Set(engine.placeholderExits(node));
  const exits = new Set(engine.travelableExits(node));
  const rows: LocationRow[] = [];
  for (const ex of node.world?.exits ?? []) {
    const label = reg.t(ex.labelKey);
    const nameHtml = ex.richLabelKey ? renderInlineRichHtml(reg, reg.t(ex.richLabelKey), false) : escapeHtml(label);
    if (ex.placeholderKey && placeholders.has(ex)) {
      rows.push({
        nameHtml,
        infoHtml: escapeHtml(reg.t('ui.hud.loc_placeholder')),
        infoTone: 'muted',
        action: 'placeholder',
        target: ex.placeholderKey,
        title: reg.t(ex.placeholderKey),
      });
    } else if (ex.targetNodeId && exits.has(ex)) {
      rows.push({
        nameHtml,
        infoHtml: iconMarkup({ name: 'arrow-right', size: 12 }),
        infoTone: 'muted',
        action: 'travel',
        target: ex.targetNodeId,
        title: label,
      });
    } else {
      let reason: string | null = null;
      if (ex.lockedLabelKey) reason = reg.t(ex.lockedLabelKey);
      else if (ex.statusKey && ex.statusKey !== 'world.exitStatus.open') reason = reg.t(ex.statusKey);
      else if (ex.condition && !evaluateCondition(ex.condition, { state, reg })) {
        reason = explainCondition(ex.condition, state, reg);
      }
      rows.push({
        nameHtml,
        infoHtml: escapeHtml(reason ?? reg.t('ui.hud.loc_locked')),
        infoTone: 'locked',
        action: 'locked',
        title: label,
      });
    }
  }
  return rows;
}

/** 右栏和手机共用地图的准入、耗时与标记。304 等剧情选项仍从原行动区选择。 */
export function renderLocationDirectoryHtml(engine: GameEngine, state: GameState = engine.store.getState()): string {
  const reg = engine.reg;
  const node = engine.currentNode();
  const currentName = reg.t(node.world?.locationKey ?? node.titleKey);
  let current: LocationRow = {
    nameHtml: escapeHtml(currentName),
    infoHtml: escapeHtml(reg.t('ui.hud.loc_current')),
    infoTone: 'current',
    current: true,
    action: 'current',
  };
  const groups: Record<LocGroupKey, LocationRow[]> = { inner: [], outer: [], exile: [], other: [] };
  if (isFreeWorldMap(state)) {
    const graph = buildWorldMapGraph(engine, state);
    for (const site of graph.nodes) {
      if (site.isCurrent) {
        current = mapRow(reg, state, site, currentName);
        continue;
      }
      if (site.action !== 'pathfind' && site.action !== 'survey' && !site.lockReason) continue;
      const group = site.group === 'dorm' ? 'inner' : site.group === 'exile' ? 'exile' : 'outer';
      groups[group].push(mapRow(reg, state, site));
    }
  } else if (!state.combat && !state.exploreDeckV2 && !state.pendingChoiceText && !state.practice && !node.mapChoicesOnly) {
    groups.other = storyRows(engine, state);
  }
  const parts = [renderLocationRow(current)];
  const groupDefs: Array<{ key: LocGroupKey; captionKey?: string }> = [
    { key: 'inner', captionKey: 'ui.hud.loc_group_inner' },
    { key: 'outer', captionKey: 'ui.hud.loc_group_outer' },
    { key: 'exile', captionKey: 'worldMap.group_exile' },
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

export function bindLocationDirectory(host: HTMLElement, engine: GameEngine, onNavigate?: () => void): void {
  host.querySelectorAll<HTMLButtonElement>('button[data-loc-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const state = engine.store.getState();
      if (state.combat || state.exploreDeckV2 || state.pendingChoiceText || engine.currentNode().mapChoicesOnly) return;
      const { locAction, locSite, locNode, locPlaceholder } = btn.dataset;
      let result: unknown;
      if (state.practice) {
        if (locAction !== 'survey' || !locSite || !buildWorldMapGraph(engine).nodes.some((n) => n.id === locSite && n.action === 'survey')) return;
        result = engine.dispatch({ type: 'PRACTICE_INPUT', input: `site:${locSite}`, waitForText: true });
      } else if (isFreeWorldMap(state)) {
        if (locAction !== 'pathfind' || !locNode) return;
        result = engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: locNode });
      } else if (locAction === 'travel' && locNode) {
        result = engine.dispatch({ type: 'TRAVEL', nodeId: locNode });
      } else if (locAction === 'placeholder' && locPlaceholder) {
        result = engine.dispatch({ type: 'PLACEHOLDER_EXIT', placeholderKey: locPlaceholder });
      } else {
        return;
      }
      if (result !== false) onNavigate?.();
    });
  });
}
