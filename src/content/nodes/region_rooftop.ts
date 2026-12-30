import { action, has, missing, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_rooftop', {
  revisits: ['rooftop_lamp_fixed', 'has_fog_tide_map'],
  choices: [
    regionAction('rooftop_collect_water', 12, { condition: missing('rooftop_lamp_fixed'), items: { clean_water: 1 } }),
    regionAction('rooftop_observe', 10, {
      once: 'frag_tower_3', flags: ['saw_tide_direction'], logKey: 'ai_sites.log.rooftop_observe',
      stats: { corruption: 2 }, items: { stone_shard: 1 },
    }),
    action('rooftop_trace_map', 15, {
      once: 'landmark_rt_fog_map_done', flags: ['has_fog_tide_map'], items: { mat_copper: 2, clean_water: 2 },
    }),
    action('rooftop_sort_parts', 15, { items: { mat_wire: 1, stone_shard: 1 }, stats: { corruption: 2 } }),
    regionRepair('rooftop_fix_lamp', 25, 'rooftop_lamp_fixed', { stone_shard: 2, mat_wire: 1 }),
    action('rooftop_draw_water', 10, { condition: has('rooftop_lamp_fixed'), items: { clean_water: 2 } }),
    action('rooftop_watch', 12, {
      condition: has('rooftop_lamp_fixed'), daily: true, stats: { aether: 10, corruption: -3 },
    }),
  ],
});
