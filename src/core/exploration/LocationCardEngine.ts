import type { CardChoiceDef, LocationCardDef, LocationCardProgress } from './cards';
import { DORM_OUTSKIRTS_CARDS } from './cards';
import type { Effect, GameState, LogStyle } from '../types';
import type { ContentRegistry } from '../Registry';
import type { StateStore } from '../StateStore';
import type { EventBus } from '../EventBus';
import type { EffectDispatcher } from '../EffectDispatcher';

const REGION_OUTSKIRTS = 'dorm_outskirts';

function emptyProgress(): Record<string, LocationCardProgress> {
  return Object.fromEntries(
    DORM_OUTSKIRTS_CARDS.map((c) => [c.id, { status: 'unvisited' as const, visible: c.startsVisible, expanded: false }]),
  );
}

/**
 * 地点卡片探索引擎（纯 TS）：
 * - 初始可见卡片 1/2/3（未靠近浅灰虚线框），点击展开进入「待处理」（实线框）
 * - 手段检定：法术（需学会对应魔法且魔力足够）或工具（包铁短杖），不满足时禁用并显示 lock 图标
 * - 基础污染 +4 乘当前昼夜灰雾潮汐倍率（卡片 4 直接翻找额外污染 +5 也乘时段倍率）
 * - 处理完卡片 3（野犬）后动态翻出卡片 4（派发 CARD_REVEALED 事件供音效与滑入动画）
 * - 4 张全部清空时探索度 100%，提供一键采集（30 分钟、受时段倍率污染影响，获得新鲜净化草或魔石碎屑）
 */
export class LocationCardEngine {
  constructor(
    private readonly store: StateStore,
    private readonly bus: EventBus,
    reg: ContentRegistry,
    private readonly effects: EffectDispatcher,
  ) {
    void reg;
  }

  defs(): LocationCardDef[] {
    return DORM_OUTSKIRTS_CARDS;
  }

  ensureInitialized(): void {
    if (!this.store.getState().locationCards || Object.keys(this.store.getState().locationCards).length === 0) {
      this.store.mutate((s) => {
        s.locationCards = emptyProgress();
      });
    }
  }

  listForRegion(regionId: string): Array<{ def: LocationCardDef; prog: LocationCardProgress }> {
    this.ensureInitialized();
    if (regionId !== REGION_OUTSKIRTS) return [];
    const s = this.store.getState();
    return DORM_OUTSKIRTS_CARDS.map((def) => ({ def, prog: s.locationCards[def.id] ?? { status: 'unvisited', visible: def.startsVisible, expanded: false } }))
      .filter((x) => x.prog.visible)
      .sort((a, b) => (a.prog.status === 'cleared' ? 1 : 0) - (b.prog.status === 'cleared' ? 1 : 0) || a.def.order - b.def.order);
  }

  toggleCard(cardId: string): void {
    this.ensureInitialized();
    const card = DORM_OUTSKIRTS_CARDS.find((c) => c.id === cardId);
    if (!card || cardId.startsWith('outskirts_') === false) return;
    this.store.mutate((s) => {
      const p = s.locationCards[cardId];
      if (!p || !p.visible || p.status === 'cleared') return;
      p.expanded = !p.expanded;
      p.status = p.expanded ? 'active' : 'unvisited';
    });
    this.bus.emit('CARD_TOGGLED', { cardId });
  }

  choiceAllowed(def: CardChoiceDef): { ok: boolean; reasonKey?: string } {
    const s = this.store.getState();
    if (def.manaCost && (s.stats.aether ?? 0) < def.manaCost) return { ok: false };
    if (def.condition === 'has_bolt' && !(s.learnedSpells ?? []).includes('glimmer_bolt')) return { ok: false };
    if (def.condition === 'has_scout' && !(s.learnedSpells ?? []).includes('glimmer_scout')) return { ok: false };
    if (def.condition === 'has_stick' && (s.inventory.wooden_stick ?? 0) <= 0) return { ok: false };
    return { ok: true };
  }

