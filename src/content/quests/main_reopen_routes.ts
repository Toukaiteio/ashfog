import type { QuestDefinition } from '../../core/quests';

export default {
  id: 'main_reopen_routes', type: 'main', titleKey: 'ai_main.quest.reopen.title', descriptionKey: 'ai_main.quest.reopen.desc',
  stages: [
    { id: 'poplar', titleKey: 'ai_main.stage.routes_poplar', flags: ['routes_poplar_handover'] },
    { id: 'qinghe', titleKey: 'ai_main.stage.routes_qinghe', flags: ['routes_qinghe_handover'] },
    { id: 'open', titleKey: 'ai_main.stage.routes_open', flags: ['routes_opened'] },
    { id: 'report', titleKey: 'ai_main.stage.routes_report', flags: ['routes_epilogue'] },
  ],
} satisfies QuestDefinition;
