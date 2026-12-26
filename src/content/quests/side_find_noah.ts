import type { QuestDefinition } from '../../core/quests';

const quest: QuestDefinition = {
  id: 'side_find_noah',
  type: 'side',
  titleKey: 'quest.entries.side_find_noah.title',
  descriptionKey: 'quest.entries.side_find_noah.desc',
  // 预留标记：后续实装前往广场搜寻救回诺亚时，仅给予少量好感（+3）
  reserve: { plannedRescueAffectionDelta: 3, searchTarget: 'central_plaza' },
};

export default quest;
