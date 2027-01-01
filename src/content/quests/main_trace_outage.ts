import type { QuestDefinition } from '../../core/quests';

export default {
  id: 'main_trace_outage', type: 'main', titleKey: 'ai_main.quest.trace.title', descriptionKey: 'ai_main.quest.trace.desc',
  stages: [
    { id: 'tower', titleKey: 'ai_main.stage.trace_tower', flags: ['outage_tower_read'] },
    { id: 'model', titleKey: 'ai_main.stage.trace_model', flags: ['outage_model_tested'] },
    { id: 'plan', titleKey: 'ai_main.stage.trace_plan', flags: ['outage_plan_chosen'] },
    { id: 'trial', titleKey: 'ai_main.stage.trace_trial', flags: ['outage_trial_done'] },
  ],
} satisfies QuestDefinition;
