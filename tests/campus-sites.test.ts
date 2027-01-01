import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { UNIFIED_WORLD_NODES } from '../src/content/exploreMaps/maps/unifiedWorld';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { evaluateCondition } from '../src/core/ConditionEvaluator';
import { getAccessibleItemCount } from '../src/core/itemRouting';
import { LORE_FRAGMENT_SETS } from '../src/core/systems/config';

const reg = createContentRegistry('zh-CN');
const newSites = [
  'oran_south_gate', 'campus_boulevard', 'campus_canteen', 'campus_fountain',
  'campus_lecture_hall', 'campus_sports_field', 'central_plaza', 'magic_tower',
];
const sites = UNIFIED_WORLD_NODES.filter((point) =>
  newSites.includes(point.nodeId) || point.nodeId.startsWith('region_') ||
  ['dorm_outskirts', 'teaching_corridor', 'campus_shop', 'exile_drain_room'].includes(point.nodeId),
).map((point) => reg.nodes.get(point.nodeId));

function at(nodeId: string) {
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.player.flags.prologue_completed = true;
    s.locationId = nodeId;
    s.time = 12 * 60;
    s.inventory = {};
    s.questItems = {};
  });
  const choose = (choiceId: string) => engine.dispatch({ type: 'CHOOSE', choiceId });
  const state = () => engine.store.getState();
  const move = (id: string) => engine.effects.dispatch([{ type: 'gotoNode', nodeId: id }]);
  return { engine, choose, state, move };
}

