import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_train',
  titleKey: 'prologue.node.prologue_train.title',
  phase: 'prologue',
  hideWorldMap: true,
  world: {
    locationKey: 'prologue.node.prologue_train.title',
    env: [],
    intel: [],
    objectives: ['world.obj.board_train'],
    exits: [],
  },
  onEnterEffects: [
    { type: 'unlockHudModules', modules: ['inventory', 'time'] },
    { type: 'addItem', itemId: 'oran_ticket', count: 1 },
    { type: 'setTime', minutes: prologueTimeMinutes(1, 9, 30) },
    { type: 'setObjective', textKey: 'world.obj.board_train' },
  ],
  textKeys: [
    'prologue.node.prologue_train.p1',
    'prologue.node.prologue_train.p2',
    'prologue.node.prologue_train.p3',
    'prologue.node.prologue_train.p4',
    'prologue.node.prologue_train.p5',
  ],
  choices: [
    {
      id: 'train_arrive',
      labelKey: 'prologue.node.prologue_train.c_arrive',
      advancesStory: true,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_dorm_meet' }],
    },
  ],
};

export default node;
