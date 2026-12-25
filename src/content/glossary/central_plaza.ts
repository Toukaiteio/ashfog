import type { GlossaryEntry } from '../../core/glossary';

const entry: GlossaryEntry = {
  id: 'loc:central_plaza',
  type: 'loc',
  titleKey: 'glossary.entries.central_plaza.title',
  baseDescriptionKey: 'glossary.entries.central_plaza.desc',
  stages: [
    { id: 'magic_tower_site', textKey: 'glossary.entries.central_plaza.stage_magic_tower_site' },
    { id: 'after_disaster', textKey: 'glossary.entries.central_plaza.stage_after_disaster' },
  ],
};

export default entry;
