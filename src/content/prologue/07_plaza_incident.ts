import type { EventNode } from '../../core/types';

const P = 'prologue.node.prologue_plaza_incident';

/**
 * 第二天中央广场：绊倒插曲（三选一反应后两人同行，出现「前往集合区」）。
 */
const node: EventNode = {
  id: 'prologue_plaza_incident',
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
  textKeys: Array.from({ length: 12 }, (_, i) => `${P}.p${i + 1}`),
  choices: [
    {
      id: 'plaza_incident_shy',
      labelKey: `${P}.c_shy`,
      npcId: 'noah',
      condition: { not: { hasFlag: 'plaza_incident_done' } },
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 0 },
        { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
        { type: 'setFlag', key: 'plaza_incident_done', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_shy_1`, `${P}.log_shy_2`, `${P}.log_shy_3`] },
      ],
    },
    {
      id: 'plaza_incident_cough',
      labelKey: `${P}.c_cough`,
      npcId: 'noah',
      condition: { not: { hasFlag: 'plaza_incident_done' } },
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 3 },
        { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
        { type: 'setFlag', key: 'plaza_incident_done', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [`${P}.log_cough_1`, `${P}.log_cough_2`, `${P}.log_cough_3`, `${P}.log_cough_4`, `${P}.log_cough_5`],
        },
      ],
    },
    {
      id: 'plaza_incident_shampoo',
      labelKey: `${P}.c_shampoo`,
      npcId: 'noah',
      condition: { not: { hasFlag: 'plaza_incident_done' } },
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 6 },
        { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
        { type: 'setFlag', key: 'plaza_incident_done', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_shampoo_1`, `${P}.log_shampoo_2`, `${P}.log_shampoo_3`, `${P}.log_shampoo_4`] },
      ],
    },
    {
      id: 'plaza_go_gather',
      labelKey: `${P}.c_go_gather`,
      advancesStory: true,
      condition: { hasFlag: 'plaza_incident_done' },
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_plaza_candy' }],
    },
  ],
};

export default node;
