import { action, has, regionAction, regionRepair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_clinic_wing', {
  revisits: ['clinic_bench_fixed', 'frag_parcel_1'],
  choices: [
    regionAction('clinic_search_herb', 15, { items: { bandage: 1, herb: 1 } }),
    regionAction('clinic_search_water', 15, { items: { distilled_water: 2 } }),
    action('clinic_sort_mint', 12, { items: { mint_pack: 1, clean_linen: 1 } }),
    action('clinic_check_manifest', 10, { once: 'frag_parcel_1', items: { mat_paper: 1 } }),
    action('clinic_open_cabinet', 15, {
      once: 'landmark_clinic_cabinet_done', items: { mortar: 1, herb: 2, distilled_water: 2, bandage: 2 },
    }),
    regionRepair('clinic_fix_bench', 25, 'clinic_bench_fixed', { distilled_water: 1, bandage: 1 }),
    action('clinic_dress_wound', 10, { condition: has('clinic_bench_fixed'), spend: { bandage: 1 }, stats: { hp: 32, corruption: -2 } }),
    action('clinic_grind_powder', 8, {
      condition: has('clinic_bench_fixed'), spend: { herb: 1, mat_dust: 2 }, items: { fog_powder: 1 },
    }),
  ],
});
