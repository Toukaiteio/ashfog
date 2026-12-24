import type { EventNode } from '../../core/types';

/**
 * 序章结束后的“最小可玩空框架主界面”锚点节点。
 * 后续开放世界只需在 nodes/ 目录新增节点文件并用 gotoNode 链接即可。
 */
const node: EventNode = {
  id: 'world.sandbox_hub',
  titleKey: 'node.world_hub.title',
  phase: 'world',
  world: {
    locationKey: 'loc.wasteland',
    env: [{ labelKey: 'env.fog_mid', keyKey: 'env.key.fog', valueKey: 'env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' }, { labelKey: 'env.camp_rest', keyKey: 'env.key.camp', valueKey: 'env.val.camp_rest', icon: 'tent', tone: 'safe' }],
    intel: [{ labelKey: 'intel.safety_mid', keyKey: 'intel.key.safety', valueKey: 'intel.val.mid', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.mid', tone: 'warn' }, { labelKey: 'intel.scavenge_mid', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_mid', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_mid', tone: 'neutral' }, { labelKey: 'intel.ward_edge', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_edge', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_edge', tone: 'safe' }],
    objectives: ['obj.explore_wasteland', 'obj.keep_corruption_low'],
    exits: [{labelKey: 'exit.station', statusKey: 'exitStatus.locked_fog'}, {labelKey: 'exit.ruins', statusKey: 'exitStatus.open', targetNodeId: 'world.fog_ruins'}, {labelKey: 'exit.watchtower', statusKey: 'exitStatus.open', targetNodeId: 'world.watchtower'}],
  },
  sandbox: true,
  textKeys: ['node.world_hub.p1'],
  conditionalText: [
    { condition: { hasTag: 'cracked_lamp' }, key: 'node.world_hub.cond_lamp' },
    { condition: { hasTag: 'mild_corrosion' }, key: 'node.world_hub.cond_ash' },
  ],
  choices: [
    {
      id: 'hub_scout_fog',
      labelKey: 'node.world_hub.c_scout',
      risk: 'warn',
      effects: [
        { type: 'advanceTime', minutes: 30 },
        { type: 'modifyStat', target: 'corruption', delta: 7, variance: 2 },
        { type: 'modifyStat', target: 'aether', delta: -4 },
        { type: 'emitLog', key: 'log.hub_scout_result', style: 'system' },
      ],
    },
    {
      id: 'hub_lamp_resonance',
      labelKey: 'node.world_hub.c_lamp_resonance',
      condition: { hasTag: 'cracked_lamp' },
      risk: 'arcane',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'corruption', delta: 6 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'log.hub_lamp_relic', style: 'relic' },
      ],
    },
    {
      id: 'hub_ash_affinity',
      labelKey: 'node.world_hub.c_ash_affinity',
      condition: { hasTag: 'mild_corrosion' },
      risk: 'danger',
      effects: [
        { type: 'modifyStat', target: 'corruption', delta: 12 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'log.hub_ash_relic', style: 'relic' },
      ],
    },
    {
      id: 'hub_use_saltbane',
      labelKey: 'node.world_hub.c_salt',
      condition: { hasItem: 'saltbane', count: 1 },
      showWhenLocked: true,
      risk: 'safe',
      effects: [
        { type: 'removeItem', itemId: 'saltbane', count: 1 },
        { type: 'modifyStat', target: 'corruption', delta: -12 },
        { type: 'emitLog', key: 'log.hub_salt_used', style: 'safe' },
      ],
    },
    {
      id: 'hub_rest',
      labelKey: 'node.world_hub.c_rest',
      risk: 'neutral',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'hp', delta: 6 },
        { type: 'modifyStat', target: 'aether', delta: 8 },
        { type: 'modifyStat', target: 'corruption', delta: -3 },
        { type: 'emitLog', key: 'log.hub_rest_done', style: 'narrative' },
      ],
    },
  ],
};

export default node;
