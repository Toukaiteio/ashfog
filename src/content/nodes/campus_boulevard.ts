import { action, has, missing, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_boulevard', {
  revisits: ['boulevard_lamp_fixed', 'boulevard_cart_searched'],
  choices: [
    action('boulevard_coil_wire', 12, { items: { mat_wire: 1 } }),
    action('boulevard_collect_shards', 12, {
      condition: missing('boulevard_lamp_fixed'), items: { stone_shard: 1 }, stats: { corruption: 2 },
    }),
    action('boulevard_check_cart', 10, { once: 'boulevard_cart_searched', items: { scrap_device: 1, mat_copper: 2 } }),
    repair('boulevard_fix_lamp', 25, 'boulevard_lamp_fixed', { mat_wire: 1, stone_shard: 2 }),
    action('boulevard_sort_shards', 12, { condition: has('boulevard_lamp_fixed'), items: { stone_shard: 1, mat_dust: 1 } }),
    action('boulevard_sort_parts', 15, { condition: has('boulevard_lamp_fixed'), items: { mat_copper: 1, scrap_lampcore: 1 } }),
  ],
});
