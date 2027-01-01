import type { QuestDefinition } from '../../core/quests';
export default {
  id: 'main_return_home', type: 'main', titleKey: 'ai_homecoming.quest.return_home.title', descriptionKey: 'ai_homecoming.quest.return_home.desc',
  stages: [
    { id: 'plan', titleKey: 'ai_main.stage.home_plan', flags: ['homecoming_planned'] },
    { id: 'depart', titleKey: 'ai_main.stage.home_depart', flags: ['homecoming_departed'] },
    { id: 'arrive', titleKey: 'ai_main.stage.home_arrive', flags: ['homecoming_arrived'] },
    { id: 'family', titleKey: 'ai_main.stage.home_family', flags: ['family_reunited'] },
  ],
} satisfies QuestDefinition;
