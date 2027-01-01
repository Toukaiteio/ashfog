import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_enrollment',
  titleKey: 'ai_prologue.enrollment.title',
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'south_gate',
  world: {
    locationKey: 'ai_prologue.enrollment.title',
    env: [],
    intel: [],
    objectives: ['ai_prologue.enrollment.objective'],
    exits: [],
  },
  onEnterEffects: [
    { type: 'setTime', minutes: prologueTimeMinutes(1, 14, 10) },
    { type: 'setObjective', textKey: 'ai_prologue.enrollment.objective' },
  ],
  textKeys: ['ai_prologue.enrollment.p1', 'ai_prologue.enrollment.p2'],
  choices: [
    {
      id: 'enrollment_go_dorm',
      labelKey: 'ai_prologue.enrollment.go_dorm',
      advancesStory: true,
      mapAction: { nodeId: 'dorm_hub', labelKey: 'ai_prologue.enrollment.go_dorm' },
      effects: [{ type: 'gotoNode', nodeId: 'prologue_dorm_meet' }],
    },
  ],
};

export default node;
