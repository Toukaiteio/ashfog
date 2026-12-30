import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_station',
  titleKey: 'prologue.node.prologue_station.title',
  phase: 'prologue',
  mapRegion: 'poplar_town',
  mapNodeId: 'poplar_station',
  world: {
    locationKey: 'prologue.node.prologue_station.title',
    env: [],
    intel: [],
    objectives: ['world.obj.buy_ticket'],
    exits: [],
  },
  onEnterEffects: [
    { type: 'unlockHudModules', modules: ['objective'] },
    { type: 'setObjective', textKey: 'world.obj.buy_ticket' },
    { type: 'unlockGlossary', entryId: 'loc:oran_city' },
    { type: 'unlockGlossary', entryId: 'term:mana_card' },
  ],
  textKeys: [
    'prologue.node.prologue_station.p1',
    'prologue.node.prologue_station.p2',
    'prologue.node.prologue_station.p3',
    'prologue.node.prologue_station.p4',
    'prologue.node.prologue_station.p5',
    'prologue.node.prologue_station.p6',
    'prologue.node.prologue_station.p7',
    'prologue.node.prologue_station.p8',
  ],
  choices: [
    {
      id: 'station_board',
      labelKey: 'prologue.node.prologue_station.c_board',
      advancesStory: true,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_train' }],
    },
  ],
};

export default node;
