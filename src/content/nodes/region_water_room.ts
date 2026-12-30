import { action, has, missing, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_water_room', {
  revisits: ['water_valve_fixed'],
  choices: [
    regionAction('water_collect', 10, { condition: missing('water_valve_fixed'), items: { clean_water: 1 } }),
    regionAction('water_collect_fixed', 10, {
      labelKey: 'explore.node.region_ops.water_collect', condition: has('water_valve_fixed'), items: { clean_water: 2 },
    }),
    regionAction('water_search_cloth', 12, { items: { clean_linen: 1 } }),
    action('water_find_soap', 10, { items: { coarse_soap: 1, mat_cloth: 1 } }),
    regionRepair('water_fix_valve', 20, 'water_valve_fixed', { mat_metal: 1, mat_tape: 1 }),
    action('water_rinse', 10, { condition: has('water_valve_fixed'), spend: { coarse_soap: 1 }, stats: { corruption: -4 } }),
  ],
});
