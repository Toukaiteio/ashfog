import type { GameEngine } from '../GameEngine';
import type { Effect } from '../types';
import type { TraitId } from './config';
import { regionMetaById } from './config';
import { restRecoveryMultiplier } from './portableCraft';
import { hasTrait, isNoahComaPresent } from './deckEngineV2';
import { getAccessibleItemCount } from '../itemRouting';
import { refreshNpcDynamic } from './npcEco';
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
  footholdChance: number;
}> = [
  { mode: 'lit', label: '亮灯', costText: '碎屑 ×1', desc: '恢复 100%', costItem: 'stone_shard', restoreRatio: 1, footholdChance: 0.22 },
  { mode: 'dim', label: '微光', costText: '魔石粉 ×1', desc: '恢复 80%', costItem: 'mat_dust', restoreRatio: 0.8, footholdChance: 0.6 },
  { mode: 'dark', label: '熄灯', costText: '无消耗', desc: '恢复 55% · 易出事', costItem: null, restoreRatio: 0.55, footholdChance: 0.95 },
];

export function canAffordVigil(engine: GameEngine, mode: VigilMode): boolean {
  const opt = VIGIL_OPTIONS.find((o) => o.mode === mode)!;
  if (!opt.costItem) return true;
  return (engine.store.getState().inventory[opt.costItem] ?? 0) >= 1;
}

export function hasTraitEngine(engine: GameEngine, trait: TraitId): boolean {
  return hasTrait(engine.store.getState(), trait);
}

/** 睡眠到次日清晨：应用守夜燃料消耗与恢复倍率，处理营养与驻地突发 */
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

  // 流亡期庇护用锚灯燃料：从随身灯续航扣减或魔石碎屑自动补一点
  if (s.locationId === 'exile_drain_room') {
    engine.store.mutate((st) => {
      st.player.flags.exile_anchor_lit = true;
    });
  }
  void opts;
  engine.bus.emit('SLEPT_WITH_VIGIL', { mode, prevTime: prev });
  runPostSleepHooks(engine);
  return true;
}

/** 既有「睡到明早」选项执行后的统一后处理（驻守突发 / 结界征兆 / NPC 刷新） */
export function runPostSleepHooks(engine: GameEngine): void {
  const s = engine.store.getState();
  const day = Math.floor(s.time / 1440) + 1;
  refreshNpcDynamic(engine);
  runPostSleepAilinCare(engine);

  // 结界征兆检查优先于普通驻地突发
  checkEvacOmenProgress(engine, day);

  // 只有在家/临时落脚点时才触发驻地突发卡
  const footholdNode = isFootholdLocation(engine.store.getState().locationId, s.locationId);
  if (footholdNode && s.player.flags.foothold_cards_suspended !== true && s.evacStep !== undefined && s.evacStep < 4) {
    const mode: VigilMode = s.locationId === 'exile_drain_room' ? (s.player.flags.exile_anchor_lit ? 'dim' : 'dark') : (s.vigilLight ?? 'lit');
    const chance = VIGIL_OPTIONS.find((o) => o.mode === mode)?.footholdChance ?? 0.25;
    const lastDay = s.lastFootholdDeckDay ?? 0;
    if (lastDay !== day && engine.rng.next() < chance) {
      const opened = engine.deckEngineV2.openFootholdDeck();
      if (opened) {
        engine.store.mutate((st) => { st.lastFootholdDeckDay = day; });
      }
    }
  }
}

export function isFootholdLocation(locationId: string, stateLocationId: string): boolean {
  void locationId;
  return stateLocationId === 'dorm_hub' || stateLocationId === 'exile_drain_room' || stateLocationId === 'evac_hall';
}

/** 结界衰减与撤离四阶段推进 */
export function evaluateEvacStageTransition(engine: GameEngine): void {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  const day = Math.floor(s.time / 1440) + 1;

  if (step === 0) {
    const initialDone = Boolean(
      s.player.flags.prologue_completed ||
      s.player.flags.noah_awake ||
      s.player.flags.omen_frost_seen ||
      s.visitedNodes.some((n) => n === 'dorm_outskirts' || n === 'campus_shop' || n === 'teaching_corridor') ||
      Object.values(s.regionIntel).some((r) => r.exploration >= 25),
    );
    if (day >= 4 && initialDone) {
      triggerEvacOmenStage(engine);
    }
  }
}

