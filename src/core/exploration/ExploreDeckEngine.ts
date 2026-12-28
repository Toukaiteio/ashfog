import type { GameEngine } from '../../core/GameEngine';
import type { Effect, GameState } from '../../core/types';
import { applyExploreRoundStartBuffs } from '../party';

/**
 * 野外事件卡堆引擎（纯 TS）：
 * - 进入野外区域时按区域 + 时段动态生成 5~8 张事件卡堆（收尾保底高价值/收束卡）
 * - 处理完一张卡进入结算态，[ 继续 ] 后切下一张
 * - 连锁塞牌：高噪音选项向剩余卡堆插入追踪遭遇卡
 * - 状态混入：破损外套 → 寒雾渗透卡；污染 >= 60 → 异常文本提示
 * - 提前撤离：带走已有物资返回安全屋（卡堆含风险卡时附加轻量代价）
 */
export type ExploreCardKind = 'event' | 'encounter' | 'finale';

export interface ExploreCardChoice {
  id: string;
  labelKey: string;
  /** 后果方向预告微标（不剧透精确数字） */
  hints?: Array<{ kind: 'gain' | 'loss' | 'risk' | 'time' | 'durability'; textKey: string }>;
  /** 条件专属解（雾青染底）：需要包铁短杖 / 微光冲击 / 诺亚同行 */
  requires?: 'stick' | 'bolt' | 'noah';
  manaCost?: number;
  /** 连锁塞牌：处理后向剩余卡堆插入追踪遭遇卡 */
  plantsEncounter?: boolean;
  /** 效果与结算文本（引擎内硬编码分支） */
  resolve?: string;
}

export interface ExploreCardDef {
  id: string;
  kind: ExploreCardKind;
  titleKey: string;
  descKey: string;
  choices: ExploreCardChoice[];
}

export interface ExploreDeckState {
  regionId: string;
  /** 当前卡堆（待处理的卡 id 队列） */
  queue: string[];
  /** 已处理的卡数 */
  done: number;
  /** 当前卡 id（null = 卡堆已清空） */
  currentCardId: string | null;
  /** 结算态文本 key（处理完当前卡后暂存，[ 继续 ] 消费） */
  resultKey: string | null;
  /** 结算态物品拾取列表 */
  resultItems: string[];
  /** 卡堆是否混入了风险卡（撤离代价） */
  tainted: boolean;
  /** 处理过的卡 id（防重复生成） */
  processed: string[];
}

