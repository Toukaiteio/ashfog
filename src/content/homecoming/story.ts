import type { Condition, Effect, EventChoice, EventNode } from '../../core/types';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_NODES } from '../exploreMaps/maps/unifiedWorld';

const has = (key: string): Condition => ({ hasFlag: key });
const missing = (key: string): Condition => ({ not: has(key) });
const flag = (key: string, value = true): Effect => ({ type: 'setFlag', key, value });
const met = (npcId: string): Effect[] => [{ type: 'setNpcMet', npcId, met: true }, { type: 'unlockGlossary', entryId: `npc:${npcId}` }];
const travelNoah = has('homecoming_noah_travelling');
const noahCanTravel: Condition = { all: [has('noah_awake'), { npcStatus: 'noah', equals: 'normal' }, { not: { npcRemoved: 'noah' } }] };
const daytime: Condition = { tidePhase: 'dawn' };
const noahClose: Condition = { npcAttitude: 'noah', op: 'gte', value: 60 };
type Line = string | [string, Condition];

function scene(...lines: Line[]): Effect {
  return { type: 'emitLog', style: 'narrative', clearBefore: true,
    conditionalKeys: lines.map(line => typeof line === 'string'
      ? { key: `ai_homecoming.${line}` } : { key: `ai_homecoming.${line[0]}`, condition: line[1] }) };
}

interface Beat {
  requires?: Condition[];
  once?: string;
  minutes?: number;
  lines: Line[];
  effects?: Effect[];
  npcId?: string;
  present?: string;
  materials?: Record<string, number>;
  conditionalEffects?: EventChoice['conditionalEffects'];
  spellId?: string;
  mana?: number;
}

function beat(id: string, def: Beat): EventChoice {
  const requires = [...(def.requires ?? [])];
  if (def.once) requires.push(missing(def.once));
  if (def.spellId) requires.push({ knowsSpell: def.spellId });
  if (def.npcId && def.present) requires.push({ npcAtLocation: def.npcId, locationId: def.present });
  const costs: Effect[] = [];
  for (const [itemId, count] of Object.entries(def.materials ?? {})) {
    requires.push({ hasItem: itemId, count });
    costs.push({ type: 'removeItem', itemId, count });
  }
  return { id: `hc_${id}`, labelKey: `ai_homecoming.action.${id}`, echoLog: false, advancesStory: !!def.once,
    npcId: def.npcId, condition: { all: requires }, showWhenLocked: !!def.materials,
    spellId: def.spellId, manaCost: def.mana,
    effects: [...costs, { type: 'advanceTime', minutes: def.minutes ?? 10, ...(def.effects?.some(e => e.type === 'gotoNode') ? { exposure: { escorted: true, traveling: true } } : {}) }, scene(...def.lines)],
    afterTextEffects: [...(def.once ? [flag(def.once)] : []), ...(def.effects ?? []),
      ...(def.spellId ? [{ type: 'practiceSpell' as const, spellId: def.spellId }] : [])],
    conditionalEffects: def.conditionalEffects };
}

