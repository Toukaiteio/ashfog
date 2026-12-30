import { action, discovery, dogEncounter, has, missing, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('teaching_corridor', {
  revisits: [['teach_lamp_fixed', 'teach_window_sealed'], 'teach_lamp_fixed', 'teach_window_sealed'],
  choices: [
    regionAction('teach_search_crystal', 15, {
      condition: missing('teach_window_sealed'), stats: { corruption: 5 }, items: { stone_shard: 1 },
    }),
    action('teach_sort_sill', 12, { condition: has('teach_window_sealed'), items: { stone_shard: 1, mat_dust: 1 } }),
    action('teach_salvage_parts', 15, { items: { mat_wire: 1, scrap_lampcore: 1 } }),
    regionAction('teach_search_locker', 10, {
      once: 'teach_locker_307_opened', condition: has('found_locker_307_clue'), items: { rations: 2, distilled_water: 1 },
    }),
    action('teach_read_handout', 10, { once: 'frag_tower_1', items: { mat_paper: 2 } }),
    discovery('hidden_tower_record', { pure_crystal: 2, stone_shard: 2 }),
    dogEncounter('teach_stair_dog', 'teach_window_sealed'),
    regionRepair('teach_fix_lamp', 25, 'teach_lamp_fixed', { stone_shard: 2, mat_wire: 1 }),
    regionRepair('teach_seal_window', 25, 'teach_window_sealed', { waxed_cloth: 1, mat_tape: 1 }),
    action('teach_pick_crystal', 20, { condition: has('teach_lamp_fixed'), items: { pure_crystal: 1 } }),
    action('teach_rest', 15, {
      condition: { all: [has('teach_lamp_fixed'), has('teach_window_sealed')] }, stats: { hp: 5, aether: 8 },
    }),
  ],
});
