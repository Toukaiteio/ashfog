import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_corridor_dorm', {
  revisits: ['corridor_door_fixed', 'landmark_cr_room307_done'],
  choices: [
    regionAction('corridor_dorm_search', 15, { items: { scrap_cloth: 1, mat_tape: 1 } }),
    regionAction('corridor_dorm_food', 12, { once: 'corridor_dorm_food_taken', items: { rations: 1 } }),
    action('corridor_check_307', 5, { once: 'corridor_307_checked', condition: { not: { hasItem: 'dorm_spare_key' } } }),
    action('corridor_room_307', 20, {
      once: 'landmark_cr_room307_done', condition: { hasItem: 'dorm_spare_key' },
      items: { spare_coat: 1, mat_tape: 2, rations: 2, scrap_wood: 1, mat_cloth: 2 },
    }),
    regionRepair('corridor_dorm_fix_door', 20, 'corridor_door_fixed', { mat_tape: 1, scrap_wood: 1 }),
    action('corridor_sort_linen', 12, { condition: has('corridor_door_fixed'), items: { mat_cloth: 2, clean_linen: 1 } }),
  ],
});
