import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { CAMPUS_WORKS, campusObjective, protectedSite } from '../src/core/systems/campus';
import { roadStoryObjective } from '../src/core/systems/roadStory';
import { buildWorldMapGraph, findWorldMapPath } from '../src/core/systems/worldMap';
import { readProgression } from '../src/core/systems/progression';
import { renderObjectivesHtml } from '../src/ui/questView';
import { isPreviewSceneKey, previewSceneLog } from '../src/ui/AiStoryNotice';
import { getAccessibleItemCount } from '../src/core/itemRouting';
import { deriveEffectBadges } from '../src/core/effectBadges';

let reg: ReturnType<typeof createContentRegistry>;
const engines: GameEngine[] = [];
beforeAll(() => { reg = createContentRegistry('zh-CN'); });
afterEach(() => { for (const engine of engines.splice(0)) engine.stop(); });

function setup(noah = false) {
  const saves = new SaveManager(new MemoryStorageAdapter(), reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false); engine.start(); engine.dispatch({ type: 'NEW_GAME', seed: 107 });
  engines.push(engine);
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = 'poplar_academy'; s.time = 8 * 1440 + 7 * 60;
    Object.assign(s.player.flags, { prologue_completed: true, campus_restored: true, homecoming_planned: true,
      homecoming_departed: true, homecoming_arrived: true, family_reunited: true, poplar_register_read: true,
      poplar_fault_traced: true, poplar_shelter_ready: true, poplar_branch_isolated: true, poplar_restored: true,
      noah_awake: noah, noah_homeward: noah });
    s.quests.main_restore_poplar = { status: 'completed', acceptedAt: 0, completedAt: s.time };
    s.npcs.noah.status = noah ? 'normal' : 'estranged';
    s.npcs.noah.met = noah; s.npcs.noah.permanentlyRemoved = !noah; s.npcs.noah.isCompanion = false;
    s.npcs.noah.attitude = s.npcs.noah.affection = noah ? 65 : 15;
    s.inventory.rations = 12; s.inventory.clean_water = 12;
    s.stats.hunger = s.stats.thirst = s.stats.hp = 100; s.stats.corruption = 0;
    s.unlockedHud.map = true;
  });
  const state = () => engine.store.getState();
  const sustain = () => {
    if (state().stats.hunger < 50) engine.dispatch({ type: 'USE_ITEM', itemId: 'rations' });
    if (state().stats.thirst < 50) engine.dispatch({ type: 'USE_ITEM', itemId: 'clean_water' });
  };
  const choose = (id: string, waitForText = false) => {
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: id, waitForText }), `${state().locationId}: ${id}`).toBe(true);
    if (!waitForText) sustain();
  };
  const move = (targetNodeId: string) => {
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId }), `${state().locationId} -> ${targetNodeId}`).toBe(true);
    // 道路现在有真实中途落点。沿主线选择绕行，继续原路线，不跳过新系统。
    for (let step = 0; state().journey && step < 80; step++) {
      const journey = state().journey!;
      if (journey.status === 'encounter') expect(engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'detour' })).toBe(true);
      else if (journey.status === 'paused') expect(engine.dispatch({ type: 'TRAVEL_RESUME' })).toBe(true);
      else throw new Error(`Unexpected travel status: ${journey.status}`);
    }
    expect(state().locationId).toBe(targetNodeId);
    expect(state().journey).toBeUndefined();
    sustain();
  };
  const waitFor = (id: string) => {
    for (let i = 0; i < 48 && !engine.choiceViews().some(v => v.choice.id === id && v.enabled); i++) {
      choose(['magic_tower', 'campus_lecture_hall'].includes(state().locationId) ? 'main_wait_teacher' : 'hc_wait');
    }
    expect(engine.choiceViews().some(v => v.choice.id === id && v.enabled), id).toBe(true);
  };
  const firstChapter = () => {
    move('poplar_station'); choose('main_start_roads'); move('poplar_library'); choose('main_copy_roster');
    move('poplar_station'); waitFor('main_poplar_to_qinghe'); choose('main_poplar_to_qinghe');
    move('qinghe_town'); choose('main_qinghe_report'); move('qinghe_station'); choose('main_qinghe_lamps');
    waitFor('main_qinghe_to_oran'); choose('main_qinghe_to_oran'); choose('main_deliver_reports');
  };
  return { engine, saves, state, choose, move, waitFor, firstChapter };
}

