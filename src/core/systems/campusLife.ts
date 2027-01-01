import type { GameEngine } from '../GameEngine';
import { currentDay, refreshNpcDynamic } from './npcEco';
import { runPostSleepAilinCare } from './ailinCare';

/** 正常睡醒只刷新人物与委托照护，不开启牌组或撤离流程。 */
export function runPostSleepHooks(engine: GameEngine): void {
  refreshNpcDynamic(engine);
  runPostSleepAilinCare(engine);
  checkCampusFrost(engine, currentDay(engine.store.getState()));
}

/** 结霜保留为校园调查线索，具体调查由玩家在炉房发起。 */
export function checkCampusFrost(engine: GameEngine, day: number): void {
  const { flags } = engine.store.getState().player;
  if (day < 4 || flags.campus_restored || flags.campus_frost) return;
  engine.store.mutate(state => { state.player.flags.campus_frost = true; });
}
