import { action, has, missing, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('campus_fountain', {
  revisits: ['fountain_bed_fixed', 'fountain_tools_found'],
  choices: [
    action('fountain_draw_water', 12, { items: { clean_water: 1 } }),
    action('fountain_pick_herb', 15, { condition: missing('fountain_bed_fixed'), items: { herb: 1 } }),
    action('fountain_tools', 12, { once: 'fountain_tools_found', items: { resin_glue: 1, waxed_cloth: 1, mint_pack: 1 } }),
    repair('fountain_fix_bed', 25, 'fountain_bed_fixed', { resin_glue: 1, waxed_cloth: 1 }),
    action('fountain_harvest', 12, { condition: has('fountain_bed_fixed'), items: { herb: 1, mint_pack: 1 } }),
    action('fountain_trim_mint', 15, { condition: has('fountain_bed_fixed'), daily: true, items: { herb: 2, mint_pack: 2 } }),
  ],
});
