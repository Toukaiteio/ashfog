import type { EventNode } from '../../core/types';
import { TRAIN_FARE } from '../../core/economy';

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
  textEffects: [
    { id: 'wallet', textKey: 'prologue.node.prologue_station.p7', afterText: '克朗', effects: [{ type: 'revealWallet' }] },
    { id: 'ticket', textKey: 'prologue.node.prologue_station.p8', afterText: '很快便交还给了我。', effects: [{ type: 'modifyMoney', delta: -TRAIN_FARE }] },
  ],
};

export default node;
