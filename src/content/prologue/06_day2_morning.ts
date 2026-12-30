import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_day2_morning',
  titleKey: 'prologue.node.prologue_day2_morning.title',
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'dorm_hub',
  guidanceKey: 'ui.prologue_guide.map_pc',
  guidanceMobileKey: 'ui.prologue_guide.map_mobile',
  world: {
    locationKey: 'prologue.node.prologue_day2_morning.title',
    env: [],
    intel: [],
    objectives: ['world.obj.attend_ceremony'],
    exits: [
      {
        labelKey: 'world.exit.central_plaza',
        targetNodeId: 'prologue_plaza_incident',
        onEnterEventId: 'day2_walk_to_central_plaza',
        statusKey: 'world.exitStatus.open',
      },
    ],
  },
  onEnterEffects: [
    { type: 'setTime', minutes: prologueTimeMinutes(2, 8, 30) },
    { type: 'unlockHudModules', modules: ['map'] },
    { type: 'setObjective', textKey: 'world.obj.attend_ceremony' },
    { type: 'unlockGlossary', entryId: 'loc:central_plaza' },
  ],
  textKeys: [
    'prologue.node.prologue_day2_morning.p1',
    'prologue.node.prologue_day2_morning.p2',
    'prologue.node.prologue_day2_morning.p3',
    'prologue.node.prologue_day2_morning.p4',
  ],
  choices: [],
};

export default node;