describe('主线续篇：三地联络、停魔调查与恢复护送', () => {
  it('修复白杨镇的旧进度直接出现新入口，接取和推进都等到正文读完', () => {
    const { engine, saves, state, choose, move } = setup();
    saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(campusObjective(state())?.mapNodeId).toBe('poplar_station');
    expect(renderObjectivesHtml(reg, state())).toContain('灯亮以后，消息还没到');
    move('poplar_station'); choose('main_start_roads', true);
    expect(state().quests.main_link_settlements).toBeUndefined();
    expect(state().player.flags.roads_started).toBeUndefined();
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'poplar_library' })).toBe(false);
    saves.save('manual_2', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_2' });
    expect(previewSceneLog(state().log)?.[0].key).toBe('ai_main.start_1');
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().quests.main_link_settlements.status).toBe('active');
    expect(renderObjectivesHtml(reg, state())).toContain('阶段 0 / 4');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'main_start_roads' })).toBe(false);
  });

  it.each(['main_reserve_lamps', 'main_deliver_medicine'])('%s 分支能沿真实地图与车站走完整段主线，诺亚永久离场也不会卡关', priority => {
    const { engine, saves, state, choose, move, waitFor, firstChapter } = setup(false);
    firstChapter();
    expect(state().quests.main_link_settlements.status).toBe('completed');
    expect(state().quests.main_trace_outage.status).toBe('active');
    move('magic_tower'); waitFor('main_tower_records'); choose('main_tower_records');
    move('campus_lecture_hall'); waitFor('main_test_model'); choose('main_test_model');
    expect(state().player.flags.academy_enrolled).toBeUndefined();
    move('oran_station'); choose('main_hear_plan'); choose(priority);
    const other = priority === 'main_reserve_lamps' ? 'main_deliver_medicine' : 'main_reserve_lamps';
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: other })).toBe(false);
    waitFor('main_trial_route'); choose('main_trial_route');
    expect(state().locationId).toBe('poplar_station');
    expect(state().quests.main_trace_outage.status).toBe('completed');
    expect(state().quests.main_reopen_routes.status).toBe('active');
    expect(state().log.some(entry => entry.key === (priority === 'main_reserve_lamps' ? 'ai_main.trial_lamps' : 'ai_main.trial_medicine'))).toBe(true);
    move('poplar_academy'); choose('main_poplar_handover');
    move('poplar_station'); waitFor('main_poplar_to_qinghe'); choose('main_poplar_to_qinghe');
    move('qinghe_town'); choose('main_qinghe_handover');
    move('qinghe_station'); waitFor('main_qinghe_to_oran'); choose('main_qinghe_to_oran');
    choose('main_open_routes');
    expect(state().quests.main_reopen_routes.status).toBe('active');
    move('campus_lecture_hall'); waitFor('main_term_report'); choose('main_term_report', true);
    expect(state().player.flags.routes_epilogue).toBeUndefined();
    saves.save('manual_4', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_4' });
    expect(state().pendingChoiceText?.choiceId).toBe('main_term_report');
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().quests.main_reopen_routes.status).toBe('completed');
    expect(state().player.flags.routes_epilogue).toBe(true);
    expect(state().npcs.noah.permanentlyRemoved).toBe(true);
    expect(state().partnerships?.partners.noah).toBeUndefined();
    expect(state().log.some(entry => entry.key === 'ai_main.epilogue_noah')).toBe(false);
    expect(state().player.flags.qinghe_restored).toBeUndefined();
    expect(renderObjectivesHtml(reg, state())).toContain('护送队已恢复，生活继续');
    expect(state().phase).toBe('world');
    expect(state().stats.hp).toBeGreaterThan(0);
    const experience = readProgression(state()).experience;
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'main_term_report' })).toBe(false);
    expect(readProgression(state()).experience).toBe(experience);
  });

  it('不能跳过名单、落脚灯、教具验证或两镇交接直接通关', () => {
    const { engine, state, choose, move } = setup();
    move('poplar_station');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'main_poplar_to_qinghe' })).toBe(false);
    choose('main_start_roads');
    engine.store.mutate(s => { s.locationId = 'oran_station'; });
    for (const id of ['main_deliver_reports', 'main_hear_plan', 'main_reserve_lamps', 'main_trial_route', 'main_open_routes']) {
      expect(engine.dispatch({ type: 'CHOOSE', choiceId: id })).toBe(false);
    }
    expect(state().quests.main_link_settlements.status).toBe('active');
    expect(state().player.flags.outage_trial_done).toBeUndefined();
  });

  it('选择方案的正文与试走结算存读档不串支、不重复发经验', () => {
    const { engine, saves, state, choose } = setup();
    engine.store.mutate(s => {
      s.locationId = 'oran_station';
      Object.assign(s.player.flags, { roads_started: true, roads_reports_delivered: true, outage_model_tested: true, outage_plan_heard: true });
      s.quests.main_trace_outage = { status: 'active', acceptedAt: s.time };
    });
    choose('main_reserve_lamps', true);
    expect(state().player.flags.outage_priority).toBeUndefined();
    saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().pendingChoiceText?.choiceId).toBe('main_reserve_lamps');
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().player.flags.outage_priority).toBe('lamps');
    expect(state().player.flags.routes_urgent_supplies).toBeUndefined();
    choose('main_trial_route', true);
    expect(state().locationId).toBe('oran_station');
    expect(state().quests.main_trace_outage.status).toBe('active');
    saves.save('manual_2', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_2' });
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().locationId).toBe('poplar_station');
    expect(state().quests.main_reopen_routes.status).toBe('active');
    const xp = readProgression(state()).experience;
    saves.save('manual_3', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_3' });
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(readProgression(state()).experience).toBe(xp);
  });

  it('诺亚仍在家或已经同行都能跑主线，主线不会代替亲吻与关系选项', () => {
    const { engine, state, choose, move, firstChapter } = setup(true);
    firstChapter();
    expect(state().npcs.noah.isCompanion).toBe(false);
    expect(state().player.flags.noah_reunited).toBeUndefined();
    expect(state().player.flags.noah_parting_answered).toBeUndefined();
    expect(state().partnerships?.partners.noah).toBeUndefined();
    engine.store.mutate(s => { s.player.flags.noah_rejoined = true; s.npcs.noah.isCompanion = true; });
    move('magic_tower');
    engine.store.mutate(s => { s.time = Math.floor(s.time / 1440) * 1440 + 9 * 60; });
    choose('main_tower_records');
    expect(state().npcs.noah.isCompanion).toBe(true);
    expect(state().npcs.noah.attitude).toBe(65);
  });

  it('阶段进度读既有标记，只展示已完成和下一阶段，不提前泄露后面的节点', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => {
      s.quests.main_link_settlements = { status: 'active', acceptedAt: s.time };
      s.player.flags.roads_started = s.player.flags.roads_poplar_roster = true;
    });
    const html = renderObjectivesHtml(reg, state());
    expect(html).toContain('阶段 1 / 4');
    expect(html).toContain('is-done');
    expect(html).toContain('核对河边街和旧桥的情况');
    expect(html).not.toContain('把两镇记录交回奥兰站');
    expect(html).toContain('aria-current="step"');
  });

  it('校园已有修复顺序仍可并行，设施和调查标记都计入阶段', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => {
      s.quests = { main_survive_campus: { status: 'active', acceptedAt: 0 } };
      s.player.flags.campus_restored = false;
      s.player.flags.campus_test = s.player.flags.campus_probe = s.player.flags.campus_relay = s.player.flags.campus_brew = true;
      for (const [, flag] of CAMPUS_WORKS) s.player.flags[flag] = true;
    });
    expect(renderObjectivesHtml(reg, state())).toContain('阶段 3 / 6');
    expect(campusObjective(state())?.id).toBe('roof');
  });

  it('跨区域指引落在能走到的车站，地图不会允许步行跨镇，接灯后只保护本地落脚处', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => { s.player.flags.roads_started = s.player.flags.roads_poplar_roster = true; });
    expect(roadStoryObjective(state())?.mapNodeId).toBe('poplar_station');
    expect(buildWorldMapGraph(engine).nodes.find(node => node.id === 'poplar_station')?.objective).toBe('前往青河镇');
    expect(findWorldMapPath(state(), 'poplar_station', 'qinghe_town')).toBeNull();
    engine.store.mutate(s => { s.locationId = 'qinghe_station'; s.player.flags.qinghe_arrived = true; });
    expect(protectedSite(state())).toBe(false);
    engine.store.mutate(s => { s.player.flags.roads_qinghe_lamps = true; });
    expect(protectedSite(state())).toBe(true);
    expect(buildWorldMapGraph(engine).effect).toBe('ashfog');
    expect(buildWorldMapGraph(engine).nodes.find(node => node.id === 'qinghe_town')?.safe).toBe(false);
  });

  it('教师按现有日程接待，锁定提示和等候选项可见，等待不增加探索或刷经验', () => {
    const { engine, state, choose } = setup();
    engine.store.mutate(s => { s.locationId = 'magic_tower'; s.time = 8 * 1440 + 8 * 60; s.player.flags.roads_reports_delivered = true; });
    expect(engine.choiceViews().find(v => v.choice.id === 'main_tower_records')?.enabled).toBe(false);
    const xp = readProgression(state()).experience;
    choose('main_wait_teacher'); choose('main_wait_teacher');
    expect(engine.choiceViews().find(v => v.choice.id === 'main_tower_records')?.enabled).toBe(true);
    expect(readProgression(state()).experience).toBe(xp);
    expect(state().player.flags.discovery_main_wait_teacher).toBeUndefined();
    expect(isPreviewSceneKey('ai_main.model_1')).toBe(true);
  });

  it.each(['hc_return_school', 'main_poplar_to_qinghe'])('%s 的备用灯收益同时改变耗时预览与执行，读档后不会多扣时间', id => {
    const { engine, saves, state, choose, move } = setup();
    move('poplar_station');
    engine.store.mutate(s => { s.player.flags.roads_started = s.player.flags.routes_opened = s.player.flags.routes_backup_cache = true; });
    const choice = engine.choiceViews().find(v => v.choice.id === id)!.choice;
    const minutes = id === 'hc_return_school' ? 270 : 210;
    expect(choice.effects.find(effect => effect.type === 'advanceTime')).toMatchObject({ minutes });
    expect(deriveEffectBadges(choice.effects, reg).some(badge => badge.text.includes(String(minutes)))).toBe(true);
    const before = state().time;
    choose(id, true);
    expect(state().time - before).toBe(minutes);
    expect(state().locationId).toBe('poplar_station');
    saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().time - before).toBe(minutes);
    expect(state().locationId).toBe(id === 'hc_return_school' ? 'oran_station' : 'qinghe_station');
  });

  it('送药收益每天一次、读完才给，读档或重复结算都不能多领；备灯方案不能领取', () => {
    const { engine, saves, state, choose } = setup();
    engine.store.mutate(s => { s.locationId = 'oran_station'; s.player.flags.routes_opened = s.player.flags.routes_backup_cache = true; });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'main_collect_aid' })).toBe(false);
    engine.store.mutate(s => { delete s.player.flags.routes_backup_cache; s.player.flags.routes_urgent_supplies = true; });
    const before = getAccessibleItemCount(state(), 'fog_cure');
    choose('main_collect_aid', true);
    expect(getAccessibleItemCount(state(), 'fog_cure')).toBe(before);
    saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(getAccessibleItemCount(state(), 'fog_cure')).toBe(before + 1);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'main_collect_aid' })).toBe(false);
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(getAccessibleItemCount(state(), 'fog_cure')).toBe(before + 1);
    engine.store.mutate(s => { s.time += 1440; });
    choose('main_collect_aid');
    expect(getAccessibleItemCount(state(), 'fog_cure')).toBe(before + 2);
  });
});
