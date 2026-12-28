import type { GameEngine } from './GameEngine';
import { evaluateCondition } from './ConditionEvaluator';
import { AILIN_TEMP_IN_PARTY_FLAG, isNoahActiveInParty } from './party';
import type { Condition, Effect, GameState } from './types';
import type { NpcStatus } from './npc/types';

/** 事件链节点完成效果（声明式） */
export interface EventChainCompleteEffects {
  /** 强制将玩家与当前队伍位移至指定区域/节点 */
  relocateTo?: string;
  /** 变更指定 NPC 状态 */
  npcStatusChanges?: Array<{ npcId: string; status: NpcStatus }>;
  /** 调整临时入队状态（如艾琳昏迷临时加入队伍待带回） */
  tempPartyChanges?: Array<{ npcId: string; inParty: boolean; flagKey?: string }>;
  /** 额外写入的标记 */
  setFlags?: Record<string, boolean | number | string>;
  /** 额外执行的通用效果 */
  effects?: Effect[];
}

/** 通用事件链阶段定义 */
export interface EventChainStageDef {
  stage: number;
  /** 可触发区域 id 集合（为空则不限制） */
  regionIds?: string[];
  /** 排除区域 id 集合（如宿舍、校园后的空地） */
  excludeRegionIds?: string[];
  /** 触发概率（0..1，1 表示必然触发） */
  triggerChance: number;
  /** 跳过条件：满足时永久标记本阶段已跳过，指针直接顺延至下一阶段 */
  skipCondition?: Condition;
  /** 正文（支持条件段落） */
  logKeys: Array<{ key: string; condition?: Condition }>;
  /** 阶段完成效果 */
  onCompleteEffects?: EventChainCompleteEffects;
}

/** 通用事件链定义 */
export interface EventChainDef {
  id: string;
  /** 指针标记 key（存储当前阶段号或 'done' / 'closed'） */
  stageFlag: string;
  /** 链整体激活前置条件 */
  activeCondition: Condition;
  /** 阶段列表（按 stage 升序） */
  stages: EventChainStageDef[];
}

/** 不可触发随机事件链阶段 1 的安全/目标区域 */
const DORM_AND_BACK_LOT_REGIONS = new Set([
  'dorm_hub',
  'dorm_hall',
  'exile_drain_room',
  'drain_stone_room',
  'back_lot',
  'region_back_lot',
]);

/** 判断当前探索队伍中是否存在诺亚（清醒） */
export function isNoahInExploreParty(state: GameState): boolean {
  return isNoahActiveInParty(state);
}

const FIND_AILIN_ACTIVE_COND: Condition = {
  all: [
    { timedObjective: 'find_ailin', status: 'active' },
    { npcStatus: 'ailin', equals: 'missing' },
  ],
};

