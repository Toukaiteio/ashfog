import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue.03_oath_mark',
  titleKey: 'node.prologue_03.title',
  phase: 'prologue',
  world: {
    locationKey: 'loc.bridge',
    env: [{ labelKey: 'env.fog_mid', keyKey: 'env.key.fog', valueKey: 'env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' }, { labelKey: 'env.wind', keyKey: 'env.key.wind', valueKey: 'env.val.wind', icon: 'wind', tone: 'neutral' }],
    intel: [{ labelKey: 'intel.safety_low', keyKey: 'intel.key.safety', valueKey: 'intel.val.low', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.low', tone: 'danger' }, { labelKey: 'intel.scavenge_low', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_low', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_low', tone: 'neutral' }, { labelKey: 'intel.ward_0', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_none', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_none', tone: 'danger' }],
    objectives: ['obj.cross_bridge'],
    exits: [{labelKey: 'exit.corridor', targetNodeId: 'prologue.02_beacon_breach'}, {labelKey: 'exit.tower_road', statusKey: 'exitStatus.open', targetNodeId: 'prologue.04_threshold'}],
  },
  textKeys: ['node.prologue_03.p1', 'node.prologue_03.p2'],
  choices: [
    {
      id: 'p3_oath_lamp',
      labelKey: 'node.prologue_03.c_lamp',
      condition: { not: { hasTag: 'cracked_lamp' } },
      risk: 'arcane',
      effects: [
        { type: 'addTag', tagId: 'cracked_lamp' },
        { type: 'modifyStat', target: 'aether', delta: -10 },
        { type: 'gotoNode', nodeId: 'prologue.04_threshold' },
      ],
    },
    {
      id: 'p3_oath_ash',
      labelKey: 'node.prologue_03.c_ash',
      condition: { not: { hasTag: 'mild_corrosion' } },
      risk: 'danger',
      effects: [
        { type: 'addTag', tagId: 'mild_corrosion' },
        { type: 'modifyStat', target: 'corruption', delta: 8 },
        { type: 'gotoNode', nodeId: 'prologue.04_threshold' },
      ],
    },
    {
      id: 'p3_keep_clean',
      labelKey: 'node.prologue_03.c_clean',
      risk: 'safe',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: -5 },
        { type: 'addItem', itemId: 'saltbane', count: 1 },
        { type: 'gotoNode', nodeId: 'prologue.04_threshold' },
      ],
    },
  ],
};

export default node;