export const EXPLORE_CARD_POOL: Record<string, ExploreCardDef[]> = {
  dorm_outskirts: [
    {
      id: 'deck_vending',
      kind: 'event',
      titleKey: 'explore.deck.dorm_outskirts.vending.title',
      descKey: 'explore.deck.dorm_outskirts.vending.desc',
      choices: [
        { id: 'hit', labelKey: 'explore.deck.dorm_outskirts.vending.c_hit', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }], resolve: 'vend_hit' },
        { id: 'check', labelKey: 'explore.deck.dorm_outskirts.vending.c_check', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'time', textKey: 'explore.deck.hint.time' }], resolve: 'vend_check' },
      ],
    },
    {
      id: 'deck_bench',
      kind: 'event',
      titleKey: 'explore.deck.dorm_outskirts.bench.title',
      descKey: 'explore.deck.dorm_outskirts.bench.desc',
      choices: [
        { id: 'read', labelKey: 'explore.deck.dorm_outskirts.bench.c_read', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.info' }], resolve: 'bench_read' },
        { id: 'pry', labelKey: 'explore.deck.dorm_outskirts.bench.c_pry', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'risk', textKey: 'explore.deck.hint.risk' }], resolve: 'bench_pry', plantsEncounter: true },
      ],
    },
    {
      id: 'deck_shrub',
      kind: 'event',
      titleKey: 'explore.deck.dorm_outskirts.shrub.title',
      descKey: 'explore.deck.dorm_outskirts.shrub.desc',
      choices: [
        { id: 'pick', labelKey: 'explore.deck.dorm_outskirts.shrub.c_pick', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'time', textKey: 'explore.deck.hint.time' }], resolve: 'shrub_pick' },
        { id: 'deep', labelKey: 'explore.deck.dorm_outskirts.shrub.c_deep', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'loss', textKey: 'explore.deck.hint.health' }], resolve: 'shrub_deep' },
      ],
    },
    {
      id: 'deck_dog',
      kind: 'encounter',
      titleKey: 'explore.deck.dorm_outskirts.dog.title',
      descKey: 'explore.deck.dorm_outskirts.dog.desc',
      choices: [
        { id: 'sneak', labelKey: 'explore.deck.dorm_outskirts.dog.c_sneak', requires: 'bolt', manaCost: 8, hints: [{ kind: 'gain', textKey: 'explore.deck.hint.first_strike' }], resolve: 'dog_sneak' },
        { id: 'fight', labelKey: 'explore.deck.dorm_outskirts.dog.c_fight', hints: [{ kind: 'risk', textKey: 'explore.deck.hint.battle' }], resolve: 'dog_fight' },
        { id: 'avoid', labelKey: 'explore.deck.dorm_outskirts.dog.c_avoid', hints: [{ kind: 'time', textKey: 'explore.deck.hint.time' }], resolve: 'dog_avoid' },
        { id: 'stick_threat', labelKey: 'explore.deck.dorm_outskirts.dog.c_stick', requires: 'stick', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.deter' }], resolve: 'dog_stick' },
      ],
    },
    {
      id: 'deck_medkit',
      kind: 'finale',
      titleKey: 'explore.deck.dorm_outskirts.medkit.title',
      descKey: 'explore.deck.dorm_outskirts.medkit.desc',
      choices: [
        { id: 'direct', labelKey: 'explore.deck.dorm_outskirts.medkit.c_direct', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'loss', textKey: 'explore.deck.hint.pollute' }], resolve: 'box_direct' },
        { id: 'scout', labelKey: 'explore.deck.dorm_outskirts.medkit.c_scout', requires: 'bolt', manaCost: 6, hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'gain', textKey: 'explore.deck.hint.safe' }], resolve: 'box_scout' },
        { id: 'stick', labelKey: 'explore.deck.dorm_outskirts.medkit.c_stick', requires: 'stick', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'durability', textKey: 'explore.deck.hint.durability' }], resolve: 'box_stick' },
      ],
    },
    {
      id: 'deck_shadow',
      kind: 'encounter',
      titleKey: 'explore.deck.dorm_outskirts.shadow.title',
      descKey: 'explore.deck.dorm_outskirts.shadow.desc',
      choices: [
        { id: 'fight', labelKey: 'explore.deck.dorm_outskirts.shadow.c_fight', hints: [{ kind: 'risk', textKey: 'explore.deck.hint.battle' }], resolve: 'shadow_fight' },
        { id: 'flee', labelKey: 'explore.deck.dorm_outskirts.shadow.c_flee', hints: [{ kind: 'loss', textKey: 'explore.deck.hint.pollute' }], resolve: 'shadow_flee' },
      ],
    },
    {
      id: 'deck_chill',
      kind: 'event',
      titleKey: 'explore.deck.dorm_outskirts.chill.title',
      descKey: 'explore.deck.dorm_outskirts.chill.desc',
      choices: [
        { id: 'endure', labelKey: 'explore.deck.dorm_outskirts.chill.c_endure', hints: [{ kind: 'loss', textKey: 'explore.deck.hint.pollute' }], resolve: 'chill_endure' },
        { id: 'wrap', labelKey: 'explore.deck.dorm_outskirts.chill.c_wrap', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.safe' }], resolve: 'chill_wrap' },
      ],
    },
    {
      id: 'deck_cache',
      kind: 'finale',
      titleKey: 'explore.deck.dorm_outskirts.cache.title',
      descKey: 'explore.deck.dorm_outskirts.cache.desc',
      choices: [
        { id: 'take', labelKey: 'explore.deck.dorm_outskirts.cache.c_take', hints: [{ kind: 'gain', textKey: 'explore.deck.hint.gain' }, { kind: 'time', textKey: 'explore.deck.hint.time' }], resolve: 'cache_take' },
      ],
    },
  ],
};