/** 「寻找艾琳」三阶段随机事件链 */
export const FIND_AILIN_EVENT_CHAIN: EventChainDef = {
  id: 'find_ailin',
  stageFlag: 'chain_find_ailin_stage',
  activeCondition: FIND_AILIN_ACTIVE_COND,
  stages: [
    {
      stage: 1,
      excludeRegionIds: [...DORM_AND_BACK_LOT_REGIONS],
      // 外出探索时偏小概率随机触发（18%）
      triggerChance: 0.18,
      // 玩家直接前往校园后的空地时，自动永久跳过阶段 1，直接进入阶段 2
      skipCondition: {
        any: [
          { flag: 'entering_back_lot', equals: true },
        ],
      },
      logKeys: [
        { key: 'lina_ailin.chain.s1_1' },
        { key: 'lina_ailin.chain.s1_2' },
        { key: 'lina_ailin.chain.s1_noah', condition: { isCompanion: 'noah', equals: true } },
        { key: 'lina_ailin.chain.s1_3' },
      ],
      onCompleteEffects: {
        relocateTo: 'region_back_lot',
        setFlags: { chain_find_ailin_stage: 2 },
      },
    },
    {
      stage: 2,
      regionIds: ['back_lot', 'region_back_lot'],
      triggerChance: 1,
      logKeys: [
        { key: 'lina_ailin.chain.s2_1' },
        { key: 'lina_ailin.chain.s2_2' },
        {
          key: 'lina_ailin.chain.s2_noah_low',
          condition: { all: [{ isCompanion: 'noah', equals: true }, { npcAttitude: 'noah', op: 'lt', value: 60 }] },
        },
        {
          key: 'lina_ailin.chain.s2_noah_high',
          condition: { all: [{ isCompanion: 'noah', equals: true }, { npcAttitude: 'noah', op: 'gte', value: 60 }] },
        },
      ],
      onCompleteEffects: {
        setFlags: {
          chain_find_ailin_stage: 3,
          chain_find_ailin_stage3_armed: false,
        },
      },
    },
    {
      stage: 3,
      regionIds: ['back_lot', 'region_back_lot'],
      triggerChance: 1,
      logKeys: [
        { key: 'lina_ailin.chain.s3_1' },
        { key: 'lina_ailin.chain.s3_2' },
        { key: 'lina_ailin.chain.s3_3' },
        { key: 'lina_ailin.chain.s3_noah', condition: { isCompanion: 'noah', equals: true } },
        { key: 'lina_ailin.chain.s3_4' },
      ],
      onCompleteEffects: {
        npcStatusChanges: [{ npcId: 'ailin', status: 'coma' }],
        tempPartyChanges: [{ npcId: 'ailin', inParty: true, flagKey: AILIN_TEMP_IN_PARTY_FLAG }],
        setFlags: {
          chain_find_ailin_stage: 'done',
          ailin_found_pending_return: true,
        },
      },
    },
  ],
};

function currentStageOf(state: GameState, chain: EventChainDef): number | 'done' | 'closed' {
  const raw = state.player.flags[chain.stageFlag];
  if (raw === 'done' || raw === 'closed') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return chain.stages[0]?.stage ?? 1;
}

function executeCompleteEffects(engine: GameEngine, fx: EventChainCompleteEffects | undefined): void {
  if (!fx) return;
  const dispatched: Effect[] = [];

  if (fx.npcStatusChanges) {
    for (const ch of fx.npcStatusChanges) {
      dispatched.push({ type: 'setNpcStatus', npcId: ch.npcId, status: ch.status });
    }
  }
  if (fx.tempPartyChanges) {
    for (const tp of fx.tempPartyChanges) {
      if (tp.flagKey) dispatched.push({ type: 'setFlag', key: tp.flagKey, value: tp.inParty });
      dispatched.push({ type: 'setNpcCompanion', npcId: tp.npcId, isCompanion: tp.inParty });
    }
  }
  if (fx.setFlags) {
    for (const [key, value] of Object.entries(fx.setFlags)) {
      dispatched.push({ type: 'setFlag', key, value });
    }
  }
  if (fx.effects?.length) {
    dispatched.push(...fx.effects);
  }
  if (fx.relocateTo) {
    dispatched.push({ type: 'gotoNode', nodeId: fx.relocateTo });
  }
  if (dispatched.length > 0) {
    engine.effects.dispatch(dispatched);
    engine.simulation.syncPartyBuffs();
  }
}

