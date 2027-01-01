import { afterEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { getNpcActivity, getNpcLocation, parseClockMinutes, isMinutesInRange, resolveNpcSchedule } from '../src/core/npc/schedule';
import { getActivePartyIds, getPartyCandidateInfo, hasMagicSupportBuff } from '../src/core/party';
import { getAccessibleItemCount } from '../src/core/itemRouting';
import { buildWorldMapGraph, findWorldMapPath } from '../src/core/systems/worldMap';
import { protectedSite } from '../src/core/systems/campus';
import { renderObjectivesHtml } from '../src/ui/questView';
import { renderNpcRowsHtml } from '../src/ui/npcView';
import { annotateRichText } from '../src/core/text/richAnnotations';

const reg = createContentRegistry('zh-CN');
const engines: GameEngine[] = [];
afterEach(() => { for (const engine of engines.splice(0)) engine.stop(); });

function setup(noah = true) {
  const saves = new SaveManager(new MemoryStorageAdapter(), reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 51 });
  engines.push(engine);
  engine.store.mutate(s => {
    s.phase = 'world';
    s.time = 4 * 1440 + 6 * 60;
    s.locationId = 'oran_south_gate';
    s.player.flags.prologue_completed = true;
    s.player.flags.campus_restored = true;
    s.learnedSpells.push('glimmer_scout', 'channel');
    s.player.flags.noah_awake = noah;
    s.npcs.noah.met = noah;
    s.npcs.noah.isCompanion = noah;
    s.npcs.noah.permanentlyRemoved = !noah;
    s.npcs.noah.status = noah ? 'normal' : 'estranged';
    s.partyMembers = noah ? ['noah'] : [];
  });
  const state = () => engine.store.getState();
  const choose = (choiceId: string, waitForText = false) => {
    expect(engine.dispatch({ type: 'CHOOSE', choiceId, waitForText }), `${state().locationId}: ${choiceId}`).toBe(true);
  };
  const move = (targetNodeId: string) => {
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId }), `${state().locationId} -> ${targetNodeId}`).toBe(true);
  };
  const waitFor = (id: string) => {
    for (let i = 0; i < 48 && !engine.choiceViews().some(v => v.choice.id === id && v.enabled); i++) choose('hc_wait');
    expect(engine.choiceViews().some(v => v.choice.id === id && v.enabled), id).toBe(true);
  };
  const reachHome = () => {
    choose('hc_plan');
    choose('hc_depart');
    move('oran_station');
    choose('hc_take_road');
    expect(state().locationId).toBe('homeward_crossroads');
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'poplar_home' })).toBe(false);
    choose(noah ? 'hc_part_noah' : 'hc_continue_alone');
    move('poplar_home');
  };
  return { engine, saves, state, choose, move, waitFor, reachHome };
}

