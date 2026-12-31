import type { EventNode } from '../../core/types';

const P = 'prologue.node.prologue_day2_disaster';

const COMMON = [`${P}.p1`, `${P}.p2`, `${P}.p3`, `${P}.p4`, `${P}.p5`, `${P}.p6`, `${P}.p7`];

const node: EventNode = {
  id: 'prologue_day2_disaster',
  titleKey: `${P}.title`,
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'central_plaza',
  mapEffect: 'eruption',
  mapEffectTrigger: { textKeys: [`${P}.a2`, `${P}.b2`], afterText: '雾气' },
  onEnterEffects: [
    { type: 'unlockGlossaryStage', entryId: 'loc:central_plaza', stageId: 'magic_tower_site' },
    { type: 'unlockGlossary', entryId: 'term:magic_tower' },
  ],
  world: {
    locationKey: `${P}.title`,
    env: [
      { labelKey: 'world.env.fog_high', keyKey: 'world.env.key.fog', valueKey: 'world.env.val.fog_high', icon: 'cloud-fog', tone: 'danger' },
    ],
    intel: [],
    objectives: ['world.obj.attend_ceremony'],
    exits: [],
  },
  textKeys: [...COMMON, `${P}.a1`, `${P}.a2`, `${P}.a3`, `${P}.a4`, `${P}.a5`, `${P}.a6`],
  textVariants: [
    {
      condition: { hasFlag: 'noah_permanently_removed' },
      textKeys: [`${P}.b1`, `${P}.b2`, `${P}.b3`],
    },
  ],
  choices: [
    {
      id: 'disaster_blackout',
      labelKey: `${P}.c_blackout`,
      advancesStory: true,
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      hideEffectBadges: true,
      echoLog: false,
      effects: [
        { type: 'feedback', kind: 'shake' },
        { type: 'blackout', duration: 2400 },
        { type: 'setNpcStatus', npcId: 'noah', status: 'missing' },
        { type: 'modifyStat', target: 'hp', delta: -15 },
        { type: 'modifyStat', target: 'corruption', delta: 12 },
        { type: 'modifyStat', target: 'hunger', delta: -15 },
        { type: 'modifyStat', target: 'thirst', delta: -18 },
        { type: 'unlockHudModules', modules: ['vitals', 'environment'] },
        { type: 'gotoNode', nodeId: 'awaken_corridor' },
      ],
    },
    {
      id: 'disaster_blackout_estranged',
      labelKey: `${P}.c_blackout`,
      advancesStory: true,
      condition: { hasFlag: 'noah_permanently_removed' },
      hideEffectBadges: true,
      echoLog: false,
      effects: [
        { type: 'feedback', kind: 'shake' },
        { type: 'blackout', duration: 2400 },
        { type: 'modifyStat', target: 'hp', delta: -15 },
        { type: 'modifyStat', target: 'corruption', delta: 12 },
        { type: 'modifyStat', target: 'hunger', delta: -15 },
        { type: 'modifyStat', target: 'thirst', delta: -18 },
        { type: 'unlockHudModules', modules: ['vitals', 'environment'] },
        { type: 'gotoNode', nodeId: 'awaken_corridor' },
      ],
    },
  ],
};

export default node;
