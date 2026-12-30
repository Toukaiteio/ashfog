import type { GameEngine } from '../GameEngine';
import type { Effect } from '../types';
import type { TraitId } from './config';
import { regionMetaById } from './config';
import { restRecoveryMultiplier } from './portableCraft';
import { hasTrait, isNoahComaPresent } from './deckEngineV2';
import { currentDay, refreshNpcDynamic } from './npcEco';
import { runPostSleepAilinCare } from './ailinCare';
import { DEFAULT_WAKE_MINUTES, getForcedDressMorningWakeMinutes } from '../npc/schedule';

export type VigilMode = 'lit' | 'dim' | 'dark';

export const VIGIL_OPTIONS: Array<{
  mode: VigilMode;
  label: string;
  costText: string;
  desc: string;
  costItem: string | null;
  restoreRatio: number;
}> = [
  { mode: 'lit', label: '亮灯', costText: '碎屑 ×1', desc: '恢复 100%', costItem: 'stone_shard', restoreRatio: 1 },
  { mode: 'dim', label: '微光', costText: '魔石粉 ×1', desc: '恢复 80%', costItem: 'mat_dust', restoreRatio: 0.8 },
  { mode: 'dark', label: '熄灯', costText: '无消耗', desc: '恢复 55%', costItem: null, restoreRatio: 0.55 },
];

export function canAffordVigil(engine: GameEngine, mode: VigilMode): boolean {
  const opt = VIGIL_OPTIONS.find((o) => o.mode === mode)!;
  if (!opt.costItem) return true;
  return (engine.store.getState().inventory[opt.costItem] ?? 0) >= 1;
}

export function hasTraitEngine(engine: GameEngine, trait: TraitId): boolean {
  return hasTrait(engine.store.getState(), trait);
}

/** 睡眠到次日清晨：按日程起床，应用守夜燃料消耗与营养恢复倍率。 */
export function sleepWithVigil(engine: GameEngine, mode: VigilMode, opts?: { noahCare?: boolean }): boolean {
  const s = engine.store.getState();
  if (s.combat) return false;
  if (!canAffordVigil(engine, mode)) return false;

  const prev = s.time;
  const nextDayIndex = Math.floor(prev / 1440) + 1;
  const nextDayStart = nextDayIndex * 1440;
  const forcedWake = getForcedDressMorningWakeMinutes(s, engine.reg, nextDayIndex + 1);
  const target = nextDayStart + (forcedWake ?? DEFAULT_WAKE_MINUTES);
  const opt = VIGIL_OPTIONS.find((o) => o.mode === mode)!;

  const effects: Effect[] = [{ type: 'setFlag', key: 'sleep_in_progress', value: true }];
  if (opt.costItem) effects.push({ type: 'removeItem', itemId: opt.costItem, count: 1 });
  // 熄灯摸黑不喝不吃的食物损耗按 8 小时算
  effects.push({ type: 'modifyStat', target: 'hunger', delta: -10 });
  effects.push({ type: 'modifyStat', target: 'thirst', delta: -10 });
  // 干粮长期单一饮食缓慢掉营养（睡前若刚吃过干粮且营养偏低）
  if ((s.stats.hunger ?? 100) < 40 && (s.stats.nutrition ?? 100) > 10) {
    effects.push({ type: 'modifyStat', target: 'nutrition', delta: -3 });
  }

  const nutMul = restRecoveryMultiplier(s.stats.nutrition ?? 100);
  const ratio = opt.restoreRatio * nutMul;
  const maxHp = 100;
  const maxMp = 100;
  effects.push({ type: 'modifyStat', target: 'hp', set: Math.min(maxHp, Math.round((s.stats.hp ?? maxHp) + (maxHp - (s.stats.hp ?? 0)) * ratio)) });
  effects.push({ type: 'modifyStat', target: 'aether', set: Math.min(maxMp, Math.round((s.stats.aether ?? 0) + (maxMp - (s.stats.aether ?? 0)) * ratio)) });
  // 休息只区分恢复比例，不再按守夜模式附加污染惩罚。

  // 直接在 store 写入时间与 vigilLight，然后统一走 EffectDispatcher 推进 cross-day 回调
  engine.store.mutate((st) => {
    st.vigilLight = mode;
  });
  engine.effects.dispatch([
    { type: 'setFlag', key: 'sleep_in_progress', value: false },
  ]);
  // 用 setTime 触发跨天（WorldSimulation 会按 vigilLight 处理魔石灯庇护内的恢复）
  engine.effects.dispatch([{ type: 'setTime', minutes: target }]);
  engine.effects.dispatch(effects.filter((e) => e.type !== 'setFlag'));

  // 仅旧撤离存档沿用锚灯庇护，正常调查石室不会凭空点灯。
  if (s.locationId === 'exile_drain_room' && s.player.flags.evac_run_done) {
    engine.store.mutate((st) => {
      st.player.flags.exile_anchor_lit = true;
    });
  }
  void opts;
  engine.bus.emit('SLEPT_WITH_VIGIL', { mode, prevTime: prev });
  runPostSleepHooks(engine);
  return true;
}

/** 睡醒后照常刷新 NPC 和委托照护，不插入驻地事件。 */
export function runPostSleepHooks(engine: GameEngine): void {
  refreshNpcDynamic(engine);
  runPostSleepAilinCare(engine);
  checkEvacOmenProgress(engine, currentDay(engine.store.getState()));
}

export function isFootholdLocation(locationId: string, stateLocationId: string): boolean {
  void locationId;
  return stateLocationId === 'dorm_hub' || stateLocationId === 'exile_drain_room' || stateLocationId === 'evac_hall';
}

