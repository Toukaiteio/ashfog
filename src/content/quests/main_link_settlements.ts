import type { QuestDefinition } from '../../core/quests';

export default {
  id: 'main_link_settlements', type: 'main', titleKey: 'ai_main.quest.link.title', descriptionKey: 'ai_main.quest.link.desc',
  stages: [
    { id: 'roster', titleKey: 'ai_main.stage.link_roster', flags: ['roads_poplar_roster'] },
    { id: 'qinghe', titleKey: 'ai_main.stage.link_qinghe', flags: ['roads_qinghe_report'] },
    { id: 'lamps', titleKey: 'ai_main.stage.link_lamps', flags: ['roads_qinghe_lamps'] },
    { id: 'reports', titleKey: 'ai_main.stage.link_reports', flags: ['roads_reports_delivered'] },
  ],
} satisfies QuestDefinition;
