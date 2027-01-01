import type { GameEngine } from '../GameEngine';
import { routeExposureLocation } from '../corruption';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_NODES } from '../../content/exploreMaps/worldGraph';
import { roadSite } from './roadConfig';
import { estimatePathMinutes, findWorldMapPath, isFreeWorldMap } from './worldMap';
import { checkRoadHazard, ensureRoadState, roadEnemy, roadRecord, roadThreat } from './roadRules';
import type { RoadResponse } from './roadTypes';

/** 无墙钟计时器；每一步都由命令推进，界面播放速度不改变游戏结算。 */
export class RoadTravel {
  constructor(private readonly engine: GameEngine, private readonly arrived: () => void) {}

  begin(path: string[], targetNodeId: string, deferred = false): boolean {
    const e = this.engine, s = e.store.getState();
    if (s.journey && ['moving', 'encounter', 'combat'].includes(s.journey.status)) return false;
    e.store.mutate(st => {
      const data = ensureRoadState(st);
      st.journey = { id: ++data.sequence, targetNodeId, path, cursor: 0, status: 'moving', mode: data.mode,
        escorted: st.player.flags.homecoming_departed === true && !st.player.flags.homecoming_arrived };
    });
    if (!deferred) this.run();
    return true;
  }

  step(id: number, cursor: number): boolean {
    const e = this.engine, s = e.store.getState(), j = s.journey;
    if (!j || j.id !== id || j.cursor !== cursor || j.status !== 'moving' || s.combat || s.pendingChoiceText || s.practice) return false;
    const from = UNIFIED_WORLD_NODES.find(n => n.id === j.path[cursor]);
    const to = UNIFIED_WORLD_NODES.find(n => n.id === j.path[cursor + 1]);
    const valid = from && to && s.locationId === from.nodeId && findWorldMapPath(s, from.id, to.id);
    if (!valid || !e.reg.nodes.has(to!.nodeId) || !UNIFIED_WORLD_EDGES.some(edge => edge.from === from!.id && edge.to === to!.id || edge.to === from!.id && edge.from === to!.id)) { this.pause('interrupted'); return false; }
    // 不接受绕过钥匙/剧情门槛的过时路线。
    const minutes = estimatePathMinutes(s, [from!, to!]);
    const road = roadThreat(s, from!.nodeId) > roadThreat(s, to!.nodeId) ? roadSite(from!.nodeId) : roadSite(to!.nodeId) ?? roadSite(from!.nodeId);
    e.store.batch(() => {
      e.store.mutate(st => { st.journey!.cursor++; st.journey!.previousNodeId = from!.nodeId; });
      e.effects.dispatch([
        { type: 'advanceTime', minutes, exposure: { locationId: routeExposureLocation(s, from!.nodeId, to!.nodeId), traveling: true,
          ...(j.escorted && road ? { escorted: true } : {}) } },
        { type: 'gotoNode', nodeId: to!.nodeId },
      ]);
      const current = e.store.getState();
      if (!current.journey || current.journey.id !== id) return;
      if (current.locationId !== to!.nodeId || !isFreeWorldMap(current) || current.combat || current.pendingChoiceText) {
        this.pause('interrupted'); return;
      }
      let enemy: string | null = null;
      let discovered = false;
      e.store.mutate(st => {
        if (road) enemy = checkRoadHazard(st, road.id, minutes, j.escorted);
        const guardian = roadSite(to!.nodeId)?.guardian;
        if (guardian && !st.player.flags.road_workshop_guard_defeated) enemy = guardian;
        if (roadSite(to!.nodeId)) {
          const record = roadRecord(st, to!.nodeId);
          discovered = !record.discovered;
          record.discovered = true;
        }
        if (enemy) {
          Object.assign(st.journey!, { status: 'encounter', enemyId: enemy, encounterNodeId: guardian ? to!.nodeId : road!.id });
        }
      });
      if (enemy) {
        e.appendLog('ai_roads.journey.encounter', 'danger', { name: e.reg.t(e.reg.enemies.get(enemy).nameKey) });
        return;
      }
      if (j.cursor >= j.path.length - 1) { this.finish(); return; }
      if (discovered && !j.escorted && e.store.getState().roads?.stopAtDiscoveries !== false) {
        this.pause('discovery');
        for (const key of e.reg.nodes.get(to!.nodeId).textKeys) e.appendLog(key, 'narrative');
      }
    });
    return true;
  }

  run(): void {
    // 有限循环，途中遭遇/阅读/剧情改道立即停止。
    for (let count = 0; count < UNIFIED_WORLD_NODES.length; count++) {
      const j = this.engine.store.getState().journey;
      if (!j || !this.step(j.id, j.cursor)) return;
    }
    this.pause('interrupted');
  }

  pause(reason: 'manual' | 'discovery' | 'interrupted' = 'manual'): boolean {
    const j = this.engine.store.getState().journey;
    if (!j || j.status !== 'moving') return false;
    this.engine.store.mutate(s => { s.journey!.status = 'paused'; s.journey!.reason = reason; });
    return true;
  }

