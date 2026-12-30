import type { EventNode } from '../../core/types';

const P = 'prologue.node.prologue_plaza_candy';

/**
 * 第二天集合区：奶糖互动。
 * 选项二「我想要你嘴里的那颗。」带重大影响警告，触发好感钳制 -50、永久离场与隐藏成就 pervert。
 */
const node: EventNode = {
  id: 'prologue_plaza_candy',
  titleKey: `${P}.title`,
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'central_plaza',
  world: {
    locationKey: `${P}.title`,
    env: [],
    intel: [],
    objectives: ['world.obj.attend_ceremony'],
    exits: [],
  },
  textKeys: [`${P}.p1`],
  choices: [
    {
      id: 'candy_take',
      labelKey: `${P}.c_take`,
      npcId: 'noah',
      condition: { not: { hasFlag: 'plaza_candy_done' } },
      echoLog: false,
      effects: [
        { type: 'modifyStat', target: 'hunger', delta: 3 },
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 2 },
        { type: 'setFlag', key: 'plaza_candy_done', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_take_1`, `${P}.log_take_2`] },
      ],
    },
    {
      id: 'candy_mouth',
      labelKey: `${P}.c_mouth`,
      npcId: 'noah',
      condition: { not: { hasFlag: 'plaza_candy_done' } },
      warningKey: 'ui.warning.major_story_impact',
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: -99 },
        { type: 'removeNpcPermanently', npcId: 'noah' },
        { type: 'unlockAchievement', id: 'pervert' },
        { type: 'setFlag', key: 'plaza_candy_done', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [`${P}.log_mouth_1`, `${P}.log_mouth_2`, `${P}.log_mouth_3`, `${P}.log_mouth_4`],
        },
      ],
    },
    {
      id: 'candy_wait',
      labelKey: `${P}.c_wait`,
      advancesStory: true,
      condition: { hasFlag: 'plaza_candy_done' },
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_day2_disaster' }],
    },
  ],
};

export default node;
