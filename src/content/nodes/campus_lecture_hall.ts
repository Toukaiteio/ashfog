import { action, has, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_lecture_hall', {
  revisits: ['lecture_array_fixed', 'lecture_drawer_searched'],
  choices: [
    action('lecture_sort_handouts', 10, { items: { mat_paper: 2 } }),
    action('lecture_salvage_seats', 15, { items: { mat_wire: 1, mat_copper: 1 } }),
    action('lecture_open_drawer', 12, { once: 'lecture_drawer_searched', items: { mat_dust: 2, stone_shard: 2 } }),
    repair('lecture_fix_array', 30, 'lecture_array_fixed', { mat_copper: 1, mat_wire: 1, stone_shard: 2 }),
    action('lecture_focus', 15, { condition: has('lecture_array_fixed'), stats: { aether: 12 } }),
    action('lecture_charge_stone', 15, {
      condition: has('lecture_array_fixed'), spend: { stone_shard: 2 }, items: { ember_stone: 1 },
    }),
  ],
});