const departHours: Condition = { tidePhase: 'dawn' };
const byNode: Record<string, EventChoice[]> = {
  oran_south_gate: [
    beat('plan', { requires: [has('campus_restored')], once: 'homecoming_planned', minutes: 15,
      lines: ['plan_1', 'plan_2', 'plan_3', 'plan_4', 'plan_5', 'plan_6'],
      effects: [{ type: 'acceptQuest', questId: 'main_return_home' }] }),
    beat('depart', { requires: [has('homecoming_planned'), missing('homecoming_departed'), departHours], once: 'homecoming_departed',
      lines: ['depart_1', ['depart_noah_1', noahCanTravel], ['depart_noah_2', noahCanTravel], ['depart_alone', { not: noahCanTravel }], 'depart_2', 'depart_3'],
      conditionalEffects: [{ condition: noahCanTravel, effects: [flag('homecoming_noah_travelling'), flag('noah_helping_ailin', false), { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }] }],
      effects: [...['lina', 'ailin', 'mira', 'rowan'].map((npcId): Effect => ({ type: 'setNpcCompanion', npcId, isCompanion: false })),
        { type: 'addItem', itemId: 'rations', count: 2 }, { type: 'addItem', itemId: 'clean_water', count: 2 }, { type: 'gotoNode', nodeId: 'oran_avenue' }] }),
  ],
  campus_lecture_hall: [
    beat('meet_mira', { requires: [has('campus_relay')], once: 'mira_known', npcId: 'mira', present: 'campus_lecture_hall',
      lines: ['mira_1', 'mira_2', 'mira_3'], effects: [...met('mira')] }),
    beat('mira_chat', { requires: [has('mira_known'), { dayLimitReady: 'mira_chat' }], npcId: 'mira', present: 'campus_lecture_hall',
      lines: ['mira_chat_1', 'mira_chat_2'], effects: [{ type: 'setFlag', key: 'mira_chat', value: '__day__' }] }),
  ],
  region_clinic_wing: [
    beat('meet_rowan', { requires: [has('campus_brew')], once: 'rowan_known', npcId: 'rowan', present: 'region_clinic_wing',
      lines: ['rowan_1', 'rowan_2', 'rowan_3'], effects: [...met('rowan')] }),
    beat('rowan_chat', { requires: [has('rowan_known'), { dayLimitReady: 'rowan_chat' }], npcId: 'rowan', present: 'region_clinic_wing',
      lines: ['rowan_chat_1', 'rowan_chat_2'], effects: [{ type: 'setFlag', key: 'rowan_chat', value: '__day__' }] }),
  ],
  oran_station: [
    beat('take_road', { requires: [has('homecoming_departed'), missing('homecoming_arrived'), daytime], once: 'homecoming_road_taken', minutes: 180,
      lines: ['road_1', 'road_2', ['road_noah', travelNoah], 'road_3', 'road_4'],
      effects: [{ type: 'modifyStat', target: 'hunger', delta: 15 }, { type: 'modifyStat', target: 'thirst', delta: 15 }, { type: 'gotoNode', nodeId: 'homeward_crossroads' }] }),
    beat('city_to_poplar', { requires: [has('homecoming_arrived'), daytime], minutes: 300,
      lines: ['return_town_1', 'return_town_2'], effects: [{ type: 'gotoNode', nodeId: 'poplar_station' }] }),
  ],
  homeward_crossroads: [
    beat('part_noah', { requires: [travelNoah, { not: noahClose }], once: 'noah_homeward', npcId: 'noah', minutes: 120,
      lines: ['part_1', 'part_2', 'part_3', 'part_4', 'part_5', 'part_6', 'part_7', 'arrive_1', 'arrive_2'],
      effects: [flag('homecoming_noah_travelling', false), { type: 'setNpcCompanion', npcId: 'noah', isCompanion: false },
        flag('homecoming_arrived'), { type: 'gotoNode', nodeId: 'poplar_station' }] }),
    beat('part_noah_close', { requires: [travelNoah, noahClose], npcId: 'noah', minutes: 5,
      lines: ['part_1', 'part_2', 'part_3', 'part_4', 'part_5', 'part_6'],
      effects: [{ type: 'gotoNode', nodeId: 'homeward_noah_choice' }] }),
    beat('continue_alone', { requires: [{ not: travelNoah }], once: 'homecoming_arrived', minutes: 120,
      lines: ['part_alone_1', 'part_alone_2', 'arrive_1', 'arrive_2'], effects: [{ type: 'gotoNode', nodeId: 'poplar_station' }] }),
  ],
  poplar_home: [
    beat('reunion', { requires: [has('homecoming_arrived')], once: 'family_reunited', minutes: 30,
      lines: ['family_1', 'family_2', 'family_3', 'family_4', 'family_5', 'family_6', 'family_7', 'family_8'],
      effects: [...met('mother'), ...met('father'), { type: 'completeQuest', questId: 'main_return_home' }, { type: 'acceptQuest', questId: 'main_restore_poplar' },
        { type: 'modifyStat', target: 'hunger', delta: 25 }, { type: 'modifyStat', target: 'thirst', delta: 25 }] }),
    beat('mother', { requires: [has('family_reunited'), { dayLimitReady: 'home_mother' }], npcId: 'mother', present: 'poplar_home',
      lines: ['mother_1', 'mother_2', 'mother_3'], effects: [{ type: 'setFlag', key: 'home_mother', value: '__day__' }] }),
    beat('father', { requires: [has('family_reunited'), { dayLimitReady: 'home_father' }], npcId: 'father', present: 'poplar_home',
      lines: ['father_1', 'father_2', 'father_3'], effects: [{ type: 'setFlag', key: 'home_father', value: '__day__' }] }),
    beat('home_meal', { requires: [has('family_reunited'), { dayLimitReady: 'home_meal' }], minutes: 30,
      lines: ['home_meal'], effects: [{ type: 'setFlag', key: 'home_meal', value: '__day__' }, { type: 'modifyStat', target: 'hunger', delta: 35 }, { type: 'modifyStat', target: 'thirst', delta: 35 }, { type: 'modifyStat', target: 'nutrition', delta: 15 }] }),
    { id: 'hc_home_sleep', labelKey: 'ai_homecoming.action.home_sleep', echoLog: false, condition: has('family_reunited'),
      effects: [scene('home_sleep'), { type: 'sleepUntilMorning' }] },
    beat('tell_family', { requires: [has('poplar_restored'), { npcAtLocation: 'mother', locationId: 'poplar_home' }, { npcAtLocation: 'father', locationId: 'poplar_home' }], once: 'homecoming_family_report',
      lines: ['tell_family_1', 'tell_family_2', 'tell_family_3', ['tell_family_noah', has('noah_homeward')]] }),
  ],
  poplar_library: [
    beat('register', { requires: [has('family_reunited')], once: 'poplar_register_read', npcId: 'selma', present: 'poplar_library', minutes: 20,
      lines: ['register_1', 'register_2', 'register_3', 'register_4', 'register_5', 'register_6'], effects: [...met('selma')] }),
    beat('selma', { requires: [has('poplar_register_read'), { dayLimitReady: 'selma_chat' }], npcId: 'selma', present: 'poplar_library',
      lines: ['selma_1', 'selma_2'], effects: [{ type: 'setFlag', key: 'selma_chat', value: '__day__' }] }),
  ],
  poplar_well: [
    beat('trace', { requires: [has('poplar_register_read')], once: 'poplar_fault_traced', minutes: 25, spellId: 'glimmer_scout', mana: 6,
      lines: ['trace_1', 'trace_2', 'trace_3', 'trace_4', 'trace_5'] }),
    beat('isolate', { requires: [has('poplar_fault_traced'), has('poplar_shelter_ready')], once: 'poplar_branch_isolated', minutes: 25,
      lines: ['isolate_1', 'isolate_2', 'isolate_3', 'isolate_4', 'isolate_5'] }),
  ],
  poplar_market: [
    beat('shelter', { requires: [has('poplar_fault_traced')], once: 'poplar_shelter_ready', minutes: 30, spellId: 'channel', mana: 8,
      lines: ['shelter_1', 'shelter_2', 'shelter_3', 'shelter_4', 'shelter_5'], materials: { stone_shard: 2, mat_wire: 1 } }),
    beat('town_supplies', { requires: [has('family_reunited'), { dayLimitReady: 'town_supplies' }], minutes: 15,
      lines: ['town_supplies'], effects: [{ type: 'setFlag', key: 'town_supplies', value: '__day__' }, { type: 'addItem', itemId: 'stone_shard', count: 2 }, { type: 'addItem', itemId: 'mat_wire', count: 1 }] }),
    beat('town_water', { requires: [has('poplar_restored'), { dayLimitReady: 'town_water' }], minutes: 10,
      lines: ['town_water'], effects: [{ type: 'setFlag', key: 'town_water', value: '__day__' }, { type: 'addItem', itemId: 'clean_water', count: 2 }] }),
  ],
  poplar_academy: [
    beat('restore', { requires: [has('poplar_branch_isolated')], once: 'poplar_restored', minutes: 40, spellId: 'channel', mana: 8,
      lines: ['restore_1', 'restore_2', 'restore_3', 'restore_4', 'restore_5', 'restore_6', 'restore_7', ['restore_noah', has('noah_homeward')]],
      conditionalEffects: [{ condition: has('noah_homeward'), effects: [{ type: 'acceptQuest', questId: 'npc_visit_noah' }] }],
      effects: [{ type: 'completeQuest', questId: 'main_restore_poplar' }] }),
  ],
  poplar_station: [
    beat('return_school', { requires: [has('family_reunited'), daytime], minutes: 300,
      lines: ['return_school_1', 'return_school_2'], effects: [{ type: 'gotoNode', nodeId: 'oran_station' }] }),
    beat('visit_noah', { requires: [has('poplar_restored'), has('noah_homeward'), daytime, { not: { npcRemoved: 'noah' } }], minutes: 240,
      lines: ['visit_1', 'visit_2', 'visit_3', 'visit_4'], effects: [flag('qinghe_arrived'), { type: 'gotoNode', nodeId: 'qinghe_station' }] }),
  ],
  qinghe_town: [
    beat('reunite_noah', { requires: [has('noah_homeward')], once: 'noah_reunited', npcId: 'noah', present: 'qinghe_town', minutes: 30,
      lines: ['noah_1', 'noah_2', 'noah_3', 'noah_4', 'noah_5', 'noah_6', 'noah_7'],
      effects: [flag('noah_visit_home_done'), { type: 'completeQuest', questId: 'npc_visit_noah' }, { type: 'modifyNpcAttitude', npcId: 'noah', delta: 5, source: 'homecoming_reunion' }] }),
    beat('invite_noah', { requires: [has('noah_reunited'), missing('noah_rejoined')], once: 'noah_rejoined', npcId: 'noah', present: 'qinghe_town',
      lines: ['invite_1', 'invite_2', 'invite_3'], effects: [{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }] }),
    beat('noah_stay', { requires: [has('noah_reunited'), missing('noah_rejoined')], once: 'noah_stay_talked', npcId: 'noah', present: 'qinghe_town',
      lines: ['stay_1', 'stay_2'] }),
  ],
  qinghe_station: [
    beat('back_poplar', { requires: [has('qinghe_arrived'), daytime], minutes: 240,
      lines: ['back_poplar_1', 'back_poplar_2'], effects: [{ type: 'gotoNode', nodeId: 'poplar_station' }] }),
  ],
};

