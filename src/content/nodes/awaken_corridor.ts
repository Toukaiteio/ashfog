import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

/**
 * 序章昏迷后醒来的首个开放世界节点，也是正式开局节点。
 * 第 2 天昏迷后于 14:20 醒来，HUD 由上一节点的模块解锁效果渐进展开。
 * 三条抉择分别通往：冲进广场救诺亚（dorm_arrival_rescue）、捡包搜刮走廊（dorm_arrival_missing/alone）、撤回宿舍（同上）。
 */
const node: EventNode = {
  id: 'awaken_corridor',
  titleKey: 'prologue.node.awaken_corridor.title',
  phase: 'world',
  mapRegion: 'oran_campus',
  mapNodeId: 'teaching_corridor',
  mapEffect: 'ashfog',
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
    // 灾变昏迷后醒来：校服在气浪与碎石中大幅磨损（外套耐久跌破破损线，防御减半、抗雾蚀失效）
    { type: 'setEquipmentDurability', slot: 'outerwear', durability: 25 },
    { type: 'setEquipmentDurability', slot: 'top', durability: 60 },
    { type: 'setEquipmentDurability', slot: 'bottom', durability: 55 },
    { type: 'setEquipmentDurability', slot: 'shoes', durability: 80 },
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
      advancesStory: true,
      npcId: 'noah',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      risk: 'danger',
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 10 },
        { type: 'modifyStat', target: 'hunger', delta: -8 },
        { type: 'modifyStat', target: 'thirst', delta: -8 },
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 15 },
        { type: 'setNpcStatus', npcId: 'noah', status: 'coma' },
        { type: 'setFlag', key: 'prologue_choice', value: 'rescue' },
        { type: 'setFlag', key: 'chose_save_noah', value: true },
        { type: 'feedback', kind: 'shake' },
        { type: 'feedback', kind: 'flash', tone: 'danger' },
        { type: 'gotoNode', nodeId: 'awaken_rescue_noah' },
      ],
    },
    {
      id: 'awaken_take_bag',
      labelKey: 'prologue.node.awaken_corridor.c_take_bag',
      advancesStory: true,
      npcId: 'noah',
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -3 },
        { type: 'modifyStat', target: 'thirst', delta: -3 },
        { type: 'setFlag', key: 'prologue_choice', value: 'loot' },
        { type: 'setFlag', key: 'took_noah_bag', value: true },
        { type: 'grantNoahBag' },
        { type: 'gotoNode', nodeId: 'awaken_loot_corridor' },
      ],
    },
    {
      id: 'awaken_retreat',
      labelKey: 'prologue.node.awaken_corridor.c_retreat',
      advancesStory: true,
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -5 },
        { type: 'modifyStat', target: 'thirst', delta: -5 },
        { type: 'setFlag', key: 'prologue_choice', value: 'retreat' },
        { type: 'setFlag', key: 'left_noah_behind', value: true },
        { type: 'gotoNode', nodeId: 'awaken_retreat_dorm' },
      ],
    },
    {
      id: 'awaken_scavenge_alone',
      labelKey: 'prologue.node.awaken_corridor.c_scavenge',
      advancesStory: true,
      condition: { hasFlag: 'noah_permanently_removed' },
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -3 },
        { type: 'modifyStat', target: 'thirst', delta: -3 },
        { type: 'setFlag', key: 'prologue_choice', value: 'loot' },
        { type: 'addItem', itemId: 'rations', count: 1 },
        { type: 'addItem', itemId: 'moss_water', count: 1 },
        { type: 'addItem', itemId: 'ember_stone', count: 1 },
        { type: 'gotoNode', nodeId: 'awaken_loot_corridor' },
      ],
    },
    {
      id: 'awaken_retreat_alone',
      labelKey: 'prologue.node.awaken_corridor.c_retreat_alone',
      advancesStory: true,
      condition: { hasFlag: 'noah_permanently_removed' },
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: -5 },
        { type: 'modifyStat', target: 'thirst', delta: -5 },
        { type: 'setFlag', key: 'prologue_choice', value: 'retreat' },
        { type: 'gotoNode', nodeId: 'awaken_retreat_dorm' },
      ],
    },
  ],
};

export default node;
