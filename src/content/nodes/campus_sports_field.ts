import { action, dogEncounter, has, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_sports_field', {
  revisits: ['track_cleared', 'track_kit_searched'],
  choices: [
    action('track_collect_tape', 12, { items: { mat_tape: 1, mat_cloth: 1 } }),
    action('track_salvage_hurdles', 15, { items: { scrap_wood: 1, mat_metal: 1 } }),
    action('track_open_kit', 10, { once: 'track_kit_searched', items: { energy_can: 1, bandage: 2 } }),
    dogEncounter('track_drive_dog', 'track_cleared'),
    repair('track_clear_lane', 25, 'track_cleared', { mat_tape: 2, scrap_wood: 1 }),
    action('track_warm_up', 15, { condition: has('track_cleared'), stats: { hp: 7, aether: 5, thirst: -2 } }),
    action('track_check_supplies', 12, { condition: has('track_cleared'), daily: true, items: { energy_can: 1, clean_water: 1 } }),
  ],
});
