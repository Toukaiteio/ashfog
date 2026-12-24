import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue.01_ember_dying',
  titleKey: 'node.prologue_01.title',
  phase: 'prologue',
  world: {
    locationKey: 'loc.station',
    env: [{ labelKey: 'env.fog_mid', keyKey: 'env.key.fog', valueKey: 'env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' }, { labelKey: 'env.fire_low', keyKey: 'env.key.fire', valueKey: 'env.val.fire_low', icon: 'flame', tone: 'danger' }],
    intel: [{ labelKey: 'intel.safety_low', keyKey: 'intel.key.safety', valueKey: 'intel.val.low', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.low', tone: 'danger' }, { labelKey: 'intel.scavenge_low', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_low', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_low', tone: 'neutral' }, { labelKey: 'intel.ward_10', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_10', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_10', tone: 'warn' }],
    objectives: ['obj.leave_before_fire_out'],
    exits: [{labelKey: 'exit.corridor', statusKey: 'exitStatus.fog_blocked'}, {labelKey: 'exit.secret', statusKey: 'exitStatus.open', targetNodeId: 'prologue.02_beacon_breach', condition: { flag: "noticed_crack", equals: true }}, {labelKey: 'exit.station_inside'}],
  },
  textKeys: ['node.prologue_01.p1', 'node.prologue_01.p2'],
  conditionalText: [
    { condition: { stat: 'corruption', op: 'gte', value: 15 }, key: 'node.prologue_01.cond_high_fog' },
  ],
  choices: [
    {
      id: 'p1_inspect_crack',
      labelKey: 'node.prologue_01.c_inspect',
      condition: { not: { flag: 'noticed_crack', equals: true } },
      effects: [
        { type: 'setFlag', key: 'noticed_crack', value: true },
        { type: 'emitLog', key: 'log.p1_found_passage', style: 'system' },
      ],
    },
    {
      id: 'p1_secret_passage',
      labelKey: 'node.prologue_01.c_secret',
      condition: { flag: 'noticed_crack', equals: true },
      risk: 'safe',
      effects: [
        { type: 'addItem', itemId: 'ember_stone', count: 2 },
        { type: 'emitLog', key: 'log.p1_secret_loot', style: 'relic' },
        { type: 'gotoNode', nodeId: 'prologue.02_beacon_breach' },
      ],
    },
    {
      id: 'p1_force_latch',
      labelKey: 'node.prologue_01.c_force',
      risk: 'danger',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 8 },
        { type: 'addTag', tagId: 'mild_corrosion' },
        { type: 'gotoNode', nodeId: 'prologue.02_beacon_breach' },
      ],
    },
    {
      id: 'p1_awaken_lamp',
      labelKey: 'node.prologue_01.c_lamp',
      risk: 'arcane',
      effects: [
        { type: 'modifyStat', target: 'aether', delta: -12 },
        { type: 'addTag', tagId: 'cracked_lamp' },
        { type: 'gotoNode', nodeId: 'prologue.02_beacon_breach' },
      ],
    },
    {
      id: 'p1_use_ember_stone',
      labelKey: 'node.prologue_01.c_stone',
      condition: { hasItem: 'ember_stone', count: 1 },
      showWhenLocked: true,
      effects: [
        { type: 'removeItem', itemId: 'ember_stone', count: 1 },
        { type: 'modifyStat', target: 'corruption', delta: -6 },
        { type: 'emitLog', key: 'log.p1_stone_calm', style: 'safe' },
        { type: 'gotoNode', nodeId: 'prologue.02_beacon_breach' },
      ],
    },
  ],
};

export default node;
