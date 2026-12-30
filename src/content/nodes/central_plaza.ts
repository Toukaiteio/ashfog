import { action } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('central_plaza', {
  seenFlag: 'plaza_visited',
  revisits: ['plaza_visited'],
  choices: [
    action('plaza_salvage_signs', 15, { items: { scrap_wood: 1, mat_tape: 1 } }),
    action('plaza_collect_shards', 12, { items: { stone_shard: 1, mat_dust: 1 }, stats: { corruption: 3 } }),
    action('plaza_check_steps', 10, { once: 'plaza_steps_checked', items: { souvenir_badge: 1, mat_paper: 2 } }),
    action('plaza_check_stalls', 15, { daily: true, items: { rations: 1, clean_water: 1, bandage: 1 } }),
  ],
});