byNode.region_shed_yard = [beat('mira_chat', {
  requires: [has('mira_known'), { dayLimitReady: 'mira_chat' }], npcId: 'mira', present: 'region_shed_yard',
  lines: ['mira_chat_1', 'mira_chat_2'], effects: [{ type: 'setFlag', key: 'mira_chat', value: '__day__' }],
})];
byNode.oran_south_gate.push(beat('rowan_chat', {
  requires: [has('rowan_known'), { dayLimitReady: 'rowan_chat' }], npcId: 'rowan', present: 'oran_south_gate',
  lines: ['rowan_chat_1', 'rowan_chat_2'], effects: [{ type: 'setFlag', key: 'rowan_chat', value: '__day__' }],
}));

/** 新的作息在修复后接管日常服务；已开始的多段对话仍可正常读完。 */
export function homecomingNpcAvailability(nodeId: string, choice: EventChoice): EventChoice {
  if (nodeId !== 'dorm_hall') return choice;
  const npcId = ({ hall_talk_horl: 'horl', hall_talk_vera: 'vera', hall_talk_lina: 'lina' } as Record<string, string>)[choice.id]
    ?? (['horl', 'vera', 'lina'].includes(choice.npcId ?? '') ? choice.npcId : undefined);
  if (!npcId || choice.id.includes('_intro_') || choice.id === 'lina_away_caring' || choice.id === 'lina_passing_care') return choice;
  return { ...choice, condition: { all: [
    ...(choice.condition ? [choice.condition] : []),
    { any: [missing('campus_restored'), { npcAtLocation: npcId, locationId: 'dorm_hall' }] },
  ] } };
}

