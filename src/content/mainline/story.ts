import type { Condition, Effect, EventChoice } from '../../core/types';

const has = (key: string): Condition => ({ hasFlag: key });
const missing = (key: string): Condition => ({ not: has(key) });
const flag = (key: string, value: boolean | string = true): Effect => ({ type: 'setFlag', key, value });
const quest = (type: 'acceptQuest' | 'completeQuest', questId: string): Effect => ({ type, questId });
const dawn: Condition = { tidePhase: 'dawn' };
const started = has('roads_started');
const together: Condition = { all: [{ npcStatus: 'noah', equals: 'normal' }, { not: { npcRemoved: 'noah' } }, { isCompanion: 'noah' }] };
type Line = string | [string, Condition];

function scene(...lines: Line[]): Effect {
  return { type: 'emitLog', style: 'narrative', clearBefore: true, conditionalKeys: lines.map(line =>
    typeof line === 'string' ? { key: `ai_main.${line}` } : { key: `ai_main.${line[0]}`, condition: line[1] }) };
}

function beat(id: string, requires: Condition[], once: string, minutes: number, lines: Line[], done: Effect[] = []): EventChoice {
  const scheduled = requires.some(condition => 'npcAtLocation' in condition || 'tidePhase' in condition);
  const availability = requires.find(condition => 'npcAtLocation' in condition);
  return { id: `main_${id}`, labelKey: `ai_main.action.${id}`, echoLog: false, advancesStory: true,
    npcId: availability && 'npcAtLocation' in availability ? availability.npcAtLocation : undefined,
    ...(scheduled ? { showWhenLocked: true, visibleWhen: { all: [...requires.filter(condition => !('npcAtLocation' in condition || 'tidePhase' in condition)), missing(once)] } } : {}),
    condition: { all: [...requires, missing(once)] },
    effects: [{ type: 'advanceTime', minutes, ...(done.some(e => e.type === 'gotoNode') ? { exposure: { escorted: true, traveling: true } } : {}) }, scene(...lines)],
    afterTextEffects: [flag(once), ...done] };
}
function transport(id: string, requires: Condition[], nodeId: string, minutes: number): EventChoice {
  return { id: `main_${id}`, labelKey: `ai_main.action.${id}`, echoLog: false, advancesStory: true,
    visibleWhen: { all: [started, ...requires] }, showWhenLocked: true,
    condition: { all: [started, ...requires, dawn] },
    effects: [{ type: 'advanceTime', minutes, exposure: { escorted: true, traveling: true } }, scene('journey_1', 'journey_2')],
    afterTextEffects: [...(nodeId === 'qinghe_station' ? [flag('qinghe_arrived')] : []), { type: 'gotoNode', nodeId }] };
}

