import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_keeper_room', {
  revisits: ['keeper_lamp_fixed', 'keeper_found_spare_key'],
  choices: [
    regionAction('keeper_search_mail', 15, { items: { parcel_old: 1 } }),
    regionAction('keeper_search_key', 10, {
      once: 'keeper_found_spare_key', condition: { not: { hasItem: 'dorm_spare_key' } },
      items: { dorm_spare_key: 1 }, flags: ['can_unlock_307', 'has_rooftop_key'],
    }),
    action('keeper_read_patrol', 10, { once: 'frag_patrol_1', flags: ['read_ward_log'], items: { mat_paper: 1 } }),
    regionRepair('keeper_fix_lamp', 20, 'keeper_lamp_fixed', { stone_shard: 2 }),
    action('keeper_safe_box', 15, {
      once: 'landmark_kp_safe_box_done', condition: has('keeper_lamp_fixed'),
      items: { parcel_old: 1, stone_shard: 2, souvenir_bookmark: 1 }, flags: ['read_ward_decay_record'],
    }),
    action('keeper_sort_mail', 10, { condition: has('keeper_lamp_fixed'), items: { mat_paper: 2, mat_tape: 1 } }),
  ],
});
