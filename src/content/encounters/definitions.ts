import type { Condition, Effect } from '../../core/types';
import type { RegionalEncounterDef } from '../../core/systems/regionalEncounterTypes';

const has = (key: string): Condition => ({ hasFlag: key });
const missing = (key: string): Condition => ({ not: has(key) });
const item = (itemId: string, count = 1): Effect => ({ type: 'addItem', itemId, count });
const spend = (itemId: string): Effect => ({ type: 'removeItem', itemId, count: 1 });
const stat = (target: string, delta: number): Effect => ({ type: 'modifyStat', target, delta });
const leave = { id: 'leave', minutes: 0, experience: 0 };

/** 与旧探索牌组独立的小事，不设置任何主线修复、关系承诺或任务完成标记。 */
export const REGIONAL_ENCOUNTERS: readonly RegionalEncounterDef[] = [
  { id: 'lost_scarf', area: 'dorm', nodes: ['dorm_hall', 'region_corridor_dorm'], hours: [8, 20],
    options: [{ id: 'label', minutes: 10, experience: 6 }, leave] },
  { id: 'scarf_owner', area: 'dorm', nodes: ['dorm_hall'], hours: [8, 20],
    follows: { id: 'lost_scarf', optionId: 'label', minutes: 1440 },
    options: [{ id: 'greet', minutes: 5, experience: 6, rewards: [item('clean_linen')] }, leave] },
  { id: 'shared_kettle', area: 'dorm', nodes: ['dorm_hall', 'region_water_room'], hours: [6, 10],
    condition: has('water_valve_fixed'), maxOccurrences: 3, cooldownMinutes: 3 * 1440,
    options: [{ id: 'carry', minutes: 10, experience: 4, rewards: [stat('thirst', 12)] }, leave] },

  { id: 'loose_lamp', area: 'campus', nodes: ['campus_boulevard', 'dorm_outskirts'], hours: [8, 18],
    condition: missing('campus_restored'),
    options: [{ id: 'brace', minutes: 12, experience: 8, rewards: [item('mat_wire')] },
      { id: 'tie', minutes: 5, experience: 8, costs: [spend('mat_tape')], rewards: [item('mat_wire', 2)] }, leave] },
  { id: 'fallen_notes', area: 'campus', nodes: ['campus_lecture_hall', 'region_study_room'], hours: [10, 18],
    condition: { all: [has('campus_restored'), has('academy_enrolled')] },
    options: [{ id: 'compare', minutes: 15, experience: 10 }, { id: 'collect', minutes: 5, experience: 4 }, leave] },
  { id: 'study_circle', area: 'campus', nodes: ['region_study_room'], hours: [15, 21], condition: has('campus_restored'),
    follows: { id: 'fallen_notes', optionId: 'compare', minutes: 1440 },
    options: [{ id: 'join', minutes: 20, experience: 12, rewards: [item('mat_paper', 2)] }, leave] },
  { id: 'herb_trays', area: 'campus', nodes: ['campus_fountain'], hours: [8, 18], weather: ['rain', 'wind'],
    condition: has('fountain_bed_fixed'),
    options: [{ id: 'move', minutes: 10, experience: 6, rewards: [item('herb', 2)] }, leave] },
  { id: 'noah_evening', area: 'campus', nodes: ['campus_fountain', 'central_plaza'], hours: [17, 21],
    condition: { all: [has('campus_restored'), has('noah_awake')] }, npcId: 'noah', companion: true,
    options: [{ id: 'sit', minutes: 15, experience: 4, rewards: [{ type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'regional_evening' }] }, leave] },

  { id: 'cart_wheel', area: 'oran', nodes: ['oran_avenue', 'oran_station_plaza'], hours: [8, 18],
    condition: has('homecoming_departed'),
    options: [{ id: 'lift', minutes: 12, experience: 8, rewards: [item('rations')] },
      { id: 'patch', minutes: 5, experience: 8, costs: [spend('scrap_wood')], rewards: [item('rations', 2)] }, leave] },
  { id: 'unsent_letter', area: 'oran', nodes: ['oran_station'], hours: [8, 20],
    condition: has('homecoming_departed'),
    options: [{ id: 'take', minutes: 5, experience: 4 }, { id: 'register', minutes: 10, experience: 6 }, leave] },

  { id: 'damp_register', area: 'poplar', nodes: ['poplar_library'], hours: [8, 19],
    condition: { all: [has('family_reunited'), missing('poplar_restored')] },
    options: [{ id: 'dry', minutes: 15, experience: 8, rewards: [item('mat_paper', 2)] }, leave] },
  { id: 'water_queue', area: 'poplar', nodes: ['poplar_well', 'poplar_market'], hours: [8, 17],
    condition: has('poplar_restored'), maxOccurrences: 3, cooldownMinutes: 3 * 1440,
    options: [{ id: 'organize', minutes: 10, experience: 6, rewards: [item('clean_water')] }, leave] },
  { id: 'letter_delivered', area: 'poplar', nodes: ['poplar_library'], hours: [8, 20],
    condition: has('family_reunited'), follows: { id: 'unsent_letter', optionId: 'take', minutes: 0 },
    options: [{ id: 'deliver', minutes: 10, experience: 10, rewards: [item('bandage', 2)] }, leave] },
  { id: 'window_planters', area: 'poplar', nodes: ['poplar_west_lane', 'poplar_home'], hours: [9, 18],
    condition: { all: [has('poplar_restored'), has('family_reunited')] },
    options: [{ id: 'plant', minutes: 15, experience: 6, rewards: [item('herb', 2)] }, leave] },

  { id: 'bridge_supplies', area: 'qinghe', nodes: ['qinghe_station'], hours: [8, 18],
    condition: has('qinghe_arrived'),
    options: [{ id: 'count', minutes: 15, experience: 8, rewards: [item('clean_water')] },
      { id: 'cloth', minutes: 5, experience: 8, costs: [spend('clean_linen')], rewards: [item('bandage', 2)] }, leave] },
  { id: 'noah_river', area: 'qinghe', nodes: ['qinghe_town'], hours: [9, 18],
    condition: { all: [has('qinghe_arrived'), has('noah_reunited')] }, npcId: 'noah',
    options: [{ id: 'listen', minutes: 15, experience: 6, rewards: [{ type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'regional_river' }] }, leave] },
];
