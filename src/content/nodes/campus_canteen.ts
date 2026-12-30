import { action, has, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_canteen', {
  revisits: ['canteen_stove_fixed', 'canteen_sideboard_opened'],
  choices: [
    action('canteen_gather_grain', 15, { items: { rations: 1 } }),
    action('canteen_check_pantry', 15, { items: { jerky: 1, clean_water: 1 } }),
    action('canteen_open_sideboard', 12, { once: 'canteen_sideboard_opened', items: { burner: 1, coarse_soap: 2 } }),
    repair('canteen_fix_stove', 30, 'canteen_stove_fixed', { mat_metal: 2, mat_wire: 1 }),
    action('canteen_cook', 10, {
      condition: has('canteen_stove_fixed'), spend: { rations: 1, clean_water: 1 }, items: { hot_meal: 1 },
    }),
    action('canteen_share_soup', 15, {
      condition: has('canteen_stove_fixed'), daily: true, stats: { hunger: 15, thirst: 10, hp: 4 },
    }),
  ],
});
