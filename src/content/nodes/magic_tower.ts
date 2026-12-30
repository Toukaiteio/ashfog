import { action } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('magic_tower', {
  seenFlag: 'tower_steps_visited',
  revisits: ['tower_steps_visited'],
  choices: [
    action('tower_collect_dust', 12, { items: { stone_shard: 1, mat_dust: 2 }, stats: { corruption: 4 } }),
    action('tower_sort_fittings', 15, { items: { mat_copper: 1, mat_wire: 1 }, stats: { corruption: 3 } }),
    action('tower_check_toolcase', 10, { once: 'tower_toolcase_checked', items: { scrap_device: 1, resin_glue: 2 } }),
    action('tower_pick_crystal', 20, { daily: true, items: { pure_crystal: 1, ember_stone: 1 }, stats: { corruption: 6 } }),
  ],
});