describe('魔力塔修复后的返乡任务', () => {
  it('修塔后有明确的返乡入口，城外仍须登记，城际路线不会变成五分钟步行', () => {
    const { engine, state, choose, move } = setup();
    expect(buildWorldMapGraph(engine).nodes.find(n => n.id === 'south_gate')?.objective).toBe('校门外的雾');
    expect(renderObjectivesHtml(reg, state())).toContain('校门外的雾');
    expect(findWorldMapPath(state(), 'south_gate', 'oran_station')).toBeNull();
    choose('hc_plan', true);
    expect(state().player.flags.homecoming_planned).toBeUndefined();
    expect(state().pendingChoiceText?.choiceId).toBe('hc_plan');
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().quests.main_return_home.status).toBe('active');
    choose('hc_depart');
    move('oran_station');
    expect(buildWorldMapGraph(engine).effect).toBe('ashfog');
    expect(findWorldMapPath(state(), 'oran_station', 'poplar_home')).toBeNull();
    expect(findWorldMapPath(state(), 'oran_station', 'qinghe_town')).toBeNull();
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_city_to_poplar' })).toBe(false);
  });

  it('诺亚在途中平安离队，保留口袋和关系，不能隔空入队或在宿舍触发晨间彩蛋', () => {
    const { engine, state, choose, reachHome } = setup();
    engine.store.mutate(s => {
      s.partyPockets = { noah: [{ itemId: 'rations', count: 1 }] };
      s.player.flags.noah_helping_ailin = true;
    });
    reachHome();
    expect(state().npcs.noah.status).toBe('normal');
    expect(state().npcs.noah.permanentlyRemoved).toBe(false);
    expect(state().npcs.noah.isCompanion).toBe(false);
    expect(state().player.flags.noah_helping_ailin).toBe(false);
    expect(getActivePartyIds(state())).not.toContain('noah');
    expect(hasMagicSupportBuff(state())).toBe(false);
    expect(state().partyPockets?.noah).toEqual([{ itemId: 'rations', count: 1 }]);
    expect(getPartyCandidateInfo(state(), reg, 'noah')?.canToggle).toBe(false);
    expect(engine.dispatch({ type: 'TOGGLE_PARTY_MEMBER', npcId: 'noah' })).toBe(false);
    expect(getNpcLocation(state(), reg, 'noah')).toBe('qinghe_town');
    choose('hc_reunion');
    engine.store.mutate(s => {
      s.locationId = 'dorm_hub';
      s.noahDressGiftedDay = 1;
      s.player.flags.noah_dress_morning_done = false;
    });
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 1 }]);
    expect(state().player.flags.noah_dress_morning_done).toBe(false);
    expect(state().npcs.noah.isCompanion).toBe(false);
  });

  it('回家、查记录、留备用灯、隔开故障、恢复镇子，之后才可去青河镇重逢并邀请诺亚', () => {
    const { engine, saves, state, choose, move, waitFor, reachHome } = setup();
    reachHome();
    choose('hc_reunion', true);
    expect(state().player.flags.family_reunited).toBeUndefined();
    expect(protectedSite(state())).toBe(true);
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().quests.main_return_home.status).toBe('completed');
    expect(state().quests.main_restore_poplar.status).toBe('active');
    expect(state().codex.entries['npc:mother']).toBeDefined();
    expect(state().codex.entries['npc:father']).toBeDefined();
    expect(renderObjectivesHtml(reg, state())).toContain('镇上的避难处');
    move('poplar_station');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_visit_noah' })).toBe(false);
    move('poplar_academy');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_restore' })).toBe(false);
    move('poplar_library');
    waitFor('hc_register');
    choose('hc_register');
    move('poplar_well');
    choose('hc_trace');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_isolate' })).toBe(false);
    move('poplar_market');
    choose('hc_town_supplies');
    const wire = getAccessibleItemCount(state(), 'mat_wire');
    choose('hc_shelter');
    expect(getAccessibleItemCount(state(), 'mat_wire')).toBe(wire - 1);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_shelter' })).toBe(false);
    move('poplar_well');
    choose('hc_isolate');
    move('poplar_academy');
    choose('hc_restore', true);
    expect(state().player.flags.poplar_restored).toBeUndefined();
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(state().quests.main_restore_poplar.status).toBe('completed');
    expect(state().quests.npc_visit_noah.status).toBe('active');
    expect(buildWorldMapGraph(engine).nodes.find(n => n.id === 'market_square')?.safe).toBe(true);
    expect(buildWorldMapGraph(engine).nodes.find(n => n.id === 'qinghe_town')?.safe).toBe(false);
    expect(buildWorldMapGraph(engine).effect).toBe('none');
    move('poplar_home');
    choose('hc_home_sleep');
    move('poplar_station');
    choose('hc_visit_noah');
    move('qinghe_town');
    choose('hc_reunite_noah');
    expect(state().quests.npc_visit_noah.status).toBe('completed');
    expect(state().player.flags.noah_visit_home_done).toBe(true);
    expect(state().npcs.noah.unlockedCaps.cap_friend_60).toBe(true);
    expect(engine.dispatch({ type: 'TOGGLE_PARTY_MEMBER', npcId: 'noah' })).toBe(false);
    choose('hc_noah_stay');
    choose('hc_invite_noah');
    expect(getActivePartyIds(state())).toContain('noah');
    expect(hasMagicSupportBuff(state())).toBe(true);
    saves.save('manual_1', state());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().player.flags.poplar_restored).toBe(true);
    expect(state().quests.npc_visit_noah.status).toBe('completed');
    expect(getActivePartyIds(state())).toContain('noah');
    move('qinghe_station');
    waitFor('hc_back_poplar');
    choose('hc_back_poplar');
    expect(state().locationId).toBe('poplar_station');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' })).toBe(false);
  });

  it('诺亚永久离场的已有分支也能返乡，不会强行复活他或生成寻访任务', () => {
    const { state, choose, reachHome } = setup(false);
    reachHome();
    choose('hc_reunion');
    expect(state().player.flags.homecoming_arrived).toBe(true);
    expect(state().player.flags.noah_homeward).toBeUndefined();
    expect(state().npcs.noah.permanentlyRemoved).toBe(true);
    expect(state().quests.npc_visit_noah).toBeUndefined();
    expect(state().log.some(l => /^ai_homecoming\.(part_[1-7]|depart_noah_)/.test(l.key))).toBe(false);
  });

  it('当前剧情版本的修塔存档补齐新 NPC 后，可以直接接返乡篇', () => {
    const { engine, saves, state } = setup();
    engine.store.mutate(s => {
      for (const id of ['mira', 'rowan', 'mother', 'father', 'selma']) delete s.npcs[id];
    });
    saves.save('manual_1', state());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    for (const id of ['mira', 'rowan', 'mother', 'father', 'selma']) expect(state().npcs[id]?.met).toBe(false);
    expect(engine.choiceViews().some(v => v.choice.id === 'hc_plan' && v.enabled)).toBe(true);
  });
});