export function homecomingChoices(nodeId: string): EventChoice[] {
  return byNode[nodeId] ?? [];
}

const locations = [
  ['oran_avenue', 'oran_avenue', 'oran_campus'], ['oran_station_plaza', 'station_plaza', 'oran_campus'], ['oran_station', 'oran_station', 'oran_campus'],
  ['poplar_station', 'poplar_station', 'poplar_town'], ['poplar_carriage_stop', 'carriage_stop', 'poplar_town'], ['poplar_street', 'poplar_street', 'poplar_town'],
  ['poplar_west_lane', 'west_lane', 'poplar_town'], ['poplar_home', 'home', 'poplar_town'], ['poplar_library', 'town_library', 'poplar_town'],
  ['poplar_academy', 'magic_academy', 'poplar_town'], ['poplar_market', 'market_square', 'poplar_town'], ['poplar_well', 'well_plaza', 'poplar_town'],
  ['qinghe_station', 'qinghe_station', 'oran_campus'], ['qinghe_town', 'qinghe_town', 'oran_campus'],
] as const;
const implemented = new Set<string>(['oran_south_gate', ...locations.map(([id]) => id)]);

export const homecomingNodes: EventNode[] = locations.map(([id, mapNodeId, mapRegion]) => ({
  id, mapNodeId, mapRegion, phase: 'world', bodyLogStyle: 'narrative', titleKey: `ai_homecoming.location.${id}`,
  textKeys: [`ai_homecoming.node.${id}`],
  textVariants: mapRegion === 'poplar_town' ? [{ condition: has('poplar_restored'), textKeys: [`ai_homecoming.revisit.${id}`] }] : [],
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: mapNodeId, intelLevel: 'visited' }],
  world: { locationKey: `ai_homecoming.location.${id}`, env: [], intel: [], objectives: [],
    exits: UNIFIED_WORLD_EDGES.flatMap(edge => {
      const other = edge.from === mapNodeId ? edge.to : edge.to === mapNodeId ? edge.from : undefined;
      const point = UNIFIED_WORLD_NODES.find(p => p.id === other);
      // 城际路途单独走剧情；离开南门也须先完成返乡准备。
      if (!point || !implemented.has(point.nodeId) || edge.tier === 'secret') return [];
      return [{ labelKey: point.nodeId === 'oran_south_gate' ? 'sites.map.south_gate' : `ai_homecoming.location.${point.nodeId}`, targetNodeId: point.nodeId }];
    }) },
  choices: [
    { id: 'hc_wait', labelKey: 'ai_homecoming.action.wait', echoLog: false, effects: [{ type: 'advanceTime', minutes: 30 }] },
  ],
}));

