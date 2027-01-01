import type { QuestDefinition } from '../../core/quests';
export default {
  id: 'main_restore_poplar', type: 'main', titleKey: 'ai_homecoming.quest.restore_poplar.title', descriptionKey: 'ai_homecoming.quest.restore_poplar.desc',
  stages: [
    { id: 'register', titleKey: 'ai_main.stage.poplar_register', flags: ['poplar_register_read'] },
    { id: 'trace', titleKey: 'ai_main.stage.poplar_trace', flags: ['poplar_fault_traced'] },
    { id: 'shelter', titleKey: 'ai_main.stage.poplar_shelter', flags: ['poplar_shelter_ready'] },
    { id: 'isolate', titleKey: 'ai_main.stage.poplar_isolate', flags: ['poplar_branch_isolated'] },
    { id: 'restore', titleKey: 'ai_main.stage.poplar_restore', flags: ['poplar_restored'] },
  ],
} satisfies QuestDefinition;
