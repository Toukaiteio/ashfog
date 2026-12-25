import type { EventNode } from '../../core/types';

/**
 * 序章结束后的“最小可玩空框架主界面”锚点节点。
 * 后续开放世界只需在 nodes/ 目录新增节点文件并用 gotoNode 链接即可。
 */
const node: EventNode = {
  id: 'world.sandbox_hub',
  titleKey: 'wasteland.node.world_hub.title',
  phase: 'world',
  world: {
    locationKey: 'world.loc.wasteland',
    env: [{ labelKey: 'world.env.fog_mid', keyKey: 'world.env.key.fog', valueKey: 'world.env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' }, { labelKey: 'world.env.camp_rest', keyKey: 'world.env.key.camp', valueKey: 'world.env.val.camp_rest', icon: 'tent', tone: 'safe' }],
    intel: [{ labelKey: 'world.intel.safety_mid', keyKey: 'world.intel.key.safety', valueKey: 'world.intel.val.mid', cardLabelKey: 'world.intel.card.safety', cardValueKey: 'world.intel.val.mid', tone: 'warn' }, { labelKey: 'world.intel.scavenge_mid', keyKey: 'world.intel.key.scavenge', valueKey: 'world.intel.val.scavenge_mid', cardLabelKey: 'world.intel.card.scavenge', cardValueKey: 'world.intel.val.scavenge_mid', tone: 'neutral' }, { labelKey: 'world.intel.ward_edge', keyKey: 'world.intel.key.ward', valueKey: 'world.intel.val.ward_edge', cardLabelKey: 'world.intel.card.ward', cardValueKey: 'world.intel.cardval.ward_edge', tone: 'safe' }],
    objectives: ['world.obj.explore_wasteland', 'world.obj.keep_corruption_low'],
    exits: [{labelKey: 'world.exit.station', statusKey: 'world.exitStatus.locked_fog'}, {labelKey: 'world.exit.ruins', statusKey: 'world.exitStatus.open', targetNodeId: 'world.fog_ruins'}, {labelKey: 'world.exit.watchtower', statusKey: 'world.exitStatus.open', targetNodeId: 'world.watchtower'}],
  },
  sandbox: true,
  textKeys: ['wasteland.node.world_hub.p1'],
  conditionalText: [
    { condition: { hasTag: 'cracked_lamp' }, key: 'wasteland.node.world_hub.cond_lamp' },
    { condition: { hasTag: 'mild_corrosion' }, key: 'wasteland.node.world_hub.cond_ash' },
  ],
  choices: [
    {
      id: 'hub_scout_fog',
      labelKey: 'wasteland.node.world_hub.c_scout',
      risk: 'warn',
      effects: [
        { type: 'advanceTime', minutes: 30 },
        { type: 'modifyStat', target: 'corruption', delta: 7, variance: 2 },
        { type: 'modifyStat', target: 'aether', delta: -4 },
        { type: 'emitLog', key: 'wasteland.log.hub_scout_result', style: 'system' },
      ],
    },
    {
      id: 'hub_lamp_resonance',
      labelKey: 'wasteland.node.world_hub.c_lamp_resonance',
      condition: { hasTag: 'cracked_lamp' },
      risk: 'arcane',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'corruption', delta: 6 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'wasteland.log.hub_lamp_relic', style: 'relic' },
      ],
    },
    {
      id: 'hub_ash_affinity',
      labelKey: 'wasteland.node.world_hub.c_ash_affinity',
      condition: { hasTag: 'mild_corrosion' },
      risk: 'danger',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 12 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'wasteland.log.hub_ash_relic', style: 'relic' },
      ],
    },
    {
      id: 'hub_use_saltbane',
      labelKey: 'wasteland.node.world_hub.c_salt',
      condition: { hasItem: 'saltbane', count: 1 },
      showWhenLocked: true,
      risk: 'safe',
      effects: [
        { type: 'removeItem', itemId: 'saltbane', count: 1 },
        { type: 'modifyStat', target: 'corruption', delta: -12 },
        { type: 'emitLog', key: 'wasteland.log.hub_salt_used', style: 'safe' },
      ],
    },
    {
      id: 'hub_rest',
      labelKey: 'wasteland.node.world_hub.c_rest',
      risk: 'neutral',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'hp', delta: 6 },
        { type: 'modifyStat', target: 'aether', delta: 8 },
        { type: 'modifyStat', target: 'corruption', delta: -3 },
        { type: 'emitLog', key: 'wasteland.log.hub_rest_done', style: 'narrative' },
      ],
    },
  ],
};

export default node;
