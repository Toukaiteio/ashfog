import { action, has, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('oran_south_gate', {
  revisits: ['gate_post_fixed', 'gate_drawer_searched'],
  choices: [
    action('gate_salvage_barrier', 15, { items: { scrap_wood: 1, mat_metal: 1 } }),
    action('gate_collect_ties', 12, { items: { mat_tape: 1, mat_cloth: 1 } }),
    action('gate_check_drawer', 10, { once: 'gate_drawer_searched', items: { brass_whistle: 1, jerky: 1 } }),
    repair('gate_fix_post', 25, 'gate_post_fixed', { scrap_wood: 2, mat_tape: 1 }),
    action('gate_sort_parcels', 15, { condition: has('gate_post_fixed'), daily: true, items: { parcel_old: 1, rations: 1 } }),
    action('gate_rest', 15, { condition: has('gate_post_fixed'), stats: { hp: 6, aether: 4 } }),
  ],
});
