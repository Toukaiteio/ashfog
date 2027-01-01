import { action, dogEncounter, has } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('exile_drain_room', {
  seenFlag: 'exile_started',
  revisits: ['exile_dead_end_stable', 'found_vera_group_clue'],
  choices: [
    action('drain_collect_water', 15, { items: { clean_water: 1 } }),
    action('drain_search_bend', 25, { items: { waxed_cloth: 1, mat_tape: 2, jerky: 1 } }),
    action('drain_cache', 15, {
      once: 'landmark_ex_drain_cache_done', items: { rations: 2, clean_water: 2, stone_shard: 2 },
    }),
    action('drain_survey', 30, { once: 'found_vera_group_clue' }),
    {
      ...action('drain_calibrate', 15, {
        once: 'exile_dead_end_stable', flags: ['exile_anchor_lit'],
        condition: { all: [{ hasItem: 'anchor_lamp' }, { knowsSpell: 'glimmer_bolt' }] },
        stats: { corruption: -6 },
      }),
      manaCost: 6,
      spellId: 'micro_bolt',
      afterTextEffects: [{ type: 'practiceSpell', spellId: 'micro_bolt' }],
    },
    dogEncounter('drain_drive_dog', 'exile_dead_end_stable'),
    action('drain_rest', 20, { condition: has('exile_dead_end_stable'), stats: { hp: 8, aether: 6 } }),
    {
      id: 'exile_travel_outskirts', labelKey: 'expansion.map.dorm_outskirts', echoLog: false, advancesStory: true,
      effects: [{ type: 'advanceTime', minutes: 25 }, { type: 'gotoNode', nodeId: 'dorm_outskirts' }],
    },
  ],
});
