import { action, discovery, dogEncounter, has, missing, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_shop', {
  revisits: [['shop_shutter_fixed', 'shop_lamp_fixed'], 'shop_shutter_fixed', 'shop_lamp_fixed'],
  choices: [
    regionAction('shop_scavenge_food', 15, {
      condition: missing('shop_shutter_fixed'), stats: { corruption: 2 }, items: { rations: 1, milk: 1 },
    }),
    action('shop_sort_food', 12, { condition: has('shop_shutter_fixed'), items: { rations: 1, milk: 1 } }),
    regionAction('shop_scavenge_junk', 15, { items: { mat_tape: 1, campus_junk: 1 } }),
    action('shop_parcel_slip', 10, { once: 'frag_parcel_2', items: { parcel_old: 1, souvenir_mint: 1 } }),
    discovery('hidden_sorting_corner', { parcel_old: 2, distilled_water: 2, rations: 2 }),
    dogEncounter('shop_fight_dog', 'shop_shutter_fixed'),
    regionRepair('shop_fix_shutter', 25, 'shop_shutter_fixed', { mat_metal: 1, mat_tape: 1 }),
    regionRepair('shop_fix_lamp', 20, 'shop_lamp_fixed', { stone_shard: 2 }),
    action('shop_medkit', 12, {
      once: 'landmark_shop_medkit_done', condition: has('shop_lamp_fixed'),
      items: { mortar: 1, bandage: 1, distilled_water: 2 },
    }),
    action('shop_check_backroom', 15, { condition: has('shop_lamp_fixed'), items: { distilled_water: 1, clean_linen: 1 } }),
  ],
});