/** 生成卡堆：从区域卡池按时段抽取 5~8 张，保底 1 张 finale 收尾 */
export function buildExploreDeck(regionId: string, timeMinutes: number, rng: () => number, state: GameState): string[] {
  const pool = EXPLORE_CARD_POOL[regionId];
  if (!pool) return [];
  const hour = Math.floor((timeMinutes % 1440) / 60);
  const night = hour >= 19 || hour < 6;
  // 夜间池：遭遇卡权重提高
  const encounters = pool.filter((c) => c.kind === 'encounter');
  const events = pool.filter((c) => c.kind === 'event');
  const finales = pool.filter((c) => c.kind === 'finale');
  const count = 5 + Math.floor(rng() * 4); // 5~8
  const deck: string[] = [];
  // 保底 1 张 finale
  deck.push(finales[Math.floor(rng() * finales.length)].id);
  // 遭遇卡张数：夜间 2~3，白天 1~2
  const encounterCount = night ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 2);
  for (let i = 0; i < encounterCount; i++) {
    deck.push(encounters[Math.floor(rng() * encounters.length)].id);
  }
  // 状态污染：破损外套混入寒雾卡
  const coat = state.equipment?.outerwear;
  if (coat && coat.durability <= 25 && pool.some((c) => c.id === 'deck_chill')) {
    deck.push('deck_chill');
  }
  // 其余用事件卡填充
  while (deck.length < count) {
    deck.push(events[Math.floor(rng() * events.length)].id);
  }
  // 洗牌（finale 固定在最后）
  const head = deck.slice(0, -1);
  for (let i = head.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [head[i], head[j]] = [head[j], head[i]];
  }
  return [...head, deck[deck.length - 1]];
}

/** 单卡结算：返回效果列表与结算文本 key */
export function resolveExploreChoice(cardId: string, choiceId: string): { effects: Effect[]; resultKey: string; items: string[]; plants: boolean } | null {
  void cardId;
  void choiceId;
  // 具体结算在 ExploreDeckEngine 中实现（依赖 engine 引用）
  return null;
}

/** 卡堆引擎运行时（依赖 GameEngine 执行效果） */
export class ExploreDeckEngine {
  constructor(private readonly engine: GameEngine) {}

  private get state(): ExploreDeckState | null {
    return this.engine.store.getState().exploreDeck ?? null;
  }

  private mutate(fn: (deck: ExploreDeckState) => void): void {
    this.engine.store.mutate((s) => {
      if (s.exploreDeck) fn(s.exploreDeck);
    });
  }

  /** 进入区域时生成卡堆 */
  enterRegion(regionId: string): void {
    const s = this.engine.store.getState();
    const deck = buildExploreDeck(regionId, s.time, () => this.engine.rng.next(), s);
    if (deck.length === 0) {
      this.engine.store.mutate((st) => {
        st.exploreDeck = null;
      });
      return;
    }
    this.engine.store.mutate((st) => {
      st.exploreDeck = {
        regionId,
        queue: deck.slice(1),
        done: 0,
        currentCardId: deck[0],
        resultKey: null,
        resultItems: [],
        tainted: false,
        processed: [],
      };
    });
    applyExploreRoundStartBuffs(this.engine.store.getState(), this.engine.rng, (fx) => this.engine.effects.dispatch(fx));
  }

  /** 离开区域时清空卡堆 */
  leaveRegion(): void {
    this.engine.store.mutate((st) => {
      st.exploreDeck = null;
    });
  }

  currentCard(): ExploreCardDef | null {
    const st = this.state;
    if (!st?.currentCardId) return null;
    return EXPLORE_CARD_POOL[st.regionId]?.find((c) => c.id === st.currentCardId) ?? null;
  }

  /** 是否处于结算态 */
  inResult(): boolean {
    return Boolean(this.state?.resultKey);
  }

