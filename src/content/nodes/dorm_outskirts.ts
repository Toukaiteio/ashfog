import { action, discovery, dogEncounter, has, missing, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('dorm_outskirts', {
  env: [{ labelKey: 'world.env.key.fog', keyKey: 'world.env.key.fog', valueKey: 'explore.intel.fog_low', icon: 'cloud-fog', tone: 'safe' }],
  revisits: [['outskirts_lamp_fixed', 'outskirts_wall_fixed'], 'outskirts_lamp_fixed', 'outskirts_wall_fixed'],
  choices: [
    regionAction('outskirts_gather_herb', 15, {
      condition: missing('outskirts_wall_fixed'), stats: { corruption: 3 }, items: { herb: 1 },
    }),
    action('outskirts_gather_sheltered', 12, { condition: has('outskirts_wall_fixed'), items: { herb: 1 } }),
    regionAction('outskirts_scavenge_brick', 15, { stats: { corruption: 3 }, items: { stone_shard: 1 } }),
    regionAction('outskirts_search_shelf', 10, {
      once: 'outskirts_shelf_searched', items: { milk: 1, rations: 1 },
      extra: [{ type: 'unlockAchievement', id: 'ach_physical_repair' }],
    }),
    regionAction('outskirts_read_flyer', 5, {
      once: 'found_locker_307_clue', extra: [{ type: 'unlockGlossary', entryId: 'term:locker_307' }],
    }),
    action('outskirts_porch_note', 8, { once: 'frag_patrol_2' }),
    action('outskirts_lamp_pile', 15, {
      once: 'landmark_os_lamp_done', items: { scrap_lampcore: 2, stone_shard: 2, mat_metal: 1 },
    }),
    discovery('hidden_guard_stash', { sewing_kit: 1, mat_tape: 2, stone_shard: 3, bandage: 2 }),
    dogEncounter('outskirts_fight_dog', 'outskirts_wall_fixed', 'explore.node.region_ops.outskirts_fight_dog'),
    regionRepair('outskirts_fix_lamp', 25, 'outskirts_lamp_fixed', { stone_shard: 2 }),
    regionRepair('outskirts_fix_wall', 30, 'outskirts_wall_fixed', { scrap_wood: 1, mat_tape: 1 }),
    regionAction('outskirts_rest', 20, { condition: has('outskirts_lamp_fixed'), stats: { hp: 6, aether: 6 } }),
  ],
});
