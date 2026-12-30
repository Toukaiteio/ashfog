import { action, dogEncounter, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_bleachers', {
  revisits: ['bleachers_fence_fixed', 'landmark_bleachers_whistle_done'],
  choices: [
    regionAction('bleachers_search_tape', 15, { items: { mat_tape: 1 } }),
    regionAction('bleachers_search_wood', 15, { items: { scrap_wood: 1, mat_metal: 1 } }),
    action('bleachers_whistle_box', 15, {
      once: 'landmark_bleachers_whistle_done', items: { brass_whistle: 1, wooden_stick: 1, waxed_cloth: 1, mat_tape: 2 },
    }),
    dogEncounter('bleachers_drive_dog', 'bleachers_fence_fixed'),
    regionRepair('bleachers_fix_fence', 30, 'bleachers_fence_fixed', { mat_tape: 2, waxed_cloth: 1 }),
    action('bleachers_gear', 15, { condition: has('bleachers_fence_fixed'), items: { wooden_stick: 1, mat_cloth: 2 } }),
  ],
});
