import type { GlossaryEntry } from '../../core/glossary';

const entry: GlossaryEntry = {
  id: 'loc:dorm_area',
  type: 'loc',
  titleKey: 'glossary.entries.dorm_area.title',
  baseDescriptionKey: 'glossary.entries.dorm_area.desc',
  stages: [
    { id: 'after_disaster', textKey: 'glossary.entries.dorm_area.stage_after_disaster' },
  ],
};

export default entry;