  choose(cardId: string, choiceId: string): boolean {
    if (this.store.getState().combat) return false;
    this.ensureInitialized();
    const cardDef = DORM_OUTSKIRTS_CARDS.find((c) => c.id === cardId);
    const choiceDef = cardDef?.choices.find((c) => c.id === choiceId);
    if (!cardDef || !choiceDef) return false;

    const prog = this.store.getState().locationCards[cardId];
    if (!prog || !prog.visible || prog.status === 'cleared') return false;

    const gate = this.choiceAllowed(choiceDef);
    if (!gate.ok) return false;

    // 时间/基础消耗（基础污染 +4 乘时段倍率由 EffectDispatcher 自动缩放）
    const isFightSkip = choiceId === 'dog_avoid';
    const effects: Effect[] = [];
    effects.push({ type: 'advanceTime', minutes: isFightSkip ? 10 : 10 });
    effects.push({ type: 'modifyStat', target: 'corruption', delta: 4 });

    const logs: string[] = [];
    const P = 'explore.node.dorm_outskirts';

    if (choiceId === 'vend_hit') {
      effects.push({ type: 'addItem', itemId: 'milk', count: 1 }, { type: 'unlockAchievement', id: 'ach_physical_repair' });
      logs.push(`${P}.vend_hit_result`);
    } else if (choiceId === 'vend_check') {
      effects.push({ type: 'addItem', itemId: 'campus_junk', count: 1 });
      logs.push(`${P}.log_vend_check`);
    } else if (choiceId === 'bench_read') {
      effects.push({ type: 'setFlag', key: 'found_locker_307_clue', value: true }, { type: 'unlockGlossary', entryId: 'term:locker_307' });
      logs.push(`${P}.log_flyer_note`);
    } else if (choiceId === 'dog_sneak' || choiceId === 'dog_fight') {
      effects.push({
        type: 'startCombat',
        enemyId: 'feral_dog',
        initialDamage: choiceId === 'dog_sneak' ? 14 : 0,
      });
      if (choiceId === 'dog_sneak') {
        this.store.mutate((st) => {
          st.stats.aether = Math.max(0, (st.stats.aether ?? 0) - 8);
        });
      }
      // 战斗胜利后在 COMBAT_ENDED victory 回调中标记卡片清空；逃跑则保留为待处理
      effects.push({ type: 'setFlag', key: `active_card_${cardId}`, value: cardId });
      if (choiceId === 'dog_sneak') this.bus.emit('MAGIC_CAST', {} as never);
    } else if (choiceId === 'dog_avoid') {
      // 跳过战斗仅吃常规污染（已在上面扣 +4，不额外加）
      logs.push(`${P}.log_dog_avoid`);
    } else if (choiceId === 'box_direct') {
      // 额外污染 +5（乘时段倍率） + 新鲜净化草 + 应急绷带
      effects.push({ type: 'modifyStat', target: 'corruption', delta: 5 });
      effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'bandage', count: 1 });
      logs.push(`${P}.log_box_deep`);
    } else if (choiceId === 'box_scout') {
      effects.push({ type: 'modifyStat', target: 'aether', delta: -6 });
      effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'stone_shard', count: 1 });
      logs.push(`${P}.log_box_magic`);
      this.bus.emit('MAGIC_CAST', {} as never);
    } else if (choiceId === 'box_stick') {
      effects.push({ type: 'addItem', itemId: 'herb', count: 1 }, { type: 'addItem', itemId: 'bandage', count: 1 });
      logs.push(`${P}.log_box_stick`);
    }

    // 非战斗分支立即标记清空并解锁进度；战斗分支先标记 pending 卡 id，胜利时清空
    if (choiceId !== 'dog_sneak' && choiceId !== 'dog_fight') {
      this.store.mutate((st) => {
        const p = st.locationCards[cardId];
        p.status = 'cleared';
        p.expanded = false;
        st.player.flags[`card_done_${cardId}`] = true;
      });
      if (cardId === 'outskirts_dog') this.revealNextCard();
      this.updateExplorationProgress();
      this.appendGroup(logs, 'narrative');
      this.effects.dispatch(effects);
      return true;
    }

    // 战斗分支：日志 + 启动战斗（启动战斗放在最后使战斗面板直接接管界面）
    this.appendGroup(logs, 'narrative');
    this.effects.dispatch(effects);
    return true;
  }

  onCombatEnded(result: 'victory' | 'retreat' | 'defeat'): void {
    const s = this.store.getState();
    let cardId = Object.keys(s.player.flags).find((k) => k.startsWith('active_card_') && s.player.flags[k]);
    const toClear: string[] = [];
    if (cardId) {
      const id = String(s.player.flags[cardId]);
      if (result === 'victory') toClear.push(id);
      s.player.flags[cardId] = '';
    }
    for (const id of toClear) {
      this.store.mutate((st) => {
        const p = st.locationCards[id];
        if (p) {
          p.status = 'cleared';
          p.expanded = false;
          st.player.flags[`card_done_${id}`] = true;
        }
      });
      if (id === 'outskirts_dog') this.revealNextCard();
      this.updateExplorationProgress();
    }
  }

  collectOneKey(): boolean {
    if (this.store.getState().locationId !== REGION_OUTSKIRTS) return false;
    if (!this.isComplete()) return false;
    const toggle = !this.store.getState().player.flags.dorm_collect_toggle;
    this.store.mutate((s) => {
      s.player.flags.dorm_collect_toggle = toggle;
    });
    const itemId = toggle ? 'herb' : 'stone_shard';
    this.effects.dispatch([
      { type: 'advanceTime', minutes: 30 },
      { type: 'modifyStat', target: 'corruption', delta: 4 },
      { type: 'addItem', itemId, count: 1 },
      {
        type: 'emitLog',
        style: 'narrative',
        key: toggle ? 'explore.node.dorm_outskirts.log_collect_herb' : 'explore.node.dorm_outskirts.log_collect_stone',
      },
    ]);
    return true;
  }

  isComplete(): boolean {
    this.ensureInitialized();
    const s: GameState = this.store.getState();
    return DORM_OUTSKIRTS_CARDS.every((c) => s.locationCards[c.id]?.status === 'cleared');
  }

  private revealNextCard(): void {
    this.store.mutate((st) => {
      const p = st.locationCards.outskirts_medkit;
      if (p && !p.visible) {
        p.visible = true;
        p.expanded = true;
        p.status = 'active';
      }
    });
    this.bus.emit('CARD_REVEALED', { cardId: 'outskirts_medkit' });
  }

  private updateExplorationProgress(): void {
    this.ensureInitialized();
    let done = 0;
    const s = this.store.getState();
    for (const c of DORM_OUTSKIRTS_CARDS) {
      if (s.locationCards[c.id]?.status === 'cleared') done += 1;
    }
    this.effects.dispatch([{ type: 'updateRegionIntel', regionId: REGION_OUTSKIRTS, intelLevel: 'visited', exploration: done * 25 }]);
  }

  private appendGroup(keys: string[], style: LogStyle): void {
    if (keys.length === 0) return;
    this.effects.dispatch([{ type: 'emitLog', style, keys }]);
  }
}
