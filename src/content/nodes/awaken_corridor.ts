import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

/**
 * 序章昏迷后醒来的首个开放世界节点，也是正式开局节点。
 * 第 2 天昏迷后于 14:20 醒来，HUD 由上一节点的模块解锁效果渐进展开。
 */
const node: EventNode = {
  id: 'awaken_corridor',
  titleKey: 'prologue.node.awaken_corridor.title',
  phase: 'world',
  world: {
    locationKey: 'world.loc.olarn_corridor',
    env: [
      {
        labelKey: 'world.env.fog_high',
        keyKey: 'world.env.key.fog',
        valueKey: 'world.env.val.fog_high',
        icon: 'cloud-fog',
        tone: 'danger',
      },
    ],
    intel: [
      {
        labelKey: 'world.intel.safety_low',
        keyKey: 'world.intel.key.safety',
        valueKey: 'world.intel.val.low',
        cardLabelKey: 'world.intel.card.safety',
        cardValueKey: 'world.intel.val.low',
        tone: 'danger',
      },
      {
        labelKey: 'world.intel.scavenge_mid',
        keyKey: 'world.intel.key.scavenge',
        valueKey: 'world.intel.val.scavenge_mid',
        cardLabelKey: 'world.intel.card.scavenge',
        cardValueKey: 'world.intel.val.scavenge_mid',
        tone: 'warn',
      },
    ],
    objectives: ['world.obj.survive_in_fog'],
    exits: [
      {
        labelKey: 'world.exit.central_plaza',
        richLabelKey: 'world.exit.central_plaza_rich',
        statusKey: 'world.exitStatus.fog_heavy',
      },
      {
        labelKey: 'world.exit.dorm_area',
        richLabelKey: 'world.exit.dorm_area_rich',
        statusKey: 'world.exitStatus.open',
      },
      { labelKey: 'world.exit.south_gate', statusKey: 'world.exitStatus.fog_blocked' },
    ],
  },
  onEnterEffects: [
    { type: 'setTime', minutes: prologueTimeMinutes(2, 14, 20) },
    { type: 'unlockGlossary', entryId: 'term:ashfog' },
    { type: 'unlockGlossaryStage', entryId: 'loc:dorm_area', stageId: 'after_disaster' },
    { type: 'unlockGlossaryStage', entryId: 'loc:central_plaza', stageId: 'after_disaster' },
    { type: 'unlockGlossaryStage', entryId: 'term:magic_tower', stageId: 'collapsed' },
  ],
  textKeys: [
    'prologue.node.awaken_corridor.p1',
    'prologue.node.awaken_corridor.p2',
    'prologue.node.awaken_corridor.p3',
  ],
  textVariants: [
    {
      condition: { hasFlag: 'noah_permanently_removed' },
      textKeys: [
        'prologue.node.awaken_corridor.estranged_p1',
        'prologue.node.awaken_corridor.estranged_p2',
      ],
    },
  ],
  choices: [
    {
      id: 'awaken_save_noah',
      labelKey: 'prologue.node.awaken_corridor.c_save_noah',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      risk: 'danger',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 10 },
        { type: 'modifyStat', target: 'hunger', delta: -8 },
        { type: 'modifyStat', target: 'thirst', delta: -8 },
        { type: 'setFlag', key: 'chose_save_noah', value: true },
        { type: 'feedback', kind: 'shake' },
        { type: 'feedback', kind: 'flash', tone: 'danger' },
        { type: 'emitLog', key: 'ui.log.placeholder_save_noah', style: 'system' },
      ],
    },
    {
      id: 'awaken_take_bag',
      labelKey: 'prologue.node.awaken_corridor.c_take_bag',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -3 },
        { type: 'modifyStat', target: 'thirst', delta: -3 },
        { type: 'setFlag', key: 'took_noah_bag', value: true },
        { type: 'emitLog', key: 'ui.log.placeholder_scavenge', style: 'system' },
      ],
    },
    {
      id: 'awaken_retreat',
      labelKey: 'prologue.node.awaken_corridor.c_retreat',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -5 },
        { type: 'modifyStat', target: 'thirst', delta: -5 },
        { type: 'setFlag', key: 'left_noah_behind', value: true },
        { type: 'emitLog', key: 'ui.log.placeholder_evacuate', style: 'system' },
      ],
    },
    {
      id: 'awaken_scavenge_alone',
      labelKey: 'prologue.node.awaken_corridor.c_scavenge',
      condition: { hasFlag: 'noah_permanently_removed' },
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -3 },
        { type: 'modifyStat', target: 'thirst', delta: -3 },
        { type: 'setFlag', key: 'scavenged_corridor_alone', value: true },
      ],
    },
    {
      id: 'awaken_retreat_alone',
      labelKey: 'prologue.node.awaken_corridor.c_retreat_alone',
      condition: { hasFlag: 'noah_permanently_removed' },
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -5 },
        { type: 'modifyStat', target: 'thirst', delta: -5 },
        { type: 'setFlag', key: 'retreated_dorm_alone', value: true },
      ],
    },
  ],
};

export default node;
