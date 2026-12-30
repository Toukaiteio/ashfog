import type { GameEngine } from '../GameEngine';
import type { EventNode, GameState } from '../types';
import { getNpcLocation } from '../npc/schedule';
import { isNpcPermanentlyRemoved } from '../npc/state';

export const AILIN_PREVIEW_STAGE = 'preview_ailin_stage';
/** 在原寝室节点内阅读，避免一次探望触发真正的移动、日程刷新或进房事件。 */
export function withAilinPreview(node: EventNode, state: GameState): EventNode {
  const stage = state.player.flags[AILIN_PREVIEW_STAGE];
  if (node.id !== 'dorm_hub' || (stage !== 'visiting' && stage !== 'guests')) return node;

  const titleKey = stage === 'visiting' ? 'ailin_wake.title' : node.titleKey;
  const next = stage === 'visiting' ? 'hub_return_from_304' : 'hub_ask_ailin_fog';
  return {
    ...node,
    titleKey,
    mapNodeId: stage === 'visiting' ? 'dorm_304' : node.id,
    mapChoicesOnly: true,
    world: node.world && { ...node.world, locationKey: titleKey, exits: [] },
    choices: node.choices.filter((choice) => choice.id === next),
  };
}

export function canStartAilinVisit(engine: GameEngine): boolean {
  const state = engine.store.getState();
  if (state.locationId !== 'dorm_hub' || state.player.flags[AILIN_PREVIEW_STAGE] !== 'returned' || state.player.flags.campus_restored) return false;
  if (state.player.flags.noah_awake !== true || state.npcs.noah?.status !== 'normal') return false;
  if (['noah', 'lina', 'ailin'].some((id) => isNpcPermanentlyRemoved(state, id))) return false;
  return getNpcLocation(state, engine.reg, 'noah') === 'dorm_hub';
}

/** 仅在玩家确认了可通行的离寝路线后调用，此时还没有移动或扣除路程时间。 */
export function startAilinVisit(engine: GameEngine): void {
  engine.store.batch(() => {
    engine.store.mutate((s) => { s.player.flags[AILIN_PREVIEW_STAGE] = 'guests'; });
    engine.effects.dispatchOne({
      type: 'emitLog',
      style: 'narrative',
      clearBefore: true,
      keys: [
        'ai_ailin.visit.door', 'ai_ailin.visit.guests', 'ai_ailin.visit.ask', 'ai_ailin.visit.ailin',
        'ai_ailin.visit.reply', 'ai_ailin.visit.aside', 'ai_ailin.visit.invite', 'ai_ailin.visit.seats',
      ],
    });
  });
}
