import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_departure',
  titleKey: 'prologue.node.prologue_departure.title',
  phase: 'prologue',
  mapRegion: 'poplar_town',
  mapNodeId: 'home',
  onEnterEffects: [{ type: 'unlockGlossary', entryId: 'loc:poplar_town' }],
  textKeys: [
    'prologue.node.prologue_departure.p1',
    'prologue.node.prologue_departure.p2',
    'prologue.node.prologue_departure.p3',
  ],
  choices: [
    {
      id: 'departure_go',
      labelKey: 'prologue.node.prologue_departure.c_go',
      advancesStory: true,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_station' }],
    },
  ],
};

export default node;
