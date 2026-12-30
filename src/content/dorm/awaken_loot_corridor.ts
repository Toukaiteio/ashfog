import type { EventNode } from '../../core/types';

const P = 'dorm.awaken_loot_corridor';

const node: EventNode = {
  id: 'awaken_loot_corridor',
  titleKey: `${P}.title`,
  phase: 'world',
  mapRegion: 'oran_campus',
  mapNodeId: 'teaching_corridor',
  mapEffect: 'ashfog',
  bodyLogStyle: 'narrative',
  textKeys: [`${P}.p1`, `${P}.p2`, `${P}.p3`, `${P}.p4`, `${P}.p5`],
  textVariants: [
    {
      condition: { hasFlag: 'noah_permanently_removed' },
      textKeys: [`${P}.estranged_p1`, `${P}.estranged_p2`, `${P}.estranged_p3`, `${P}.estranged_p4`],
    },
  ],
  choices: [
    {
      id: 'loot_retreat_normal',
      labelKey: `${P}.c_retreat`,
      advancesStory: true,
      condition: { not: { hasFlag: 'noah_permanently_removed' } },
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_arrival_missing' }],
    },
    {
      id: 'loot_retreat_alone',
      labelKey: `${P}.c_retreat`,
      advancesStory: true,
      condition: { hasFlag: 'noah_permanently_removed' },
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_arrival_alone' }],
    },
  ],
};

export default node;
