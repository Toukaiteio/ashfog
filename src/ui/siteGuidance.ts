import type { GameEngine } from '../core/GameEngine';

export function siteStatusLine(engine: GameEngine): string {
  const state = engine.store.getState();
  if (state.locationId === 'exile_drain_room') return engine.reg.t('expansion.exile.map_hint');
  const flags = state.player.flags;
  if (flags.campus_frost && !flags.campus_restored && !flags.exile_started) return engine.reg.t('expansion.hall.frost_hint');
  return engine.reg.t('expansion.guidance');
}
