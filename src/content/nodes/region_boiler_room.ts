import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_boiler_room', {
  revisits: ['boiler_pipe_fixed', 'has_sewer_map'],
  choices: [
    regionAction('boiler_search_metal', 15, { items: { mat_metal: 1, mat_copper: 1 } }),
    regionAction('boiler_search_core', 15, { items: { mat_dust: 1, scrap_lampcore: 1 } }),
    action('boiler_unwind_wire', 12, { items: { mat_wire: 1 } }),
    action('boiler_sewer_plan', 15, {
      once: 'landmark_bl_sewer_map_done', flags: ['has_sewer_map', 'boiler_route_known'],
      items: { heater_furnace: 1, mat_metal: 2, mat_copper: 2 },
    }),
    regionRepair('boiler_fix_pipe', 30, 'boiler_pipe_fixed', { mat_metal: 2, mat_tape: 1 }),
    action('boiler_warm_milk', 6, { condition: has('boiler_pipe_fixed'), spend: { milk: 1 }, items: { warm_milk: 1 } }),
    action('boiler_warm_up', 15, { condition: has('boiler_pipe_fixed'), stats: { hp: 6, aether: 4 } }),
  ],
});