/** 评估并推进指定事件链（支持 skip_condition 自动跳过与 on_complete_effects 强制位移/入队） */
export function evaluateEventChainOnRegion(
  engine: GameEngine,
  regionId: string,
  chain: EventChainDef = FIND_AILIN_EVENT_CHAIN,
  opts?: { isBackLotExploreAction?: boolean },
): boolean {
  const state = engine.store.getState();
  const stageVal = currentStageOf(state, chain);
  if (stageVal === 'done' || stageVal === 'closed') return false;
  if (!evaluateCondition(chain.activeCondition, { state, reg: engine.reg })) return false;

  const isBackLot = regionId === 'back_lot' || regionId === 'region_back_lot';

  // 先执行 skip_condition 判定（进入校园后的空地时自动永久跳过阶段 1）
  while (true) {
    const curState = engine.store.getState();
    const curStageNum = currentStageOf(curState, chain);
    if (curStageNum === 'done' || curStageNum === 'closed') return false;
    const def = chain.stages.find((s) => s.stage === curStageNum);
    if (!def) return false;

    const skipCtxState: GameState = isBackLot
      ? { ...curState, flags: { ...curState.flags, entering_back_lot: true } }
      : curState;
    if (def.skipCondition && evaluateCondition(def.skipCondition, { state: skipCtxState, reg: engine.reg })) {
      const nextStage = chain.stages.find((s) => s.stage > curStageNum);
      engine.store.mutate((s) => {
        s.player.flags[`chain_${chain.id}_skipped_${curStageNum}`] = true;
        s.player.flags[chain.stageFlag] = nextStage ? nextStage.stage : 'done';
      });
      continue;
    }
    break;
  }

  const freshState = engine.store.getState();
  const curStageNum = currentStageOf(freshState, chain);
  if (curStageNum === 'done' || curStageNum === 'closed') return false;
  const def = chain.stages.find((s) => s.stage === curStageNum);
  if (!def) return false;

  // 区域匹配判定
  if (def.excludeRegionIds?.includes(regionId)) return false;
  if (def.regionIds && def.regionIds.length > 0 && !def.regionIds.includes(regionId)) return false;

  // 阶段 3 必须是在完成阶段 2 后「再次」在校园后的空地探索时才触发
  if (chain.id === 'find_ailin' && curStageNum === 3) {
    if (!opts?.isBackLotExploreAction && freshState.player.flags.chain_find_ailin_stage3_armed !== true) {
      return false;
    }
  }

  // 概率判定
  if (def.triggerChance < 1 && engine.rng.next() >= def.triggerChance) {
    return false;
  }

  // 根据「诺亚是否清醒在当前探索队伍中」构造条件上下文
  const noahInParty = isNoahInExploreParty(freshState);
  const conditionalKeys = def.logKeys
    .filter((entry) => {
      if (!entry.condition) return true;
      const evalState: GameState = {
        ...freshState,
        npcs: {
          ...freshState.npcs,
          ...(freshState.npcs.noah
            ? { noah: { ...freshState.npcs.noah, isCompanion: noahInParty } }
            : {}),
        },
      };
      return evaluateCondition(entry.condition, { state: evalState, reg: engine.reg });
    })
    .map((entry) => ({ key: entry.key }));

  // 阶段 1 触发时若仍在卡堆模式，先清理卡堆再强制位移到校园后的空地
  if (def.onCompleteEffects?.relocateTo && engine.store.getState().exploreDeckV2) {
    engine.store.mutate((s) => {
      s.exploreDeckV2 = null;
    });
  }

  if (conditionalKeys.length > 0) {
    engine.effects.dispatch([
      {
        type: 'emitLog',
        style: 'narrative',
        clearBefore: Boolean(def.onCompleteEffects?.relocateTo),
        conditionalKeys,
      },
    ]);
  }

  executeCompleteEffects(engine, def.onCompleteEffects);
  return true;
}

/** 玩家带着临时昏迷入队的艾琳回到宿舍后，自动完成「寻找艾琳」限时目标 */
export function checkAilinReturnToDorm(engine: GameEngine): void {
  const s = engine.store.getState();
  if (s.locationId !== 'dorm_hub' && s.locationId !== 'dorm_hall') return;
  if (s.player.flags.ailin_found_pending_return !== true) return;
  const obj = s.timedObjectives?.find_ailin;
  if (!obj || obj.status !== 'active') return;

  engine.effects.dispatch([
    { type: 'setFlag', key: 'ailin_found_pending_return', value: false },
    { type: 'setFlag', key: AILIN_TEMP_IN_PARTY_FLAG, value: false },
    { type: 'setNpcCompanion', npcId: 'ailin', isCompanion: false },
    { type: 'setFlag', key: 'chain_find_ailin_stage', value: 'closed' },
    { type: 'completeTimedObjective', objectiveId: 'find_ailin', by: 'player' },
  ]);
  engine.simulation.syncPartyBuffs();
}
