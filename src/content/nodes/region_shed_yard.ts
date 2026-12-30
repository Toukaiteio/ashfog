import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_shed_yard', {
  revisits: ['shed_awning_fixed', 'landmark_shed_cart_done'],
  choices: [
    regionAction('shed_search_cloth', 15, { items: { waxed_cloth: 1, mat_tape: 1 } }),
    regionAction('shed_search_metal', 15, { items: { mat_metal: 1, scrap_wood: 1, mat_wire: 1 } }),
    action('shed_unload_cart', 15, {
      once: 'landmark_shed_cart_done', items: { waxed_cloth: 2, mat_tape: 2, resin_glue: 1 },
    }),
    action('shed_collect_resin', 12, { items: { resin_glue: 1 } }),
    regionRepair('shed_fix_awning', 30, 'shed_awning_fixed', { waxed_cloth: 2, mat_tape: 2 }),
    action('shed_sort_lamps', 15, { condition: has('shed_awning_fixed'), items: { scrap_device: 1, mat_wire: 1 } }),
  ],
});
