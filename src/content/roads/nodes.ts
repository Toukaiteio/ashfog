import type { Condition, EventChoice, EventNode } from '../../core/types';
import { ROAD_SITES } from './definitions';

const has = (hasFlag: string): Condition => ({ hasFlag });
const not = (key: string): Condition => ({ not: has(key) });

function repair(siteId: string, flag: string): EventChoice {
  return { id: `road_repair_${siteId}`, labelKey: 'ai_roads.action.repair', echoLog: false, showWhenLocked: true,
    visibleWhen: not(flag), condition: { all: [not(flag), { hasItem: 'stone_shard', count: 2 }, { hasItem: 'mat_wire', count: 1 }] },
    effects: [{ type: 'removeItem', itemId: 'stone_shard', count: 2 }, { type: 'removeItem', itemId: 'mat_wire', count: 1 },
      { type: 'advanceTime', minutes: 20 }, { type: 'setFlag', key: flag, value: true },
      { type: 'emitLog', key: 'ai_roads.action.repaired', style: 'narrative' }],
  };
}

export const roadNodes: EventNode[] = ROAD_SITES.map(site => {
  const choices: EventChoice[] = [
    { id: `road_search_${site.id}`, labelKey: 'ai_roads.action.search', echoLog: false,
      condition: not(`road_searched_${site.id}`), effects: [{ type: 'advanceTime', minutes: 12 },
        { type: 'roadActivity', action: 'search', siteId: site.id }] },
    { id: `road_observe_${site.id}`, labelKey: 'ai_roads.action.observe', echoLog: false,
      effects: [{ type: 'emitLog', key: `ai_roads.sign.${site.id}`, style: 'narrative' }] },
  ];
  if (site.shelterFlag) choices.push(repair(site.id, site.shelterFlag));
  if (site.id === 'road_service_hut') choices.push({ id: 'road_read_register', labelKey: 'ai_roads.action.register', echoLog: false,
    condition: not('road_workshop_known'), effects: [{ type: 'advanceTime', minutes: 5 },
      { type: 'setFlag', key: 'road_workshop_known', value: true }, { type: 'emitLog', key: 'ai_roads.action.registered', style: 'narrative' }] });
  if (site.magic === 3) choices.push({ id: `road_challenge_${site.id}`, labelKey: 'ai_roads.action.challenge', echoLog: false,
    risk: 'danger', condition: { all: [not('road_workshop_isolated'), ...(site.guardian ? [not('road_workshop_guard_defeated')] : [])] },
    effects: [{ type: 'roadActivity', action: 'challenge', siteId: site.id }] });
  if (site.id === 'road_workshop_core') {
    choices[0].condition = { all: [not(`road_searched_${site.id}`), has('road_workshop_guard_defeated')] };
    choices.push({ id: 'road_isolate_workshop', labelKey: 'ai_roads.action.isolate', echoLog: false, showWhenLocked: true,
      visibleWhen: not('road_workshop_isolated'), condition: { all: [not('road_workshop_isolated'), has('road_workshop_guard_defeated')] },
      effects: [{ type: 'advanceTime', minutes: 20 }, { type: 'setFlag', key: 'road_workshop_isolated', value: true },
        { type: 'setFlag', key: 'craft_survey_lamp_unlocked', value: true }, { type: 'addItem', itemId: 'road_focus_prism', count: 1 },
        { type: 'emitLog', key: 'ai_roads.action.isolated', style: 'narrative' }] });
  }
  return { id: site.id, mapNodeId: site.id, mapRegion: 'oran_campus', phase: 'world', bodyLogStyle: 'narrative',
    titleKey: `ai_roads.place.${site.id}`, textKeys: [`ai_roads.node.${site.id}`],
    textVariants: site.shelterFlag ? [{ condition: has(site.shelterFlag), textKeys: [`ai_roads.safe.${site.id}`] }] : [],
    world: { locationKey: `ai_roads.place.${site.id}`, env: [], intel: [], objectives: [], exits: [] }, choices };
});

// 原图已有的街区现在可以实际抵达，形成主街之外的绕行网络。
for (const id of ['oran_book_street', 'oran_clock_tower', 'oran_guild_market', 'oran_river_walk', 'oran_inn_row']) {
  roadNodes.push({ id, mapNodeId: id.slice(5), mapRegion: 'oran_campus', phase: 'world', bodyLogStyle: 'narrative',
    titleKey: `ai_roads.place.${id}`, textKeys: [`ai_roads.node.${id}`],
    world: { locationKey: `ai_roads.place.${id}`, env: [], intel: [], objectives: [], exits: [] },
    choices: [{ id: `road_look_${id}`, labelKey: 'ai_roads.action.observe', echoLog: false,
      effects: [{ type: 'emitLog', key: `ai_roads.node.${id}`, style: 'narrative' }] }],
  });
}
