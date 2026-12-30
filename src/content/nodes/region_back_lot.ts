import { action, has, repair } from '../campus/actions';
import { campusSite } from '../campus/site';

export default campusSite('region_back_lot', {
  revisits: ['back_lot_patrolled'],
  choices: [
    // 艾琳搜救链用这个 id 推进第三阶段，巡查后也必须保留。
    action('back_lot_explore', 15, { labelKey: 'expansion.node.back_lot.c_explore', items: { herb: 1 } }),
    action('back_lot_gather_wood', 15, { items: { scrap_wood: 1, mat_tape: 1 } }),
    action('back_lot_check_wall', 10, { once: 'back_lot_wall_searched', items: { waxed_cloth: 1, bandage: 1 } }),
    repair('back_lot_patrol', 25, 'back_lot_patrolled', { scrap_wood: 1, mat_tape: 1 }),
    action('back_lot_follow_markers', 15, { condition: has('back_lot_patrolled'), items: { herb: 2, mint_pack: 1 } }),
    {
      id: 'back_lot_return_hall', labelKey: 'explore.map.dorm_hall', advancesStory: true,
      echoLog: false, hideEffectBadges: true, effects: [{ type: 'gotoNode', nodeId: 'dorm_hall' }],
    },
  ],
});
