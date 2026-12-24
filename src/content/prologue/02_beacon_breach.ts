import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue.02_beacon_breach',
  titleKey: 'node.prologue_02.title',
  phase: 'prologue',
  world: {
    locationKey: 'loc.corridor',
    env: [{ labelKey: 'env.fog_high', keyKey: 'env.key.fog', valueKey: 'env.val.fog_high', icon: 'cloud-fog', tone: 'danger' }, { labelKey: 'env.fire_out', keyKey: 'env.key.fire', valueKey: 'env.val.fire_out', icon: 'flame', tone: 'danger' }],
    intel: [{ labelKey: 'intel.safety_low', keyKey: 'intel.key.safety', valueKey: 'intel.val.low', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.low', tone: 'danger' }, { labelKey: 'intel.scavenge_mid', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_mid', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_mid', tone: 'warn' }, { labelKey: 'intel.ward_0', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_none', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_none', tone: 'danger' }],
    objectives: ['obj.cross_to_bridge'],
    exits: [{labelKey: 'exit.station_inside', targetNodeId: 'prologue.01_ember_dying'}, {labelKey: 'exit.bridge', statusKey: 'exitStatus.fog_blocked'}, {labelKey: 'exit.store'}],
  },
  textKeys: ['node.prologue_02.p1', 'node.prologue_02.p2'],
  conditionalText: [
    {
      condition: { hasTag: 'cracked_lamp' },
      key: 'node.prologue_02.cond_lamp',
    },
  ],
  choices: [
    {
      id: 'p2_drink_salt',
      labelKey: 'node.prologue_02.c_salt',
      condition: { hasItem: 'saltbane', count: 1 },
      showWhenLocked: true,
      risk: 'safe',
      effects: [
        { type: 'removeItem', itemId: 'saltbane', count: 1 },
        { type: 'modifyStat', target: 'corruption', delta: -10 },
        { type: 'gotoNode', nodeId: 'prologue.03_oath_mark' },
      ],
    },
    {
      id: 'p2_lamp_corridor',
      labelKey: 'node.prologue_02.c_lamp',
      condition: { hasTag: 'cracked_lamp' },
      risk: 'arcane',
      effects: [
        { type: 'modifyStat', target: 'aether', delta: -6 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'log.p2_lamp_relic', style: 'relic' },
        { type: 'gotoNode', nodeId: 'prologue.03_oath_mark' },
      ],
    },
    {
      id: 'p2_walk_fog',
      labelKey: 'node.prologue_02.c_walk',
      risk: 'danger',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 12 },
        { type: 'modifyStat', target: 'hp', delta: -8 },
        { type: 'gotoNode', nodeId: 'prologue.03_oath_mark' },
      ],
    },
    {
      id: 'p2_search_store',
      labelKey: 'node.prologue_02.c_store',
      condition: { not: { flag: 'searched_store', equals: true } },
      risk: 'warn',
      effects: [
        { type: 'setFlag', key: 'searched_store', value: true },
        { type: 'advanceTime', minutes: 15 },
        { type: 'addItem', itemId: 'rations', count: 2 },
        { type: 'addItem', itemId: 'saltbane', count: 1 },
        { type: 'modifyStat', target: 'corruption', delta: 4 },
        { type: 'emitLog', key: 'log.p2_store_done', style: 'system' },
      ],
    },
    {
      id: 'p2_leave_after_store',
      labelKey: 'node.prologue_02.c_leave',
      condition: { flag: 'searched_store', equals: true },
      risk: 'neutral',
      effects: [{ type: 'gotoNode', nodeId: 'prologue.03_oath_mark' }],
    },
  ],
};

export default node;