/** 跨日、睡醒和进大厅可能重复检查。结霜只做标记，石室调查由玩家在炉房发起。 */
export function checkEvacOmenProgress(engine: GameEngine, day: number): void {
  const { flags } = engine.store.getState().player;
  if (day < 4 || flags.campus_restored || flags.campus_frost) return;
  engine.store.mutate((st) => { st.player.flags.campus_frost = true; });
}

export function onEnterHallEvacCheck(engine: GameEngine): void {
  checkEvacOmenProgress(engine, currentDay(engine.store.getState()));
}

// 兼容旧调用方：检查只补结霜标记，不再推进撤离或替换当前剧情。
export {
  onEnterHallEvacCheck as evaluateEvacStageTransition,
  onEnterHallEvacCheck as triggerEvacOmenStage,
  onEnterHallEvacCheck as advanceToEvacBrief,
  onEnterHallEvacCheck as startEvacBriefingModalCard,
};

export function startEvacMarch(_engine: GameEngine): boolean {
  return false;
}

/** 诺亚照护（昏迷擦拭降温 / 喂温饮；清醒日常互动按 诺亚对你的态度 阶段开放） */
export function careNoahAction(engine: GameEngine, kind: 'wipe' | 'feed_warm' | 'daily_chat' | 'daily_walk' | 'gift_trinket', trinketId?: string): boolean {
  const s = engine.store.getState();
  if (s.combat) return false;
  const day = Math.floor(s.time / 1440) + 1;
  const waterSaver = hasTrait(s, 'water_saver');

  if (kind === 'wipe' && isNoahComaPresent(s)) {
    const waterItem = waterSaver ? null : ((s.inventory.clean_water ?? 0) > 0 ? 'clean_water' : 'moss_water');
    if (!waterSaver && (!waterItem || (s.inventory[waterItem] ?? 0) <= 0)) return false;
    const effects: Effect[] = [{ type: 'advanceTime', minutes: 20 }];
    if (waterItem) effects.push({ type: 'removeItem', itemId: waterItem, count: 1 });
    engine.effects.dispatch(effects);
    engine.simulation.modifyNoahCorruption(waterSaver ? -8 : -10);
    engine.modifyNpcAttitude('noah', 1, { source: 'care_wipe' });
    engine.appendLog('expansion.care.wipe_ok', 'narrative', undefined, true);
    return true;
  }

  if (kind === 'feed_warm' && isNoahComaPresent(s)) {
    if ((s.inventory.warm_milk ?? 0) <= 0) return false;
    engine.effects.dispatch([
      { type: 'removeItem', itemId: 'warm_milk', count: 1 },
      { type: 'advanceTime', minutes: 20 },
    ]);
    engine.simulation.modifyNoahCorruption(-8);
    engine.modifyNpcAttitude('noah', 2, { source: 'care_warm' });
    engine.appendLog('expansion.care.feed_ok', 'narrative', undefined, true);
    return true;
  }

  const noah = s.npcs.noah;
  if (!noah || noah.status !== 'normal' || noah.permanentlyRemoved) return false;

  if (kind === 'daily_chat') {
    const flag = `noah_daily_chat_${day}`;
    if (s.player.flags[flag]) return false;
    engine.effects.dispatch([
      { type: 'setFlag', key: flag, value: true },
      { type: 'advanceTime', minutes: 20 },
      { type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'daily_chat' },
    ]);
    engine.appendLog('expansion.care.chat_ok', 'narrative', undefined, true);
    return true;
  }

  if (kind === 'daily_walk') {
    const stageOk = ['friend', 'above_friend', 'like', 'adore'].includes(noah.attitudeStage) && (noah.attitude >= 40 || noah.attitudeStage !== 'friend');
    const flag = `noah_daily_walk_${day}`;
    if (!stageOk || s.player.flags[flag]) return false;
    engine.effects.dispatch([
      { type: 'setFlag', key: flag, value: true },
      { type: 'advanceTime', minutes: 30 },
      { type: 'modifyNpcAttitude', npcId: 'noah', delta: 3, source: 'daily_walk' },
      { type: 'modifyStat', target: 'corruption', delta: 2 },
    ]);
    engine.appendLog('expansion.care.walk_ok', 'narrative', undefined, true);
    return true;
  }

  if (kind === 'gift_trinket' && trinketId) {
    if (!['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].includes(trinketId)) return false;
    if ((s.inventory[trinketId] ?? 0) <= 0) return false;
    engine.effects.dispatch([
      { type: 'removeItem', itemId: trinketId, count: 1 },
      { type: 'advanceTime', minutes: 10 },
      { type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'souvenir' },
    ]);
    if (trinketId === 'souvenir_mint') {
      engine.appendLog('expansion.care.mint_ok', 'narrative', undefined, true);
    } else {
      engine.appendLog('expansion.care.trinket_ok', 'narrative', { name: engine.reg.t(engine.reg.items.get(trinketId).nameKey) }, true);
    }
    return true;
  }

  return false;
}

/** 向 NPC 赠送小物件（莉娜 / 薇拉 / 霍尔） */
export function giftTrinketToNpc(engine: GameEngine, npcId: string, itemId: string): boolean {
  const s = engine.store.getState();
  if (!['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].includes(itemId)) return false;
  if ((s.inventory[itemId] ?? 0) <= 0) return false;
  if (!['lina', 'vera', 'horl'].includes(npcId)) return false;
  engine.effects.dispatch([
    { type: 'removeItem', itemId, count: 1 },
    { type: 'modifyNpcAttitude', npcId, delta: 2, source: 'souvenir' },
  ]);
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

export function regionNameOf(_engine: GameEngine, regionId: string): string {
  const meta = regionMetaById(regionId);
  if (meta) return meta.name;
  return regionId;
}
