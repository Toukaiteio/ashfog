import { prologueTimeMinutes } from '../../core/defaults';
import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_dorm_meet',
  titleKey: 'prologue.node.prologue_dorm_meet.title',
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'dorm_hub',
  world: {
    locationKey: 'prologue.node.prologue_dorm_meet.title',
    env: [],
    intel: [],
    objectives: ['world.obj.settle_dorm'],
    exits: [],
  },
  onEnterEffects: [
    { type: 'removeItem', itemId: 'oran_ticket', count: 1 },
    { type: 'setTime', minutes: prologueTimeMinutes(1, 18, 40) },
    { type: 'setNpcMet', npcId: 'noah', met: true },
    { type: 'modifyStat', target: 'hunger', set: 65 },
    { type: 'modifyStat', target: 'thirst', set: 60 },
    { type: 'modifyStat', target: 'nutrition', set: 85 },
    { type: 'addItem', itemId: 'warm_bread', count: 1 },
    { type: 'unlockHudModules', modules: ['npc', 'survival'] },
    { type: 'setObjective', textKey: 'world.obj.settle_dorm' },
    { type: 'unlockGlossary', entryId: 'npc:noah' },
    { type: 'unlockGlossary', entryId: 'loc:dorm_area' },
  ],
  textKeys: [
    'prologue.node.prologue_dorm_meet.p1',
    'prologue.node.prologue_dorm_meet.p2',
    'prologue.node.prologue_dorm_meet.p3',
    'prologue.node.prologue_dorm_meet.p4',
    'prologue.node.prologue_dorm_meet.p5',
    'prologue.node.prologue_dorm_meet.p6',
    'prologue.node.prologue_dorm_meet.p7',
    'prologue.node.prologue_dorm_meet.p8',
    'prologue.node.prologue_dorm_meet.p9',
  ],
  choices: [],
  naming: {
    placeholderKey: 'ui.naming.placeholder',
    confirmKey: 'ui.naming.confirm',
    nextNodeId: 'prologue_dorm_chat',
    minLength: 1,
    maxLength: 12,
  },
};

export default node;
