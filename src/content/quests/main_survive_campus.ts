import type { QuestDefinition } from '../../core/quests';
import { CAMPUS_WORKS } from '../../core/systems/campus';

const quest: QuestDefinition = {
  id: 'main_survive_campus',
  type: 'main',
  titleKey: 'quest.entries.main_survive_campus.title',
  descriptionKey: 'quest.entries.main_survive_campus.desc',
  stages: [
    { id: 'test', titleKey: 'ai_main.stage.campus_test', flags: ['campus_test', 'campus_probe'] },
    { id: 'practice', titleKey: 'ai_main.stage.campus_practice', flags: ['campus_relay', 'campus_brew'] },
    { id: 'survey', titleKey: 'ai_main.stage.campus_survey', flags: ['campus_roof', 'campus_stand'] },
    { id: 'works', titleKey: 'ai_main.stage.campus_works', flags: CAMPUS_WORKS.map(([, flag]) => flag) },
    { id: 'isolate', titleKey: 'ai_main.stage.campus_isolate', flags: ['campus_isolated'] },
    { id: 'restore', titleKey: 'ai_main.stage.campus_restore', flags: ['campus_aligned', 'campus_restored'] },
  ],
};

export default quest;