const byNode: Record<string, EventChoice[]> = {
  poplar_station: [
    beat('start_roads', [has('poplar_restored')], 'roads_started', 15,
      ['start_1', 'start_2', 'start_3', 'start_4'], [quest('acceptQuest', 'main_link_settlements')]),
    transport('poplar_to_qinghe', [], 'qinghe_station', 240),
  ],
  poplar_library: [
    beat('copy_roster', [started], 'roads_poplar_roster', 25, ['roster_1', 'roster_2', 'roster_3', 'roster_4']),
  ],
  qinghe_town: [
    beat('qinghe_report', [has('roads_poplar_roster')], 'roads_qinghe_report', 20,
      ['qinghe_1', 'qinghe_2', 'qinghe_3', ['qinghe_noah', together], 'qinghe_4']),
    beat('qinghe_handover', [has('outage_trial_done'), has('routes_poplar_handover')], 'routes_qinghe_handover', 30,
      ['qinghe_handover_1', 'qinghe_handover_2', 'qinghe_handover_3', ['handover_noah', together]]),
  ],
  qinghe_station: [
    beat('qinghe_lamps', [has('roads_qinghe_report')], 'roads_qinghe_lamps', 30,
      ['lamps_1', 'lamps_2', 'lamps_3', 'lamps_4']),
    transport('qinghe_to_oran', [has('roads_qinghe_lamps')], 'oran_station', 300),
  ],
  oran_station: [
    transport('oran_to_qinghe', [has('roads_reports_delivered')], 'qinghe_station', 300),
    beat('deliver_reports', [has('roads_qinghe_lamps')], 'roads_reports_delivered', 20,
      ['deliver_1', 'deliver_2', 'deliver_3', 'deliver_4'],
      [quest('completeQuest', 'main_link_settlements'), quest('acceptQuest', 'main_trace_outage')]),
    beat('hear_plan', [has('outage_model_tested')], 'outage_plan_heard', 10, ['plan_1', 'plan_2', 'plan_3', 'plan_4']),
    beat('reserve_lamps', [has('outage_plan_heard')], 'outage_plan_chosen', 45,
      ['reserve_1', 'reserve_2'], [flag('outage_priority', 'lamps'), flag('routes_backup_cache')]),
    beat('deliver_medicine', [has('outage_plan_heard')], 'outage_plan_chosen', 45,
      ['medicine_1', 'medicine_2'], [flag('outage_priority', 'medicine'), flag('routes_urgent_supplies')]),
    beat('trial_route', [has('outage_plan_chosen'), dawn], 'outage_trial_done', 180,
      ['trial_1', ['trial_lamps', has('routes_backup_cache')], ['trial_medicine', has('routes_urgent_supplies')], 'trial_2', 'trial_3', 'trial_4'],
      [quest('completeQuest', 'main_trace_outage'), quest('acceptQuest', 'main_reopen_routes'),
        { type: 'modifyStat', target: 'hunger', delta: 25 }, { type: 'modifyStat', target: 'thirst', delta: 25 },
        { type: 'gotoNode', nodeId: 'poplar_station' }]),
    beat('open_routes', [has('routes_poplar_handover'), has('routes_qinghe_handover')], 'routes_opened', 20,
      ['open_1', 'open_2', ['open_lamps', has('routes_backup_cache')], ['open_medicine', has('routes_urgent_supplies')], 'open_3']),
  ],
  magic_tower: [
    beat('tower_records', [has('roads_reports_delivered'), { npcAtLocation: 'horl', locationId: 'magic_tower' }], 'outage_tower_read', 20,
      ['tower_1', 'tower_2', 'tower_3', 'tower_4', ['tower_hidden', has('hidden_tower_record_done')]]),
  ],
  campus_lecture_hall: [
    beat('test_model', [has('outage_tower_read'), { npcAtLocation: 'horl', locationId: 'campus_lecture_hall' }], 'outage_model_tested', 30,
      ['model_1', 'model_2', 'model_3', 'model_4']),
    beat('term_report', [has('routes_opened'), { npcAtLocation: 'horl', locationId: 'campus_lecture_hall' }], 'routes_epilogue', 25,
      ['epilogue_1', 'epilogue_2', 'epilogue_3', ['epilogue_noah', together], 'epilogue_4', 'epilogue_5'],
      [quest('completeQuest', 'main_reopen_routes')]),
  ],
  poplar_academy: [
    beat('poplar_handover', [has('outage_trial_done')], 'routes_poplar_handover', 30,
      ['poplar_handover_1', 'poplar_handover_2', 'poplar_handover_3', 'poplar_handover_4']),
  ],
};

export function mainlineChoices(nodeId: string): EventChoice[] {
  const choices = [...(byNode[nodeId] ?? [])];
  if (nodeId === 'oran_station') choices.push({
    id: 'main_collect_aid', labelKey: 'ai_main.action.collect_aid', echoLog: false,
    visibleWhen: { all: [has('routes_opened'), has('routes_urgent_supplies')] }, showWhenLocked: true,
    condition: { all: [has('routes_opened'), has('routes_urgent_supplies'), { dayLimitReady: 'routes_aid_day' }] },
    effects: [{ type: 'advanceTime', minutes: 5 }, scene('aid_1')],
    afterTextEffects: [flag('routes_aid_day', '__day__'), { type: 'addItem', itemId: 'bandage', count: 1 }, { type: 'addItem', itemId: 'fog_cure', count: 1 }],
  });
  if (nodeId === 'magic_tower' || nodeId === 'campus_lecture_hall') choices.push({
    id: 'main_wait_teacher', labelKey: 'ai_main.action.wait_teacher', echoLog: false,
    condition: { all: [has('roads_reports_delivered'), missing('routes_epilogue'),
      { not: { npcAtLocation: 'horl', locationId: nodeId } }] },
    effects: [{ type: 'advanceTime', minutes: 30 }],
  });
  return choices;
}
