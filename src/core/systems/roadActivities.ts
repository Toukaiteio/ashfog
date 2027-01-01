import type { GameEngine } from '../GameEngine';
import { RNG } from '../RNG';
import { roadSite } from './roadConfig';
import { ensureRoadState, roadEnemy, roadRecord, roadThreat } from './roadRules';

export function applyRoadActivity(engine: GameEngine, activity:
  { action: 'search' | 'challenge'; siteId: string } | { action: 'combatEnd'; result: 'victory' | 'retreat' | 'defeat' }): void {
  const s = engine.store.getState();
  if (activity.action === 'combatEnd') {
    const battle = s.roads?.combat;
    if (!battle) return;
    engine.store.mutate(st => {
      delete st.roads!.combat;
      if (activity.result !== 'victory') return;
      roadRecord(st, battle.nodeId).clearedUntil = st.time + 12 * 60;
      if (battle.nodeId === 'road_workshop_core') st.player.flags.road_workshop_guard_defeated = true;
    });
    if (activity.result !== 'victory') {
      const retreat = battle.nodeId === 'road_workshop_core' ? 'road_workshop_yard' : 'road_cargo_turn';
      engine.store.mutate(st => { delete st.journey; });
      engine.effects.dispatch([{ type: 'advanceTime', minutes: battle.nodeId === 'road_workshop_core' ? 8 : 12,
        exposure: { locationId: battle.nodeId, traveling: true } }, { type: 'gotoNode', nodeId: retreat }]);
    }
    return;
  }
  const site = roadSite(activity.siteId);
  if (!site || s.locationId !== site.id || s.combat) return;
  if (activity.action === 'challenge') {
    if (roadThreat(s, site.id) <= 0) return;
    const enemyId = roadEnemy(s, site.id);
    engine.store.mutate(st => { ensureRoadState(st).combat = { nodeId: site.id, enemyId }; });
    engine.combat.start(enemyId);
    return;
  }
  if (s.roads?.sites[site.id]?.searched) return;
  let itemId = 'mat_wire', count = 2;
  engine.store.mutate(st => {
    const data = ensureRoadState(st), rng = new RNG(data.rngState);
    const roll = rng.next();
    if (site.magic === 3) { itemId = roll < 0.25 ? 'pure_crystal' : roll < 0.65 ? 'mat_copper' : 'mat_dust'; count = itemId === 'pure_crystal' ? 1 : 3; }
    else { itemId = roll < 0.2 ? 'stone_shard' : roll < 0.6 ? 'mat_wire' : 'mat_tape'; count = 2; }
    data.rngState = rng.getState();
    roadRecord(st, site.id).searched = true;
    st.player.flags[`road_searched_${site.id}`] = true;
  });
  engine.effects.dispatch([{ type: 'addItem', itemId, count }]);
  engine.appendLog('ai_roads.action.found', 'safe', { item: engine.reg.t(engine.reg.items.get(itemId).nameKey), count });
}
