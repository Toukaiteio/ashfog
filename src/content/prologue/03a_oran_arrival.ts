import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_oran_arrival',
  titleKey: 'ai_prologue.arrival.title',
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'oran_station',
  world: {
    locationKey: 'ai_prologue.arrival.title',
    env: [],
    intel: [],
    objectives: ['ai_prologue.arrival.objective'],
    exits: [],
  },
  onEnterEffects: [
    { type: 'removeItem', itemId: 'oran_ticket', count: 1 },
    { type: 'setTime', minutes: prologueTimeMinutes(1, 13, 20) },
    { type: 'setObjective', textKey: 'ai_prologue.arrival.objective' },
  ],
  textKeys: ['ai_prologue.arrival.p1', 'ai_prologue.arrival.p2'],
  choices: [
    {
      id: 'arrival_go_university',
      labelKey: 'ai_prologue.arrival.go_university',
      advancesStory: true,
      mapAction: { nodeId: 'south_gate', labelKey: 'ai_prologue.arrival.go_university' },
      effects: [{ type: 'gotoNode', nodeId: 'prologue_enrollment' }],
    },
  ],
};

export default node;