  /** 处置选项（含条件专属解判定） */
  choose(choiceId: string): boolean {
    const st = this.state;
    const card = this.currentCard();
    if (!st || !card || st.resultKey) return false;
    const choice = card.choices.find((c) => c.id === choiceId);
    if (!choice) return false;
    const s = this.engine.store.getState();
    // 条件专属解门槛
    if (choice.requires === 'bolt' && !(s.learnedSpells ?? []).includes('glimmer_bolt')) return false;
    if (choice.requires === 'stick' && (s.inventory.wooden_stick ?? 0) <= 0) return false;
    if (choice.requires === 'noah' && !(s.npcs.noah?.isCompanion && s.npcs.noah.status === 'normal')) return false;
    if (choice.manaCost && (s.stats.aether ?? 0) < choice.manaCost) return false;

    const resolved = this.applyChoice(card.id, choiceId);
    if (!resolved) return false;

    this.mutate((d) => {
      d.done += 1;
      d.processed.push(card.id);
      d.resultKey = resolved.resultKey;
      d.resultItems = resolved.items;
      if (resolved.plants) {
        d.tainted = true;
        // 连锁塞牌：向剩余卡堆中部插入追踪遭遇卡
        const pool = EXPLORE_CARD_POOL[d.regionId] ?? [];
        const shadow = pool.find((c) => c.id === 'deck_shadow');
        if (shadow && !d.queue.includes('deck_shadow') && !d.processed.includes('deck_shadow')) {
          const at = Math.min(d.queue.length, 1 + Math.floor(Math.random() * 2));
          d.queue.splice(at, 0, 'deck_shadow');
        }
      }
    });
    this.engine.effects.dispatch(resolved.effects);
    this.engine.bus.emit('EXPLORE_CARD_RESOLVED', { cardId: card.id, choiceId });
    return true;
  }