homecomingNodes.push({ id: 'homeward_crossroads', mapNodeId: 'oran_station', mapRegion: 'oran_campus', phase: 'world',
  mapChoicesOnly: true, bodyLogStyle: 'narrative', titleKey: 'ai_homecoming.location.homeward_crossroads', textKeys: ['ai_homecoming.node.homeward_crossroads'], choices: [] });

const finishParting: Effect[] = [
  flag('noah_homeward'), flag('homecoming_noah_travelling', false),
  { type: 'setNpcCompanion', npcId: 'noah', isCompanion: false },
  flag('homecoming_arrived'), { type: 'advanceTime', minutes: 115 },
  { type: 'gotoNode', nodeId: 'poplar_station' },
];
homecomingNodes.push({
  id: 'homeward_noah_choice', mapNodeId: 'oran_station', mapRegion: 'oran_campus', phase: 'world',
  mapChoicesOnly: true, bodyLogStyle: 'narrative', titleKey: 'ai_homecoming.location.homeward_crossroads',
  textKeys: ['romance.noah.kiss_1', 'romance.noah.kiss_2'],
  choices: [
    { id: 'noah_embrace', labelKey: 'romance.noah.embrace', npcId: 'noah', advancesStory: true, echoLog: false,
      warningKey: 'romance.warning.commit', warningInline: true, showWhenLocked: true,
      visibleWhen: missing('noah_parting_answered'),
      condition: { all: [missing('noah_parting_answered'), { any: [{ canBeginPartnership: 'noah' }, { partner: 'noah' }] }] },
      effects: [{ type: 'emitLog', keys: ['romance.noah.accept_1', 'romance.noah.first_kiss'], clearBefore: true }],
      afterTextEffects: [{ type: 'beginPartnership', npcId: 'noah' }, flag('noah_parting_answered')] },
    { id: 'noah_gently_push', labelKey: 'romance.noah.push', npcId: 'noah', advancesStory: true, echoLog: false,
      condition: missing('noah_parting_answered'),
      effects: [{ type: 'emitLog', keys: ['romance.noah.reject_1', 'romance.noah.first_kiss'], clearBefore: true }],
      afterTextEffects: [{ type: 'modifyNpcAttitude', npcId: 'noah', set: 45 }, flag('noah_parting_answered')] },
    { id: 'noah_finish_parting', labelKey: 'romance.noah.depart', npcId: 'noah', advancesStory: true, echoLog: false,
      condition: has('noah_parting_answered'),
      effects: [{ type: 'emitLog', keys: ['romance.noah.part_after_kiss', 'ai_homecoming.arrive_1', 'ai_homecoming.arrive_2'], clearBefore: true }],
      afterTextEffects: finishParting },
  ],
});