describe('校园定点行动', () => {
  it.each(newSites)('%s 与统一地图对应，有实际出口、定点物资和回访正文', (nodeId) => {
    const point = UNIFIED_WORLD_NODES.find((entry) => entry.nodeId === nodeId)!;
    const node = reg.nodes.get(nodeId);
    expect(node.mapNodeId).toBe(point.id);
    expect(node.phase).toBe('world');
    expect(reg.t(node.titleKey)).toBe(point.label);
    expect(node.world?.exits.some((exit) => exit.targetNodeId && reg.nodes.has(exit.targetNodeId))).toBe(true);
    expect(node.textKeys[0]).toMatch(/^ai_sites\./);
    expect(node.textVariants?.length).toBeGreaterThan(0);
    expect(node.choices.some((c) => !c.condition && c.effects.some((e) => e.type === 'addItem'))).toBe(true);
  });

  it('修复耗材都有不依赖修复或一次性发现的固定来源，旧工具和物资可在地点获得', () => {
    const choices = sites.flatMap((node) => node.choices).filter((c) => !c.id.startsWith('grid_'));
    const drops = (rows: typeof choices) => new Set(rows.flatMap((c) => c.effects.flatMap((e) => e.type === 'addItem' ? [e.itemId] : [])));
    const renewable = drops(choices.filter((c) => !c.condition));
    expect(renewable.has('mat_wire')).toBe(true);
    for (const choice of choices.filter((c) => c.showWhenLocked)) {
      for (const e of choice.effects) if (e.type === 'removeItem') expect(renewable.has(e.itemId), e.itemId).toBe(true);
    }
    const available = drops(choices);
    for (const item of [
      'sewing_kit', 'mortar', 'burner', 'heater_furnace', 'brass_whistle', 'observation_notes', 'spare_coat',
      'dorm_spare_key', 'mat_copper', 'mat_cloth', 'resin_glue', 'clean_linen', 'coarse_soap', 'mint_pack',
      'wooden_stick', 'pure_crystal', 'scrap_device', 'jerky', 'souvenir_mint', 'souvenir_bookmark', 'souvenir_badge',
    ]) expect(available.has(item), item).toBe(true);
  });

  it.each([
    ['region_water_room', 'water_fix_valve', 'water_valve_fixed', 'water_collect_fixed'],
    ['region_corridor_dorm', 'corridor_dorm_fix_door', 'corridor_door_fixed', 'corridor_sort_linen'],
    ['region_keeper_room', 'keeper_fix_lamp', 'keeper_lamp_fixed', 'keeper_sort_mail'],
    ['region_boiler_room', 'boiler_fix_pipe', 'boiler_pipe_fixed', 'boiler_warm_up'],
    ['region_study_room', 'study_fix_lamp', 'study_lamp_fixed', 'study_read'],
    ['region_rooftop', 'rooftop_fix_lamp', 'rooftop_lamp_fixed', 'rooftop_draw_water'],
    ['dorm_outskirts', 'outskirts_fix_wall', 'outskirts_wall_fixed', 'outskirts_gather_sheltered'],
    ['dorm_outskirts', 'outskirts_fix_lamp', 'outskirts_lamp_fixed', 'outskirts_rest'],
    ['campus_shop', 'shop_fix_shutter', 'shop_shutter_fixed', 'shop_sort_food'],
    ['campus_shop', 'shop_fix_lamp', 'shop_lamp_fixed', 'shop_check_backroom'],
    ['teaching_corridor', 'teach_fix_lamp', 'teach_lamp_fixed', 'teach_pick_crystal'],
    ['teaching_corridor', 'teach_seal_window', 'teach_window_sealed', 'teach_sort_sill'],
    ['region_clinic_wing', 'clinic_fix_bench', 'clinic_bench_fixed', 'clinic_dress_wound'],
    ['region_shed_yard', 'shed_fix_awning', 'shed_awning_fixed', 'shed_sort_lamps'],
    ['region_bleachers', 'bleachers_fix_fence', 'bleachers_fence_fixed', 'bleachers_gear'],
    ['region_back_lot', 'back_lot_patrol', 'back_lot_patrolled', 'back_lot_follow_markers'],
    ['oran_south_gate', 'gate_fix_post', 'gate_post_fixed', 'gate_rest'],
    ['campus_boulevard', 'boulevard_fix_lamp', 'boulevard_lamp_fixed', 'boulevard_sort_shards'],
    ['campus_canteen', 'canteen_fix_stove', 'canteen_stove_fixed', 'canteen_share_soup'],
    ['campus_fountain', 'fountain_fix_bed', 'fountain_bed_fixed', 'fountain_harvest'],
    ['campus_lecture_hall', 'lecture_fix_array', 'lecture_array_fixed', 'lecture_focus'],
    ['campus_sports_field', 'track_clear_lane', 'track_cleared', 'track_warm_up'],
  ])('%s 的 %s 缺件不可执行，修好后有收益且不能再修', (site, id, flag, benefit) => {
    const { engine, state, choose } = at(site);
    const node = reg.nodes.get(site);
    const fix = node.choices.find((c) => c.id === id)!;
    const costs = fix.effects.filter((e) => e.type === 'removeItem');
    expect(fix.showWhenLocked).toBe(true);
    expect(costs.length).toBeGreaterThan(0);
    const before = state().time;
    expect(choose(id)).toBe(false);
    expect(state().time).toBe(before);
    expect(choose(benefit)).toBe(false);
    engine.store.mutate((s) => {
      for (const cost of costs) s.inventory[cost.itemId] = cost.count ?? 1;
    });
    expect(choose(id)).toBe(true);
    expect(state().time).toBeGreaterThan(before);
    expect(state().player.flags[flag]).toBe(true);
    for (const cost of costs) expect(getAccessibleItemCount(state(), cost.itemId)).toBe(0);
    expect(node.textVariants?.some((v) => evaluateCondition(v.condition, { state: state(), reg }))).toBe(true);
    engine.store.mutate((s) => {
      for (const cost of costs) s.inventory[cost.itemId] = cost.count ?? 1;
    });
    expect(choose(id)).toBe(false);
    expect(choose(benefit)).toBe(true);
  });

  it('钥匙只开寝室，密码只开教学楼柜，两个 307 各领一次', () => {
    const { choose, state, move } = at('region_corridor_dorm');
    expect(choose('corridor_room_307')).toBe(false);
    move('region_keeper_room');
    expect(choose('keeper_search_key')).toBe(true);
    move('region_corridor_dorm');
    expect(choose('corridor_room_307')).toBe(true);
    expect(choose('corridor_room_307')).toBe(false);
    expect(getAccessibleItemCount(state(), 'dorm_spare_key')).toBe(1);
    move('teaching_corridor');
    expect(choose('teach_search_locker')).toBe(false);
    move('dorm_outskirts');
    expect(choose('outskirts_read_flyer')).toBe(true);
    move('teaching_corridor');
    expect(choose('teach_search_locker')).toBe(true);
    expect(choose('teach_search_locker')).toBe(false);
    expect(state().player.flags).toMatchObject({ landmark_cr_room307_done: true, teach_locker_307_opened: true });
  });

  it('排水渠和雾潮草图各取一次，导棍图纸需要阅读灯和草纸', () => {
    const { choose, state, move, engine } = at('region_boiler_room');
    expect(choose('boiler_sewer_plan')).toBe(true);
    expect(choose('boiler_sewer_plan')).toBe(false);
    move('region_keeper_room');
    expect(choose('keeper_search_key')).toBe(true);
    move('region_rooftop');
    expect(choose('rooftop_trace_map')).toBe(true);
    expect(choose('rooftop_trace_map')).toBe(false);
    move('region_study_room');
    expect(choose('study_search_paper')).toBe(true);
    expect(choose('study_copy_staff')).toBe(false);
    engine.store.mutate((s) => { s.inventory.stone_shard = 2; });
    expect(choose('study_fix_lamp')).toBe(true);
    expect(choose('study_copy_staff')).toBe(true);
    expect(choose('study_copy_staff')).toBe(false);
    expect(state().player.flags).toMatchObject({ has_sewer_map: true, has_fog_tide_map: true, craft_glimmer_staff_unlocked: true });
  });

  it.each(LORE_FRAGMENT_SETS)('$setId 的残页逐地收集，拼齐才出现原地点的隐藏发现', (set) => {
    const target = UNIFIED_WORLD_NODES.find((point) => point.id === set.targetRegionId)!.nodeId;
    const { choose, state, move } = at(target);
    for (const page of set.fragmentIds) {
      expect(choose(set.discoveryId)).toBe(false);
      const source = sites.flatMap((node) => node.choices.map((choice) => ({ node, choice })))
        .find(({ choice }) => choice.effects.some((e) => e.type === 'setFlag' && e.key === page))!;
      move(source.node.id);
      expect(choose(source.choice.id)).toBe(true);
      expect(state().player.flags[page]).toBe(true);
      move(target);
    }
    expect(choose(set.discoveryId)).toBe(true);
    expect(choose(set.discoveryId)).toBe(false);
    expect(state().player.flags[`${set.discoveryId}_done`]).toBe(true);
  });

  it('塔外日常隔日才能再领，普通采集不重复写入叙事', () => {
    const { engine, choose, state } = at('magic_tower');
    expect(choose('tower_pick_crystal')).toBe(true);
    expect(choose('tower_pick_crystal')).toBe(false);
    engine.store.mutate((s) => { s.time += 1440; });
    expect(choose('tower_pick_crystal')).toBe(true);
    const action = reg.nodes.get('magic_tower').choices.find((c) => c.id === 'tower_sort_fittings')!;
    expect(action.echoLog).toBe(false);
    expect(action.effects.some((e) => e.type === 'emitLog')).toBe(false);
    expect(choose(action.id)).toBe(true);
    expect(choose(action.id)).toBe(true);
    expect(getAccessibleItemCount(state(), 'mat_wire')).toBe(2);
  });

  it('修好围网后不能再主动引出野犬', () => {
    const { engine, choose, state } = at('region_bleachers');
    engine.store.mutate((s) => { s.player.flags.bleachers_fence_fixed = true; });
    expect(choose('bleachers_drive_dog')).toBe(false);
    expect(state().combat).toBeNull();
    engine.store.mutate((s) => { s.player.flags.bleachers_fence_fixed = false; });
    expect(choose('bleachers_drive_dog')).toBe(true);
    expect(state().combat).not.toBeNull();
  });

  it('巡过空地后仍须继续搜寻才会发现艾琳，带回大厅才完成目标', () => {
    const { engine, state, choose, move } = at('dorm_outskirts');
    engine.effects.dispatch([
      { type: 'setFlag', key: 'back_lot_patrolled', value: true },
      { type: 'setNpcStatus', npcId: 'ailin', status: 'missing' },
      { type: 'startTimedObjective', objectiveId: 'find_ailin' },
    ]);
    move('region_back_lot');
    expect(state().player.flags.chain_find_ailin_stage).toBe(3);
    expect(choose('back_lot_explore')).toBe(true);
    expect(state().player.flags.ailin_found_pending_return).toBe(true);
    expect(state().timedObjectives?.find_ailin.status).toBe('active');
    expect(choose('back_lot_return_hall')).toBe(true);
    expect(state().timedObjectives?.find_ailin.completedBy).toBe('player');
  });

  it('旧排水石室有地图归途，调查、补给不启动旧牌组', () => {
    const { engine, state, choose, move } = at('region_boiler_room');
    engine.store.mutate((s) => { s.player.flags.exile_started = true; });
    move('exile_drain_room');
    expect(engine.travelableExits().some((exit) => exit.targetNodeId === 'region_boiler_room')).toBe(true);
    expect(choose('exile_go_drain_survey')).toBe(false);
    expect(choose('drain_survey')).toBe(true);
    expect(choose('drain_cache')).toBe(true);
    expect(state().player.flags.found_vera_group_clue).toBe(true);
    expect(state()).not.toHaveProperty('exploreDeckV2');
  });
});