  resume(deferred = false): boolean {
    const e = this.engine, s = e.store.getState(), j = s.journey;
    if (!j || j.status !== 'paused' || s.combat || s.practice || s.pendingChoiceText) return false;
    if (j.cursor >= j.path.length - 1) { this.finish(); return true; }
    const path = findWorldMapPath(s, s.locationId, j.targetNodeId);
    if (!path || path.length < 2) return false;
    e.store.mutate(st => {
      Object.assign(st.journey!, { path: path.map(n => n.id), cursor: 0, status: 'moving', reason: undefined,
        mode: st.roads?.mode ?? 'fast' });
    });
    if (!deferred) this.run();
    return true;
  }

  cancel(): boolean {
    const s = this.engine.store.getState();
    if (!s.journey || s.journey.status === 'encounter' || s.journey.status === 'combat') return false;
    this.engine.store.mutate(st => { delete st.journey; });
    return true;
  }

  respond(response: RoadResponse): boolean {
    const e = this.engine, s = e.store.getState(), j = s.journey;
    if (!j || j.status !== 'encounter' || !j.enemyId || s.combat) return false;
    if (response === 'fight') {
      e.store.mutate(st => { st.journey!.status = 'combat'; });
      e.combat.start(j.enemyId);
      return true;
    }
    if (response === 'detour') {
      if (j.enemyId === roadSite(j.encounterNodeId ?? '')?.guardian) return false;
      const minutes = j.enemyId === 'fog_masonry_beast' ? 30 : 15;
      e.effects.dispatch([{ type: 'advanceTime', minutes, exposure: { traveling: true } }]);
      e.store.mutate(st => {
        if (j.encounterNodeId) roadRecord(st, j.encounterNodeId).clearedUntil = st.time + 30;
        Object.assign(st.journey!, { status: 'paused', reason: 'manual', enemyId: undefined, encounterNodeId: undefined });
      });
      e.appendLog('ai_roads.journey.detour', 'system', { minutes });
      return true;
    }
    return this.withdraw();
  }

  combatEnded(result: 'victory' | 'retreat' | 'defeat'): void {
    const e = this.engine, s = e.store.getState(), j = s.journey;
    if (!j || j.status !== 'combat') return;
    if (result !== 'victory') { this.withdraw(); return; }
    e.store.mutate(st => {
      if (j.encounterNodeId) roadRecord(st, j.encounterNodeId).clearedUntil = st.time + 12 * 60;
      if (j.encounterNodeId === 'road_workshop_core' && j.enemyId === roadEnemy(st, 'road_workshop_core')) st.player.flags.road_workshop_guard_defeated = true;
      Object.assign(st.journey!, { status: 'paused', reason: 'manual', enemyId: undefined, encounterNodeId: undefined });
    });
    e.appendLog('ai_roads.journey.cleared', 'safe');
  }

  private withdraw(): boolean {
    const e = this.engine, s = e.store.getState(), previous = s.journey?.previousNodeId;
    if (!previous || !e.reg.nodes.has(previous)) return false;
    // 原路撤到刚走过的落脚点，返程同样消耗时间和暴露；不再对这次撤离重抽遭遇。
    const from = UNIFIED_WORLD_NODES.find(n => n.nodeId === s.locationId);
    const to = UNIFIED_WORLD_NODES.find(n => n.nodeId === previous);
    const minutes = from && to ? estimatePathMinutes(s, [from, to]) : 5;
    e.store.mutate(st => { delete st.journey; });
    e.effects.dispatch([{ type: 'advanceTime', minutes, exposure: { traveling: true,
      locationId: routeExposureLocation(s, s.locationId, previous) } }, { type: 'gotoNode', nodeId: previous }]);
    e.appendLog('ai_roads.journey.withdrew', 'system');
    return true;
  }

  private finish(): void {
    this.engine.store.mutate(s => { delete s.journey; });
    this.arrived();
  }

  restore(): void {
    const e = this.engine, s = e.store.getState(), j = s.journey;
    if (!j) return;
    const here = UNIFIED_WORLD_NODES.find(n => n.id === j.path[j.cursor]);
    if (!here || here.nodeId !== s.locationId || !e.reg.nodes.has(j.targetNodeId)) {
      e.store.mutate(st => { delete st.journey; }); return;
    }
    if ((j.status === 'encounter' || j.status === 'combat') && (!j.enemyId || !e.reg.enemies.has(j.enemyId) || !j.previousNodeId || !e.reg.nodes.has(j.previousNodeId))) {
      e.store.mutate(st => { st.journey!.status = 'paused'; st.journey!.reason = 'interrupted'; });
    }
    // 读档不自动跨过路段，不重掷遭遇；点击继续后才重新播放尚未结算的一段。
    if (j.status === 'moving' || j.status === 'combat' && !s.combat) {
      e.store.mutate(st => { st.journey!.status = 'paused'; st.journey!.reason = 'manual'; });
    }
  }
}
