import type { Condition, TimedObjectiveDef } from '../../core/types';

const noahComa: Condition = { npcStatus: 'noah', equals: 'coma' };
const noahAwake: Condition = { not: noahComa };
const noahAttitudeAtMost60: Condition = {
  all: [noahAwake, { npcAttitude: 'noah', op: 'lte', value: 60 }],
};
const noahAttitudeAbove60: Condition = {
  all: [noahAwake, { npcAttitude: 'noah', op: 'gt', value: 60 }],
};
const braceletEquipped: Condition = { hasEquipped: 'lina_bracelet' };
const completedByPlayer: Condition = { timedObjective: 'find_ailin', completedBy: 'player' };

const objective: TimedObjectiveDef = {
  id: 'find_ailin',
  titleKey: 'objective.entries.find_ailin.title',
  durationMinutes: 2 * 24 * 60,
  guaranteeLeadMinutes: 60,
  guaranteeEffects: [
    {
      type: 'emitLog',
      style: 'narrative',
      clearBefore: true,
      conditionalKeys: [
        { key: 'lina_ailin.story.guarantee_1' },
        { key: 'lina_ailin.story.guarantee_2' },
        { key: 'lina_ailin.story.guarantee_leave_coma', condition: noahComa },
        { key: 'lina_ailin.story.guarantee_leave_awake', condition: noahAwake },
        { key: 'lina_ailin.story.guarantee_3' },
        { key: 'lina_ailin.story.guarantee_4' },
        { key: 'lina_ailin.story.guarantee_bracelet', condition: braceletEquipped },
        { key: 'lina_ailin.story.guarantee_5' },
        { key: 'lina_ailin.story.guarantee_6' },
        { key: 'lina_ailin.story.guarantee_7' },
        { key: 'lina_ailin.story.guarantee_coma_1', condition: noahComa },
        { key: 'lina_ailin.story.guarantee_coma_2', condition: noahComa },
        { key: 'lina_ailin.story.guarantee_coma_3', condition: noahComa },
        { key: 'lina_ailin.story.guarantee_awake_1', condition: noahAttitudeAtMost60 },
        { key: 'lina_ailin.story.guarantee_awake_2', condition: noahAttitudeAtMost60 },
        { key: 'lina_ailin.story.guarantee_awake_3', condition: noahAttitudeAtMost60 },
        { key: 'lina_ailin.story.guarantee_close_1', condition: noahAttitudeAbove60 },
        { key: 'lina_ailin.story.guarantee_close_2', condition: noahAttitudeAbove60 },
        { key: 'lina_ailin.story.guarantee_close_3', condition: noahAttitudeAbove60 },
        { key: 'lina_ailin.story.guarantee_close_4', condition: noahAttitudeAbove60 },
        { key: 'lina_ailin.story.guarantee_close_5', condition: noahAttitudeAbove60 },
        { key: 'lina_ailin.story.guarantee_close_6', condition: noahAttitudeAbove60 },
      ],
    },
  ],
  completeEffects: [
    { type: 'setFlag', key: 'lina_ailin_stage', value: 'completed' },
    { type: 'setFlag', key: 'chain_find_ailin_stage', value: 'closed' },
    { type: 'setFlag', key: 'ailin_temp_in_party', value: false },
    { type: 'setFlag', key: 'ailin_found_pending_return', value: false },
    { type: 'setNpcCompanion', npcId: 'ailin', isCompanion: false },
    { type: 'setNpcMet', npcId: 'ailin', met: true },
    { type: 'setNpcStatus', npcId: 'ailin', status: 'coma' },
    { type: 'unlockGlossary', entryId: 'npc:ailin' },
    { type: 'removeItemEverywhere', itemId: 'lina_bracelet' },
    { type: 'autoEquipItem', itemId: 'lina_braided_bracelet' },
    { type: 'modifyNpcAttitude', npcId: 'lina', delta: 8, source: 'lina_ailin_return' },
    {
      type: 'emitLog',
      style: 'narrative',
      conditionalKeys: [
        { key: 'lina_ailin.story.return_1', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_2', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_3', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_4', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_5', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_6', condition: completedByPlayer },
        { key: 'lina_ailin.story.return_7', condition: completedByPlayer },
      ],
    },
  ],
};

export default objective;
