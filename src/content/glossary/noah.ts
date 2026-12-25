import type { GlossaryEntry } from '../../core/glossary';

const entry: GlossaryEntry = {
  id: 'npc:noah',
  type: 'npc',
  titleKey: 'glossary.entries.noah.title',
  baseDescriptionKey: 'glossary.entries.noah.desc',
  stages: [
    {
      id: 'close_friend',
      textKey: 'glossary.entries.noah.stage_close_friend',
      unlockWhenRelationship: 'friend',
    },
  ],
  linkedNpcId: 'noah',
};

export default entry;
