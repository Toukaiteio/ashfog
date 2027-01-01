import { describe, expect, it, vi } from 'vitest';
import { createContentRegistry } from '../src/content';
import { POPLAR_TOWN_MAP, UNIFIED_WORLD_NODES } from '../src/content/exploreMaps/worldGraph';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { campusObjective, safeCampusNodes } from '../src/core/systems/campus';
import { createPractice, surveyCandidates } from '../src/core/systems/practice';
import { buildWorldMapGraph, canShowPersistentWorldMap, estimatePathMinutes, findWorldMapPath } from '../src/core/systems/worldMap';
import { bindLocationDirectory, renderLocationDirectoryHtml } from '../src/ui/locationDirectory';
import { buildWarFogSvg, storyMapViewBox } from '../src/ui/worldMapPresentation';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 7 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.player.flags.prologue_completed = true;
    s.unlockedHud.map = true;
    s.locationId = 'dorm_hall';
  });
  return engine;
}

function directoryButton(engine: GameEngine, dataset: Record<string, string>) {
  const button = Object.assign(new EventTarget(), { dataset });
  bindLocationDirectory({ querySelectorAll: () => [button] } as unknown as HTMLElement, engine);
  return () => button.dispatchEvent(new Event('click'));
}

describe('统一世界地图与地点交互', () => {
  it.each([false, true])('第二天早晨的剧情出口保持可见、进入镜头并能实际前往（读档：%s）', (reload) => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.phase = 'prologue';
      s.player.flags.prologue_completed = false;
      s.visitedNodes = ['prologue_dorm_meet'];
    });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_day2_morning' }]);
    if (reload) {
      engine.saves.save('manual_1', engine.store.getState());
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    }
    const graph = buildWorldMapGraph(engine);
    const plaza = graph.nodes.find((n) => n.id === 'central_plaza')!;
    expect(plaza.visited).toBe(false);
    expect(plaza.action).toBe('travel');
    expect(plaza.reachable).toBe(true);
    const fog = buildWarFogSvg(graph.width, graph.height, graph.effect, graph.nodes, graph.edges, null);
    expect(fog.foggedIds.has(plaza.id)).toBe(false);
    expect(fog.foggedIds.has('shed_yard')).toBe(true);
    const box = storyMapViewBox(graph)!;
    expect(box).not.toBeNull();
    for (const n of [plaza, graph.nodes.find((n) => n.isCurrent)!]) {
      expect((n.x - box.x) / box.w).toBeGreaterThan(0.1);
      expect((n.x - box.x) / box.w).toBeLessThan(0.9);
      expect((n.y - box.y) / box.h).toBeGreaterThan(0.1);
      expect((n.y - box.y) / box.h).toBeLessThan(0.9);
    }
    expect(engine.dispatch({ type: 'TRAVEL', nodeId: plaza.nodeId })).toBe(true);
    expect(engine.currentNode().id).toBe('prologue_plaza_incident');
  });

  it('红雾只替换战争迷雾的雾层，爆发、读档及消退都保留未知地点的名称遮蔽', () => {
    const engine = makeEngine();
    const renderFog = () => {
      const g = buildWorldMapGraph(engine);
      return buildWarFogSvg(g.width, g.height, g.effect, g.nodes, g.edges, null);
    };
    engine.store.mutate((s) => {
      s.phase = 'prologue';
      s.player.flags.prologue_completed = false;
      s.locationId = 'prologue_day2_morning';
    });
    expect(renderFog().svg).toContain('wmap-war-fog');
    engine.store.mutate((s) => { s.locationId = 'prologue_day2_disaster'; });
    expect(renderFog().svg).toBe('');
    expect(renderFog().foggedIds.has('shed_yard')).toBe(true);
    expect(renderFog().foggedIds.has('central_plaza')).toBe(false);
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.player.flags.prologue_completed = true;
      s.locationId = 'dorm_hall';
    });
    engine.saves.save('manual_1', engine.store.getState());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(renderFog().svg).toBe('');
    expect(renderFog().foggedIds.has('shed_yard')).toBe(true);
    expect(renderFog().foggedIds.has('dorm_hall')).toBe(false);
    engine.store.mutate((s) => { s.player.flags.campus_restored = true; });
    expect(renderFog().svg).toContain('wmap-war-fog');
    expect(renderFog().foggedIds.has('shed_yard')).toBe(false);
    expect(renderFog().foggedIds.has('qinghe_station')).toBe(true);
  });

  it('白杨镇家乡地图完整连通且序章列车节点隐藏地图', () => {
    const adj = new Map<string, string[]>();
    for (const n of POPLAR_TOWN_MAP.nodes) adj.set(n.id, []);
    for (const e of POPLAR_TOWN_MAP.edges) {
      adj.get(e.from)?.push(e.to);
      adj.get(e.to)?.push(e.from);
    }
    const seen = new Set<string>(['home']);
    const queue = ['home'];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const next of adj.get(cur) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(seen.size).toBe(POPLAR_TOWN_MAP.nodes.length);

    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.phase = 'prologue';
      s.player.flags.prologue_completed = false;
      s.locationId = 'prologue_departure';
    });
    expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(true);
    const homeGraph = buildWorldMapGraph(engine);
    expect(homeGraph.mapId).toBe('poplar_town');
    expect(homeGraph.effect).toBe('none');
    expect(homeGraph.nodes.find((n) => n.isCurrent)?.id).toBe('home');
    expect(homeGraph.nodes.some((n) => n.id === 'dorm_hall')).toBe(true);

    engine.store.mutate((s) => { s.locationId = 'prologue_station'; });
    expect(buildWorldMapGraph(engine).nodes.find((n) => n.isCurrent)?.id).toBe('poplar_station');

    engine.store.mutate((s) => { s.locationId = 'prologue_train'; });
    expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(false);

    engine.store.mutate((s) => { s.locationId = 'prologue_dorm_meet'; });
    const dormGraph = buildWorldMapGraph(engine);
    expect(dormGraph.mapId).toBe('oran_campus');
    expect(dormGraph.nodes.some((n) => n.id === 'home')).toBe(true);
    expect(dormGraph.nodes.some((n) => n.id === 'poplar_station')).toBe(true);
    expect(dormGraph.nodes.find((n) => n.isCurrent)?.id).toBe('dorm_hub');

    engine.store.mutate((s) => {
      s.locationId = 'prologue_day2_morning';
      s.unlockedHud.map = true;
    });
    const morningGraph = buildWorldMapGraph(engine);
    const plaza = morningGraph.nodes.find((n) => n.id === 'central_plaza')!;
    expect(plaza.reachable).toBe(true);
    expect(plaza.action).toBe('travel');
    expect(plaza.nodeId).toBe('prologue_plaza_incident');
    const directory = renderLocationDirectoryHtml(engine);
    expect(directory).toContain('data-loc-action="travel" data-loc-node="prologue_plaza_incident"');
    expect(directory).not.toContain('data-loc-action="pathfind"');
  });

  it('黑雾爆发与灾变后正确切换地图演出效果，且战斗时继续使用同一套世界地图', () => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.phase = 'prologue';
      s.player.flags.prologue_completed = false;
      s.locationId = 'prologue_plaza_incident';
    });
    const before = buildWorldMapGraph(engine);
    expect(before.mapId).toBe('oran_campus');
    expect(before.effect).toBe('none');
    expect(before.nodes.find((n) => n.isCurrent)?.id).toBe('central_plaza');

    engine.store.mutate((s) => { s.locationId = 'prologue_day2_disaster'; });
    expect(buildWorldMapGraph(engine).effect).toBe('eruption');

    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'awaken_corridor';
    });
    const awaken = buildWorldMapGraph(engine);
    expect(awaken.effect).toBe('ashfog');
    expect(awaken.nodes.find((n) => n.isCurrent)?.id).toBe('teaching_corridor');

    engine.store.mutate((s) => {
      s.player.flags.prologue_completed = true;
      s.locationId = 'dorm_outskirts';
      s.combat = {
        enemyId: 'feral_dog',
        enemyName: '雾蚀流浪犬',
        hp: 20,
        maxHp: 20,
        poise: 2,
        maxPoise: 2,
        round: 1,
        distance: 'far',
        fogCount: 0,
        maxFog: 4,
        staggered: false,
        charging: false,
        preempted: false,
        defending: false,
        supportCooldown: 0,
        log: [],
      } as never;
    });
    expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(true);
    const combatGraph = buildWorldMapGraph(engine);
    expect(combatGraph.mapId).toBe('oran_campus');
    expect(combatGraph.nodes.every((n) => !n.reachable)).toBe(true);
  });

  it('进入校园地点不再启动随机卡片牌组，直接展示可重复交互与可修复设施', () => {
    const engine = makeEngine();
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_outskirts' }]);
    const s = engine.store.getState();
    expect(s).not.toHaveProperty('exploreDeckV2');
    const choices = engine.currentNode().choices.map((c) => c.id);
    expect(choices).toContain('outskirts_gather_herb');
    expect(choices).toContain('outskirts_fix_lamp');
    expect(choices).toContain('outskirts_fix_wall');

    engine.store.mutate((st) => {
      st.inventory.stone_shard = 2;
      st.time = 12 * 60;
    });
    const fixView = engine.choiceViews().find((v) => v.choice.id === 'outskirts_fix_lamp')!;
    expect(fixView.enabled).toBe(true);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_fix_lamp' })).toBe(true);
    expect(engine.store.getState().player.flags.outskirts_lamp_fixed).toBe(true);
    expect(engine.store.getState().inventory.stone_shard ?? 0).toBe(0);
  });

  it('所有可见区域节点与宿舍楼大厅互相连通，长路程走 BFS 寻路', () => {
    const engine = makeEngine();
    const graph = buildWorldMapGraph(engine);
    const adj = new Map<string, string[]>();
    for (const n of graph.nodes) adj.set(n.id, []);
    for (const e of graph.edges) {
      adj.get(e.from)?.push(e.to);
      adj.get(e.to)?.push(e.from);
    }
    const seen = new Set<string>(['dorm_hall']);
    const queue = ['dorm_hall'];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const next of adj.get(cur) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(seen.size).toBe(graph.nodes.length);
    expect(graph.nodes.length).toBeGreaterThanOrEqual(40);
    expect(
      graph.edges.some(
        (e) =>
          (e.from === 'oran_station' && e.to === 'dorm_hall') ||
          (e.from === 'dorm_hall' && e.to === 'oran_station'),
      ),
    ).toBe(false);

    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.time = 12 * 60;
    });
    const path = findWorldMapPath(engine.store.getState(), 'dorm_hub', 'teaching_corridor');
    expect(path?.map((n) => n.id)).toEqual([
      'dorm_hub',
      'corridor_dorm',
      'dorm_hall',
      'dorm_outskirts',
      'central_plaza',
      'campus_fountain',
      'teaching_corridor',
    ]);
    expect(estimatePathMinutes(engine.store.getState(), path!)).toBeGreaterThan(15);
    expect(findWorldMapPath(engine.store.getState(), 'dorm_hub', 'rooftop')).toBeNull();
  });

  it('不同区域间隔拉远，青河镇已接入并可通过 peekMap 事件触发聚焦高亮', () => {
    const engine = makeEngine();
    const graph = buildWorldMapGraph(engine);
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const qinghe = byId.get('qinghe_town')!;
    const poplarStation = byId.get('poplar_station')!;
    const oranStation = byId.get('oran_station')!;
    const guildMarket = byId.get('guild_market')!;
    const southGate = byId.get('south_gate')!;
    const outskirts = byId.get('dorm_outskirts')!;
    const dormHall = byId.get('dorm_hall')!;

    expect(qinghe).toBeTruthy();
    expect(oranStation.x - poplarStation.x).toBeGreaterThanOrEqual(550);
    expect(southGate.x - guildMarket.x).toBeGreaterThanOrEqual(450);
    expect(dormHall.x - outskirts.x).toBeGreaterThanOrEqual(550);
    expect(findWorldMapPath(engine.store.getState(), 'south_gate', 'oran_station')).toBeNull();
    expect(findWorldMapPath(engine.store.getState(), 'dorm_hall', 'prologue_departure')).toBeNull();
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'prologue_station' })).toBe(false);
    engine.store.mutate((s) => {
      s.phase = 'prologue';
      s.locationId = 'prologue_station';
      s.player.flags.prologue_completed = false;
    });
    expect(findWorldMapPath(engine.store.getState(), 'qinghe_town', 'oran_station')?.map((n) => n.id)).toEqual([
      'qinghe_town',
      'qinghe_station',
      'oran_station',
    ]);

    const peeks: Array<{ nodeId: string; duration?: number; returnAfter?: boolean }> = [];
    const clears: number[] = [];
    engine.bus.on('MAP_PEEK_REQUESTED', (p) => peeks.push(p));
    engine.bus.on('MAP_PEEK_CLEARED', () => clears.push(1));

    engine.effects.dispatch([{ type: 'peekMap', nodeId: 'qinghe_town', duration: 2800, returnAfter: true }]);
    engine.effects.dispatch([{ type: 'clearMapPeek' }]);

    expect(peeks).toEqual([{ nodeId: 'qinghe_town', duration: 2800, returnAfter: true }]);
    expect(clears).toHaveLength(1);
    expect(graph.height).toBeGreaterThanOrEqual(2400);
    expect(byId.get('poplar_street')!.y - byId.get('qinghe_town')!.y).toBeGreaterThanOrEqual(1200);
  });

  it('目录与地图共用所有真实目的地、第一段路的计时和远途费用，不再提供区域牌入口', () => {
    const engine = makeEngine();
    const state = engine.store.getState();
    const graph = buildWorldMapGraph(engine);
    const html = renderLocationDirectoryHtml(engine);
    const rows = Array.from(html.matchAll(/<button [^>]*data-loc-action="pathfind" data-loc-node="([^"]+)"[^>]*>.*?<\/button>/gs));
    expect(html).toContain('data-loc-group="inner"');
    expect(html).toContain('data-loc-group="outer"');
    expect(html).not.toMatch(/data-loc-action="(?:region|travel)"|data-loc-region=/);
    const real = UNIFIED_WORLD_NODES.filter((n) => (n.group === 'dorm' || n.group === 'campus') && n.id !== 'dorm_304');
    for (const point of real) {
      expect(engine.reg.nodes.has(point.nodeId), point.nodeId).toBe(true);
      const view = graph.nodes.find((n) => n.id === point.id)!;
      if (point.id === 'dorm_hall') continue;
      if (point.id === 'rooftop' || point.id === 'magic_tower') {
        expect(view.status).toBe('locked');
        expect(view.action).toBe('none');
        expect(html).toContain(view.lockReason!);
        continue;
      }
      const path = findWorldMapPath(state, state.locationId, point.nodeId)!;
      expect(view.action).toBe('pathfind');
      expect(view.pathIds).toEqual(path.map((n) => n.id));
      expect(view.travelMinutes).toBe(estimatePathMinutes(state, path));
      const matches = rows.filter(([, id]) => id === point.nodeId);
      expect(matches).toHaveLength(1);
      expect(matches[0][0]).toContain(`${view.travelMinutes} 分钟`);
    }
    expect(rows).toHaveLength(real.length - 3);
    expect(graph.nodes.find((n) => n.id === 'dorm_outskirts')?.travelMinutes).toBe(5);
    expect(graph.nodes.find((n) => n.id === 'corridor_dorm')?.travelMinutes).toBe(3);
  });

  it('任务包中的钥匙与路线特性同时作用于目录、地图和实际移动，途经的走廊会被记录', () => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.time = 720;
      s.questItems = { ...s.questItems, dorm_spare_key: 1 };
      s.player.flags.trait_route_savvy = true;
    });
    expect(buildWorldMapGraph(engine).nodes.find((n) => n.id === 'rooftop')).toMatchObject({
      action: 'pathfind', travelMinutes: 4, lockReason: null,
      pathIds: ['dorm_hall', 'corridor_dorm', 'rooftop'],
    });
    expect(renderLocationDirectoryHtml(engine)).toMatch(/data-loc-node="region_rooftop"[^>]*>.*?4 分钟/s);
    const dispatch = vi.spyOn(engine, 'dispatch');
    directoryButton(engine, { locAction: 'pathfind', locNode: 'region_rooftop' })();
    expect(dispatch).toHaveBeenCalledWith({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'region_rooftop', deferred: true });
    while (engine.store.getState().journey?.status === 'moving') {
      const j = engine.store.getState().journey!;
      engine.dispatch({ type: 'TRAVEL_STEP', journeyId: j.id, cursor: j.cursor });
    }
    expect(engine.store.getState()).toMatchObject({ time: 724, locationId: 'region_rooftop' });
    expect(engine.store.getState().visitedNodes).toContain('region_corridor_dorm');
  });

  it('塔门未开不可入塔或借道；石室由流亡标记控制双向通路', () => {
    const engine = makeEngine();
    const before = engine.store.getState();
    expect(findWorldMapPath(before, 'central_plaza', 'magic_tower')).toBeNull();
    expect(findWorldMapPath(before, 'magic_tower', 'dorm_outskirts')).toBeNull();
    expect(findWorldMapPath(before, 'central_plaza', 'dorm_outskirts')?.map((n) => n.id)).toEqual(['central_plaza', 'dorm_outskirts']);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'magic_tower' })).toBe(false);
    expect(findWorldMapPath(before, 'dorm_hall', 'drain_stone_room')).toBeNull();
    expect(findWorldMapPath(before, 'exile_drain_room', 'dorm_hall')).toBeNull();
    expect(renderLocationDirectoryHtml(engine)).not.toContain('旧排水石室');
    engine.store.mutate((s) => { s.player.flags.exile_started = true; });
    const after = engine.store.getState();
    const route = ['dorm_hall', 'boiler_room', 'drain_stone_room'];
    expect(findWorldMapPath(after, 'dorm_hall', 'exile_drain_room')?.map((n) => n.id)).toEqual(route);
    expect(findWorldMapPath(after, 'drain_stone_room', 'dorm_hall')?.map((n) => n.id)).toEqual([...route].reverse());
    const html = renderLocationDirectoryHtml(engine);
    expect(html).toContain('data-loc-group="exile"');
    expect(html).toContain('data-loc-node="exile_drain_room"');
  });

  it('目标、庇护点和连线随施工更新，恢复供魔后退雾且可进塔', () => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.player.flags.outskirts_lamp_fixed = true;
      s.player.flags.campus_test = true;
    });
    const state = engine.store.getState();
    const graph = buildWorldMapGraph(engine);
    const goal = campusObjective(state)!;
    expect(graph.nodes.filter((n) => n.objective).map((n) => n.id)).toEqual([goal.mapNodeId]);
    expect(renderLocationDirectoryHtml(engine)).toContain(goal.title);
    for (const id of safeCampusNodes(state)) expect(graph.nodes.find(n => n.id === id)?.safe).toBe(true);
    // 总灯覆盖的楼内房间、返乡后的家和图书馆也使用同一套实际庇护判断。
    for (const id of ['water_room', 'boiler_room', 'home', 'town_library']) {
      expect(graph.nodes.find(n => n.id === id)?.safe).toBe(true);
    }
    for (const id of ['magic_tower', 'back_lot', 'qinghe_town']) {
      expect(graph.nodes.find(n => n.id === id)?.safe).toBe(false);
    }
    expect(graph.edges.find((e) => e.from === 'dorm_outskirts' && e.to === 'dorm_hall')?.safe).toBe(true);
    expect(graph.effect).toBe('ashfog');
    engine.store.mutate((s) => { s.player.flags.campus_restored = true; });
    const restored = buildWorldMapGraph(engine);
    expect(restored).toMatchObject({ campusRestored: true, effect: 'none' });
    expect(restored.nodes.filter((n) => n.objective).map(n => n.id)).toEqual(['south_gate']);
    expect(restored.nodes.find((n) => n.id === 'magic_tower')).toMatchObject({ action: 'pathfind', safe: true });
    expect(renderLocationDirectoryHtml(engine)).toContain('data-loc-node="magic_tower"');
  });

  it('304 只显示剧情选项；对白未完、大厅剧情和实作时不泄漏自由目的地', () => {
    const engine = makeEngine();
    expect(findWorldMapPath(engine.store.getState(), 'dorm_hub', 'dorm_304')).toBeNull();
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.player.flags.preview_ailin_stage = 'visiting';
    });
    const graph = buildWorldMapGraph(engine);
    expect(graph.nodes.find((n) => n.isCurrent)?.id).toBe('dorm_304');
    expect(graph.nodes.filter((n) => n.reachable)).toMatchObject([{ action: 'choice', choice: { id: 'hub_return_from_304' } }]);
    expect(renderLocationDirectoryHtml(engine)).not.toContain('data-loc-action');
    engine.store.mutate((s) => { s.pendingChoiceText = { nodeId: 'dorm_hub', choiceId: 'hub_return_from_304' }; });
    expect(buildWorldMapGraph(engine).nodes.some((n) => n.reachable)).toBe(false);
    engine.store.mutate((s) => {
      delete s.pendingChoiceText;
      s.locationId = 'dorm_hall';
      s.player.flags.horl_intro_open = true;
    });
    expect(renderLocationDirectoryHtml(engine)).not.toContain('data-loc-action');
    engine.store.mutate((s) => {
      s.player.flags.horl_intro_open = false;
      s.practice = createPractice('brew', 'grid_brew', 0);
    });
    expect(buildWorldMapGraph(engine).nodes.some((n) => n.reachable)).toBe(false);
    expect(renderLocationDirectoryHtml(engine)).not.toContain('data-loc-action');
  });

  it('勘测时只可远观候选（包括未开塔），以地图 id 派发输入，不派移动命令', () => {
    const engine = makeEngine();
    const practice = createPractice('survey', 'grid_roof', 0);
    engine.store.mutate((s) => { s.locationId = 'region_rooftop'; s.practice = practice; });
    const candidates = surveyCandidates(practice).sort();
    const graph = buildWorldMapGraph(engine);
    expect(graph.nodes.filter((n) => n.reachable).map((n) => n.id).sort()).toEqual(candidates);
    expect(graph.nodes.every((n) => !n.pathIds.length && n.travelMinutes === 0)).toBe(true);
    expect(findWorldMapPath(engine.store.getState(), 'rooftop', 'dorm_hall')).toBeNull();
    const html = renderLocationDirectoryHtml(engine);
    expect(Array.from(html.matchAll(/data-loc-site="([^"]+)"/g), (m) => m[1]).sort()).toEqual(candidates);
    expect(html).not.toContain('data-loc-node');
    const dispatch = vi.spyOn(engine, 'dispatch').mockReturnValue(true);
    directoryButton(engine, { locAction: 'pathfind', locNode: 'dorm_hall' })();
    directoryButton(engine, { locAction: 'survey', locSite: 'clinic_wing' })();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'PRACTICE_INPUT', input: 'site:clinic_wing', waitForText: true });
  });

  it('世界地图节点标签在各聚焦视角下均无重叠', () => {
    const engine = makeEngine();
    const graph = buildWorldMapGraph(engine);
    const checkBox = (label: string, w: number, nodes: typeof graph.nodes) => {
      const worldPerPx = w / 820;
      const rects = nodes.map((n) => {
        const lw = Math.max(24, n.label.length * 13) * worldPerPx;
        const lh = 18 * worldPerPx;
        const off = 11 * worldPerPx;
        let x1 = n.x - lw / 2;
        let y1 = n.y - lh / 2;
        if (n.labelPos === 'top') {
          y1 = n.y - off - lh;
        } else if (n.labelPos === 'bottom') {
          y1 = n.y + off;
        } else if (n.labelPos === 'left') {
          x1 = n.x - off - lw;
        } else if (n.labelPos === 'right') {
          x1 = n.x + off;
        }
        return { id: n.id, label: n.label, x1, y1, x2: x1 + lw, y2: y1 + lh };
      });
      const overlaps: string[] = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          if (a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1) {
            overlaps.push(`${label}: ${a.label} <-> ${b.label}`);
          }
        }
      }
      expect(overlaps).toEqual([]);
    };
    const town = graph.nodes.filter((n) => n.group === 'town' && !n.id.startsWith('qinghe_'));
    const campus = graph.nodes.filter((n) => n.group === 'campus' || n.group === 'dorm' || n.group === 'exile');
    const transit = graph.nodes.filter((n) => n.group === 'transit');
    checkBox('poplar_town', 1640, town);
    checkBox('oran_campus', 2380, campus);
    checkBox('oran_city', 1640, transit);
  });

  it('已经走过的地点（含序章/觉醒节点映射）在离开后仍保持 visited=true', () => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.visitedNodes = ['prologue_plaza_incident', 'awaken_corridor', 'dorm_hall', 'dorm_hub'];
    });
    const graph = buildWorldMapGraph(engine);
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get('central_plaza')?.visited).toBe(true);
    expect(byId.get('teaching_corridor')?.visited).toBe(true);
    expect(byId.get('dorm_hall')?.visited).toBe(true);
    expect(byId.get('dorm_hub')?.visited).toBe(true);
    expect(byId.get('rooftop')?.visited).toBe(false);
  });
});