describe('修复篇新增 NPC 和按剧情变化的作息', () => {
  it('父母的称呼不会把诺亚家人的对白错误链接到主角父母，显式人物标注仍可用', () => {
    const noahFamily = annotateRichText(reg, '诺亚说，他的爸爸妈妈都平安。');
    expect(noahFamily.richText).toContain('npc:noah');
    expect(noahFamily.richText).not.toContain('npc:mother');
    expect(noahFamily.richText).not.toContain('npc:father');
    expect(annotateRichText(reg, '[[妈妈|npc:mother]]把杯子放到桌上。').richText).toContain('npc:mother');
  });

  it('米拉和罗文可以正式结识、进入图鉴，下午在工作地点仍有互动', () => {
    const { engine, state, choose, move } = setup();
    engine.store.mutate(s => {
      s.time = 4 * 1440 + 9 * 60;
      s.player.flags.campus_relay = s.player.flags.campus_brew = true;
    });
    move('campus_lecture_hall');
    choose('hc_meet_mira');
    move('region_clinic_wing');
    choose('hc_meet_rowan');
    expect(state().npcs.mira.met).toBe(true);
    expect(state().codex.entries['npc:mira']).toBeDefined();
    expect(state().codex.entries['npc:rowan']).toBeDefined();
    engine.store.mutate(s => { s.time = 4 * 1440 + 14 * 60; });
    move('region_shed_yard');
    choose('hc_mira_chat');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_mira_chat' })).toBe(false);
    move('oran_south_gate');
    choose('hc_rowan_chat');
    expect(getNpcActivity(state(), reg, 'rowan')).toContain('登记护送队');
    const roster = renderNpcRowsHtml(reg, state());
    expect(roster).not.toContain('登记护送队');
    expect(roster).not.toContain('<canvas');
    expect(roster).not.toContain('npc-activity');
  });

  it('伤病、康复、照护和修塔后的工作会切换日程；夜间和午休时不隔空提供大厅服务', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => {
      s.locationId = 'dorm_hall';
      s.time = 4 * 1440 + 10 * 60;
      s.player.flags.lina_known = s.player.flags.vera_known = s.player.flags.horl_known = true;
      s.player.flags.found_vera_group_clue = s.player.flags.exile_dead_end_stable = true;
      s.npcs.ailin.status = 'coma';
    });
    expect(getNpcLocation(state(), reg, 'ailin')).toBe('dorm_304');
    expect(getNpcLocation(state(), reg, 'horl')).toBe('magic_tower');
    expect(getNpcLocation(state(), reg, 'vera')).toBe('region_clinic_wing');
    expect(engine.choiceViews().some(v => v.choice.id === 'vera_basic_heal')).toBe(false);
    expect(engine.choiceViews().some(v => v.choice.id === 'grid_drain_report')).toBe(false);
    expect(engine.choiceViews().some(v => v.choice.id === 'lina_open_barter')).toBe(true);
    engine.store.mutate(s => { s.time = 4 * 1440 + 12 * 60; });
    expect(getNpcLocation(state(), reg, 'lina')).toBe('campus_canteen');
    expect(engine.choiceViews().some(v => v.choice.id === 'lina_open_barter')).toBe(false);
    engine.store.mutate(s => { s.time = 4 * 1440 + 20 * 60; });
    expect(getNpcLocation(state(), reg, 'lina')).toBe('region_study_room');
    expect(resolveNpcSchedule(state(), reg, 'rowan')?.ruleId).toBe('recover_before_brew');
    engine.store.mutate(s => { s.npcs.mira.status = 'missing'; });
    expect(getNpcLocation(state(), reg, 'mira')).toBeNull();
  });

  it('新增完整日程覆盖整天，每一分钟恰好有一个活动时段，不重叠也不留空白', () => {
    for (const id of ['mira', 'rowan', 'mother', 'father', 'selma']) {
      const schedule = reg.npcs.get(id).schedule!;
      for (const slots of [schedule.slots, ...(schedule.priorities ?? []).map(rule => rule.slots)]) {
        for (let minute = 0; minute < 1440; minute++) {
          expect(slots.filter(slot => isMinutesInRange(minute, parseClockMinutes(slot.start), parseClockMinutes(slot.end))), `${id} at ${minute}`).toHaveLength(1);
        }
      }
    }
  });
});
