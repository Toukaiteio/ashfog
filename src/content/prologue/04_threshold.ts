import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue.04_threshold',
  titleKey: 'node.prologue_04.title',
  phase: 'prologue',
  world: {
    locationKey: 'loc.bridge_end',
    env: [{ labelKey: 'env.fog_mid', keyKey: 'env.key.fog', valueKey: 'env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' }],
    intel: [{ labelKey: 'intel.safety_low', keyKey: 'intel.key.safety', valueKey: 'intel.val.low', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.low', tone: 'danger' }, { labelKey: 'intel.scavenge_high', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_high', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_high', tone: 'arcane' }, { labelKey: 'intel.ward_0', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_none', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_none', tone: 'danger' }],
    objectives: ['obj.reach_tower'],
    exits: [{labelKey: 'exit.bridge', targetNodeId: 'prologue.03_oath_mark'}, {labelKey: 'exit.wasteland', statusKey: 'exitStatus.open', targetNodeId: 'world.sandbox_hub'}],
  },
  textKeys: ['node.prologue_04.p1', 'node.prologue_04.p2'],
  choices: [
    {
      id: 'p4_step_out',
      labelKey: 'node.prologue_04.c_step',
      risk: 'arcane',
      effects: [
        { type: 'advanceTime', minutes: 10 },
        { type: 'emitLog', key: 'log.prologue_finished', style: 'critical' },
        { type: 'gotoNode', nodeId: 'world.sandbox_hub' },
      ],
    },
    {
      id: 'p4_check_pack',
      labelKey: 'node.prologue_04.c_check',
      risk: 'neutral',
      effects: [{ type: 'emitLog', key: 'log.p4_pack_checked', style: 'system' }],
    },
  ],
};

export default node;
