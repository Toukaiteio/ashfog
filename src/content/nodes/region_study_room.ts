import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_study_room', {
  revisits: ['study_lamp_fixed', 'frag_tower_2'],
  choices: [
    regionAction('study_search_paper', 12, { items: { mat_paper: 2 } }),
    regionAction('study_search_shard', 12, { items: { stone_shard: 1 } }),
    action('study_read_notes', 15, {
      once: 'frag_tower_2', flags: ['landmark_sr_notes_done', 'saw_north_flow_sketch'],
      items: { observation_notes: 1, souvenir_bookmark: 1 },
    }),
    regionRepair('study_fix_lamp', 20, 'study_lamp_fixed', { stone_shard: 2 }),
    action('study_copy_staff', 20, {
      once: 'craft_glimmer_staff_unlocked', condition: has('study_lamp_fixed'), spend: { mat_paper: 1 },
    }),
    action('study_read', 15, { condition: has('study_lamp_fixed'), stats: { aether: 10 } }),
  ],
});