export function triggerEvacOmenStage(engine: GameEngine): void {
  const s = engine.store.getState();
  if ((s.evacStep ?? 0) >= 1 || s.combat || s.exploreDeckV2) return;
  engine.store.mutate((st) => {
    st.evacStep = 1;
    st.evacOmenSeenCount = st.evacOmenSeenCount ?? 0;
    st.evacOmenLastDay = Math.floor(st.time / 1440) + 1;
  });
  engine.bus.emit('EVAC_STAGE_CHANGED', { stage: 1 });
  // 第 1 张征兆卡先以单卡形式在落脚点/大厅插入（仅非宿舍房间原地时也支持）
  engine.deckEngineV2.openStoryDeck(['evac_omen_frost']);
  engine.store.mutate((st) => {
    if (st.exploreDeckV2) st.exploreDeckV2.mode = 'foothold'; // 征兆卡处理完自动回到大厅/房间，不阻塞剧情
    st.player.flags.evac_omen_1_dealt = true;
  });
}

export function checkEvacOmenProgress(engine: GameEngine, day: number): void {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  if (step === 1) {
    const firstSeen = Boolean(s.player.flags.evac_omen_1_dealt);
    const lastDay = s.evacOmenLastDay ?? day;
    if (firstSeen && !s.player.flags.evac_omen_2_dealt && (day > lastDay || s.player.flags.omen_frost_seen)) {
      // 跨日时不覆盖正在结算的探索、战斗或前一张征兆。
      if (s.combat || s.exploreDeckV2 || !engine.deckEngineV2.openStoryDeck(['evac_omen_flicker'])) return;
      engine.store.mutate((st) => {
        st.evacOmenLastDay = day;
        st.player.flags.evac_omen_2_dealt = true;
        if (st.exploreDeckV2) st.exploreDeckV2.mode = 'foothold';
      });
    } else if (s.player.flags.evac_omen_2_dealt && s.player.flags.omen_flicker_seen) {
      advanceToEvacBrief(engine);
    }
  } else if (step === 0) {
    evaluateEvacStageTransition(engine);
  }
}

export function advanceToEvacBrief(engine: GameEngine): void {
  engine.store.mutate((st) => {
    st.evacStep = 2;
    st.player.flags.ward_weak_notice = true;
  });
  engine.bus.emit('EVAC_STAGE_CHANGED', { stage: 2 });
}

/** 进入大厅时触发门外敲门声与大厅说明 */
export function onEnterHallEvacCheck(engine: GameEngine): void {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  if (step === 2 && !s.evacDoorKnockDone) {
    engine.store.mutate((st) => { st.evacDoorKnockDone = true; });
    engine.appendLog('expansion.evac.door_knock_1', 'narrative', undefined, true);
    engine.appendLog('expansion.evac.door_knock_2', 'narrative');
  }
}

/** 阶段 2：大厅说明并进入打包整备（附带随身锚灯） */
export function startEvacBriefingModalCard(engine: GameEngine): void {
  const s = engine.store.getState();
  if (s.combat || s.exploreDeckV2) return;
  engine.store.mutate((st) => {
    st.evacStep = Math.max(st.evacStep ?? 2, 2);
    st.evacBriefDone = true;
  });
  engine.appendLog('expansion.evac.hall_brief_1', 'narrative', undefined, true);
  engine.appendLog('expansion.evac.hall_brief_2', 'narrative');
  engine.appendLog('expansion.evac.hall_brief_3', 'narrative');
  engine.deckEngineV2.openStoryDeck(['evac_hall_briefing']);
}

/** 阶段 3 → 出发：霍尔递来便携式微型锚灯并进入 4 张撤离冲散卡 */
export function startEvacMarch(engine: GameEngine): boolean {
  const s = engine.store.getState();
  if (s.combat) return false;
  if (s.exploreDeckV2 && s.exploreDeckV2.currentCardId && !s.exploreDeckV2.resultText) {
    // 先结束手上非撤离卡片再出发
    if (s.exploreDeckV2.mode !== 'evac') return false;
  }
  const hasLamp = getAccessibleItemCount(s, 'anchor_lamp') > 0;
  engine.effects.dispatch([
    { type: 'addItem', itemId: 'anchor_lamp', count: 1 },
    { type: 'setFlag', key: 'has_anchor_lamp_from_horl', value: true },
  ]);
  engine.appendLog(hasLamp ? 'expansion.evac.anchor_already' : 'expansion.evac.anchor_gift', 'narrative', undefined, true);
  engine.store.mutate((st) => {
    st.evacStep = 4;
    st.exploreDeckV2 = null;
  });
  engine.deckEngineV2.openStoryDeck(['evac_run_1_leave']);
  engine.bus.emit('EVAC_STAGE_CHANGED', { stage: 4 });
  return true;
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