  /** [ 继续 ]：消费结算态，切下一张卡（或清空卡堆） */
  advance(): boolean {
    const st = this.state;
    if (!st?.resultKey) return false;
    const next = st.queue[0] ?? null;
    this.mutate((d) => {
      d.queue = d.queue.slice(1);
      d.currentCardId = next;
      d.resultKey = null;
      d.resultItems = [];
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return next !== null;
  }

  /** 提前撤离：返回 true 表示允许离开；卡堆混入风险卡时附加轻量代价 */
  retreat(): { ok: boolean; costTime: number; costCorruption: number } {
    const st = this.state;
    if (!st) return { ok: false, costTime: 0, costCorruption: 0 };
    const costTime = st.tainted ? 10 : 0;
    const costCorruption = st.tainted ? 2 : 0;
    const effects: Effect[] = [];
    if (costTime > 0) effects.push({ type: 'advanceTime', minutes: costTime });
    if (costCorruption > 0) effects.push({ type: 'modifyStat', target: 'corruption', delta: costCorruption });
    if (effects.length) this.engine.effects.dispatch(effects);
    this.leaveRegion();
    this.engine.bus.emit('EXPLORE_RETREAT', { regionId: this.state?.regionId ?? '' });
    return { ok: true, costTime, costCorruption };
  }

  /** 各选项的具体效果与结算文案 */
  private applyChoice(cardId: string, choiceId: string): { effects: Effect[]; resultKey: string; items: string[]; plants: boolean } | null {
    const P = 'explore.deck.dorm_outskirts';
    const effects: Effect[] = [{ type: 'advanceTime', minutes: 10 }];
    const items: string[] = [];
    let resultKey = '';
    let plants = false;
    const key = (name: string) => `${P}.${name}`;

    switch (`${cardId}:${choiceId}`) {
      case 'deck_vending:hit':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'addItem', itemId: 'milk', count: 1 }, { type: 'unlockAchievement', id: 'ach_physical_repair' });
        items.push('milk');
        resultKey = key('res_vend_hit');
        break;
      case 'deck_vending:check':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'addItem', itemId: 'campus_junk', count: 1 });
        items.push('campus_junk');
        resultKey = key('res_vend_check');
        break;
      case 'deck_bench:read':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'setFlag', key: 'found_locker_307_clue', value: true }, { type: 'unlockGlossary', entryId: 'term:locker_307' });
        resultKey = key('res_bench_read');
        break;
      case 'deck_bench:pry':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 6 });
        effects.push({ type: 'addItem', itemId: 'campus_junk', count: 2 });
        items.push('campus_junk');
        resultKey = key('res_bench_pry');
        plants = true;
        break;
      case 'deck_shrub:pick':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'addItem', itemId: 'herb', count: 1 });
        items.push('herb');
        resultKey = key('res_shrub_pick');
        break;
      case 'deck_shrub:deep':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 6 });
        effects.push({ type: 'modifyStat', target: 'hp', delta: -6 });
        effects.push({ type: 'addItem', itemId: 'herb', count: 2 });
        items.push('herb');
        resultKey = key('res_shrub_deep');
        break;
      case 'deck_dog:sneak':
        effects.push({ type: 'startCombat', enemyId: 'feral_dog', initialDamage: 14 });
        resultKey = key('res_dog_sneak');
        break;
      case 'deck_dog:fight':
        effects.push({ type: 'startCombat', enemyId: 'feral_dog' });
        resultKey = key('res_dog_fight');
        break;
      case 'deck_dog:avoid':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        resultKey = key('res_dog_avoid');
        break;
      case 'deck_dog:stick_threat':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 2 });
        effects.push({ type: 'modifyNpcAttitude', npcId: 'noah', delta: 1, source: 'deck_dog_stick' });
        resultKey = key('res_dog_stick');
        break;
      case 'deck_medkit:direct':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 9 });
        effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'bandage', count: 1 });
        items.push('herb', 'bandage');
        resultKey = key('res_box_direct');
        break;
      case 'deck_medkit:scout':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'modifyStat', target: 'aether', delta: -6 });
        effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'stone_shard', count: 1 });
        items.push('herb', 'stone_shard');
        resultKey = key('res_box_scout');
        break;
      case 'deck_medkit:stick':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'bandage', count: 1 });
        items.push('herb', 'bandage');
        resultKey = key('res_box_stick');
        break;
      case 'deck_shadow:fight':
        effects.push({ type: 'startCombat', enemyId: 'feral_dog' });
        resultKey = key('res_shadow_fight');
        break;
      case 'deck_shadow:flee':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 6 });
        effects.push({ type: 'advanceTime', minutes: 10 });
        resultKey = key('res_shadow_flee');
        break;
      case 'deck_chill:endure':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 6 });
        resultKey = key('res_chill_endure');
        break;
      case 'deck_chill:wrap':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 2 });
        resultKey = key('res_chill_wrap');
        break;
      case 'deck_cache:take':
        effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });
        effects.push({ type: 'addItem', itemId: 'rations', count: 1 }, { type: 'addItem', itemId: 'moss_water', count: 1 });
        items.push('rations', 'moss_water');
        resultKey = key('res_cache_take');
        break;
      default:
        return null;
    }
    void plants;
    return { effects: effects as Effect[], resultKey, items, plants: ['deck_bench:pry'].includes(`${cardId}:${choiceId}`) };
  }

  /** 战斗胜利/撤离后回调：结算当前遭遇卡并进入结算态 */
  onCombatEnded(result: 'victory' | 'retreat' | 'defeat'): void {
    const st = this.state;
    if (!st?.currentCardId) return;
    if (result === 'defeat') return;
    const P = 'explore.deck.dorm_outskirts';
    const items: string[] = [];
    if (result === 'victory') {
      // 雾蚀流浪犬战利品：魔石碎屑
      items.push('stone_shard');
      this.engine.effects.dispatch([
        { type: 'addItem', itemId: 'stone_shard', count: 1 },
        { type: 'setFlag', key: 'first_combat_won', value: true },
        { type: 'unlockAchievement', id: 'ach_first_combat' },
      ]);
    }
    this.mutate((d) => {
      d.done += 1;
      d.processed.push(d.currentCardId!);
      d.resultKey = result === 'victory' ? `${P}.res_combat_win` : `${P}.res_combat_flee`;
      d.resultItems = items;
    });
    this.engine.bus.emit('EXPLORE_CARD_RESOLVED', { cardId: st.currentCardId, choiceId: 'combat' });
  }
}

export type ExploreDeckEngineType = ExploreDeckEngine;
