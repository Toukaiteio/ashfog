import type { GameState } from './types';
import type { ContentRegistry } from './Registry';
import type { StateStore } from './StateStore';
import type { EventBus } from './EventBus';
import type { EffectDispatcher } from './EffectDispatcher';
import { LAMP_SHELTER_BUFF_ID, isInLampShelterLocation } from './buffs';
import { applyDailyAttitudeDecay, getAttitudeConfig } from './relationship/AttitudeSystem';
import { getManaRegenPerMinute, isNoahBagEquipped } from './equipment';
import { advanceClimate } from './climate';
import { protectedSite } from './systems/campus';
import { manaRegenBonus } from './systems/progression';
import {
  EXTRA_CONSUMPTION_BUFF_ID,
  MAGIC_SUPPORT_BUFF_ID,
  MAID_NOAH_BUFF_ID,
  getComaPartyCount,
  hasMagicSupportBuff,
  hasMaidNoahBuff,
} from './party';

export const NOAH_CORRUPTION_MAX = 100;
export const NOAH_CORRUPTION_ON_COMA = 60;
export const NOAH_WAKE_THRESHOLD = 20;
export const CARE_NOAH_CORRUPTION_DELTA = -6;
export const VERA_POTION_CORRUPTION_DELTA = -30;
export const LAMP_CORRUPTION_RECOVER_PER_HOUR = 2;

/**
 * 世界状态模拟（纯 TS，零 DOM）：
 * - 魔石灯庇护 Buff 同步与续航消耗
 * - 诺亚污染恢复与双轨苏醒判定
 */
export class WorldSimulation {
  /** 正在触发苏醒的防重入标记 */
  private waking = false;

  constructor(
    private readonly store: StateStore,
    private readonly bus: EventBus,
    private readonly reg: ContentRegistry,
    private readonly effects: EffectDispatcher,
  ) {}

  hasLampShelter(state: GameState = this.store.getState()): boolean {
    if (state.locationId === 'exile_drain_room') {
      return Boolean(state.player.flags.exile_anchor_lit || (state.inventory.anchor_lamp ?? 0) > 0 || (state.questItems?.anchor_lamp ?? 0) > 0);
    }
    return protectedSite(state) || (isInLampShelterLocation(state.locationId) && state.dormLampFuelHours > 0);
  }

  /** 每日跨天结算：仅对存活且当前阶段 dailyDecay>0 的 NPC 执行自然衰减，绝不降阶 */
  onDayAdvance(days = 1): void {
    if (!Number.isFinite(days) || days <= 0) return;
    this.store.mutate((s) => {
      for (const runtime of Object.values(s.npcs)) {
        if (!runtime) continue;
        if (this.reg.npcs.tryGet(runtime.id)?.noAttitude === true) continue;
        applyDailyAttitudeDecay(runtime, days, getAttitudeConfig(runtime.id));
      }
    });
  }

  /** 同步魔石灯庇护 Buff（进入/离开宿舍、续航耗尽时更新 state.buffs） */
  syncLampBuffs(): void {
    const active = this.hasLampShelter();
    const has = this.store.getState().buffs.some((b) => b.id === LAMP_SHELTER_BUFF_ID);
    if (active && !has) {
      this.effects.dispatch([{ type: 'addBuff', buffId: LAMP_SHELTER_BUFF_ID }]);
    } else if (!active && has) {
      this.store.mutate((s) => {
        s.buffs = s.buffs.filter((b) => b.id !== LAMP_SHELTER_BUFF_ID);
      });
      this.bus.emit('BUFFS_UPDATED', {});
    }
    this.syncPartyBuffs();
  }

  /** 同步队伍增益/减益 Buff（魔法支援、女仆诺亚、额外消耗层数） */
  syncPartyBuffs(): void {
    const state = this.store.getState();
    const wantMagic = hasMagicSupportBuff(state);
    const wantMaid = hasMaidNoahBuff(state);
    const comaStacks = getComaPartyCount(state);
    const wantExtra = comaStacks > 0;

    const current = state.buffs ?? [];
    const curMagic = current.find((b) => b.id === MAGIC_SUPPORT_BUFF_ID);
    const curMaid = current.find((b) => b.id === MAID_NOAH_BUFF_ID);
    const curExtra = current.find((b) => b.id === EXTRA_CONSUMPTION_BUFF_ID);

    const changed =
      Boolean(curMagic) !== wantMagic ||
      Boolean(curMaid) !== wantMaid ||
      Boolean(curExtra) !== wantExtra ||
      (wantExtra && (curExtra?.stacks ?? 1) !== comaStacks);
    if (!changed) return;

    this.store.mutate((s) => {
      const kept = (s.buffs ?? []).filter(
        (b) =>
          b.id !== MAGIC_SUPPORT_BUFF_ID &&
          b.id !== MAID_NOAH_BUFF_ID &&
          b.id !== EXTRA_CONSUMPTION_BUFF_ID,
      );
      if (wantMagic) kept.push({ id: MAGIC_SUPPORT_BUFF_ID, appliedAt: curMagic?.appliedAt ?? s.time, stacks: 1 });
      if (wantMaid) kept.push({ id: MAID_NOAH_BUFF_ID, appliedAt: curMaid?.appliedAt ?? s.time, stacks: 1 });
      if (wantExtra) kept.push({ id: EXTRA_CONSUMPTION_BUFF_ID, appliedAt: curExtra?.appliedAt ?? s.time, stacks: comaStacks });
      s.buffs = kept;
    });
    this.bus.emit('BUFFS_UPDATED', {});
  }

  /** 诺亚进入昏迷时初始化污染进度（仅首次从非 coma 转入 coma 且尚未初始化时写入 60） */
  onEnterComa(npcId: string): void {
    if (npcId !== 'noah') return;
    this.store.mutate((s) => {
      if (s.npcs.noah?.status === 'coma' && (s.noahCorruption ?? 0) <= 0) {
        s.noahCorruption = NOAH_CORRUPTION_ON_COMA;
      }
    });
    this.checkWakeReadiness();
  }

  /** 修改魔石灯续航（如霍尔补充魔力），并同步 Buff */
  modifyLampFuel(deltaHours: number): void {
    this.store.mutate((s) => {
      s.dormLampFuelHours = Math.max(0, s.dormLampFuelHours + deltaHours);
    });
    this.bus.emit('LAMP_FUEL_CHANGED', { hours: this.store.getState().dormLampFuelHours });
    this.syncLampBuffs();
  }

  /** 修改诺亚污染值（如照看 -6、薇拉配药 -30、魔石灯每小时 -2），并检查苏醒标记 */
  modifyNoahCorruption(delta: number): void {
    let changed = 0;
    this.store.mutate((s) => {
      const before = s.noahCorruption ?? 0;
      s.noahCorruption = Math.max(0, Math.min(NOAH_CORRUPTION_MAX, Math.round((before + delta) * 100) / 100));
      changed = s.noahCorruption - before;
    });
    if (changed !== 0) {
      this.bus.emit('NOAH_CORRUPTION_CHANGED', { value: this.store.getState().noahCorruption, delta: changed });
    }
    this.checkWakeReadiness();
    this.tryAutoWake();
  }

  /** 时间流逝回调：扣减宿舍魔石灯续航，按小时恢复主角与昏迷诺亚污染 */
  afterTimeElapsed(minutes: number, _finishesAction = true): void {
    if (minutes <= 0) return;
    this.syncLampBuffs();
    const s = this.store.getState();
    const climate = advanceClimate(this.reg, s, minutes);
    if (climate !== s.climate) this.store.mutate((st) => { st.climate = climate; });
    const manaBonus = (getManaRegenPerMinute(this.reg, s) + manaRegenBonus(s)) * minutes;
    if (this.hasLampShelter(s)) {
      const hours = minutes / 60;
      if (!protectedSite(s) && s.locationId !== 'exile_drain_room') {
        this.store.mutate((st) => {
          st.dormLampFuelHours = Math.max(0, Math.round((st.dormLampFuelHours - hours) * 1000) / 1000);
        });
        this.bus.emit('LAMP_FUEL_CHANGED', { hours: this.store.getState().dormLampFuelHours });
      }

      // 主角灰雾污染自然下降（守夜档位调节：亮灯全速 / 微光折中 / 熄灯减半；休息本身不再附加污染惩罚）
      const vigil = s.vigilLight ?? 'lit';
      const vigilMul = vigil === 'lit' ? 1 : vigil === 'dim' ? 0.8 : 0.5;
      if ((s.stats.corruption ?? 0) > 0) {
        this.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: -Math.round(LAMP_CORRUPTION_RECOVER_PER_HOUR * hours * vigilMul) }]);
      }
      // 营养 <40 回魔变慢；>=75 恢复加快
      const nutrition = s.stats.nutrition ?? 100;
      const nutMul = nutrition < 40 ? 0.7 : nutrition >= 75 ? 1.15 : 1;
      const hpRec = Math.round(2 * hours * nutMul * vigilMul);
      const mpRec = Math.round(3 * hours * nutMul * vigilMul) + manaBonus;
      if (hpRec > 0 || mpRec > 0) {
        this.effects.dispatch([
          { type: 'modifyStat', target: 'hp', delta: hpRec },
          { type: 'modifyStat', target: 'aether', delta: mpRec },
        ]);
      }
      // 状态平稳（营养>=75）夜间抗污染
      if (nutrition >= 75) {
        this.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: -Math.max(1, Math.round(hours)) }]);
      }
      // 宿舍内昏迷诺亚按每小时 -2 恢复（营养不足时放缓 30%）
      if (s.npcs.noah?.status === 'coma' && (s.dormLampFuelHours > 0 || s.player.flags.campus_restored)) {
        const nutTier = nutrition < 40 ? 0.7 : 1;
        this.modifyNoahCorruption(-LAMP_CORRUPTION_RECOVER_PER_HOUR * hours * nutTier);
      }
      this.syncLampBuffs();
    } else if (manaBonus > 0) {
      this.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: manaBonus }]);
    }

    // 非庇护区时间流逝后同样检查药品/前置阈值标记（例如在外面吃药后标记已就绪，回宿舍触发）
    this.checkWakeReadiness();
    this.tryAutoWake();
  }

  /** 使用物品后回调：检查诺亚是否达标可苏醒（若当前在宿舍则立即触发） */
  afterItemUsed(): void {
    this.checkWakeReadiness();
    this.tryAutoWake();
  }

  /** 进入节点后回调：进入宿舍时同步 Buff 并检查苏醒 */
  onNodeEntered(): void {
    this.syncLampBuffs();
    this.checkWakeReadiness();
    this.tryAutoWake();
  }

  checkWakeReadiness(): void {
    const s = this.store.getState();
    const noahCorruption = s.noahCorruption ?? 0;
    const coma = s.npcs.noah?.status === 'coma';
    const readyFlag = Boolean(s.player.flags.noah_ready_to_wake);
    if (coma && noahCorruption < NOAH_WAKE_THRESHOLD && !readyFlag) {
      this.store.mutate((st) => {
        st.player.flags.noah_ready_to_wake = true;
      });
      this.bus.emit('NOAH_READY_TO_WAKE', {});
    } else if ((!coma || noahCorruption >= NOAH_WAKE_THRESHOLD) && readyFlag) {
      this.store.mutate((st) => {
        st.player.flags.noah_ready_to_wake = false;
      });
    }
  }

  /** 玩家在寝室且诺亚污染 < 20 时自动触发苏醒剧情 */
  tryAutoWake(): void {
    if (this.waking) return;
    const s = this.store.getState();
    if (s.locationId !== 'dorm_hub') return;
    if (s.npcs.noah?.status !== 'coma') return;
    if (s.npcs.noah?.permanentlyRemoved || s.player.flags.noah_permanently_removed) return;
    if ((s.noahCorruption ?? 0) >= NOAH_WAKE_THRESHOLD) return;

    const wakeKeys = Array.from({ length: 31 }, (_, idx) => `dorm.dorm_hub.wake_${idx + 1}`);
    if (isNoahBagEquipped(s)) {
      wakeKeys.push(
        'dorm.dorm_hub.wake_bag_1',
        'dorm.dorm_hub.wake_bag_2',
        'dorm.dorm_hub.wake_bag_3',
        'dorm.dorm_hub.wake_bag_4',
      );
    }
    wakeKeys.push('dorm.dorm_hub.wake_after');

    this.waking = true;
    try {
      this.effects.dispatch([
        { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
        { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
        { type: 'setFlag', key: 'noah_awake', value: true },
        { type: 'setFlag', key: 'noah_ready_to_wake', value: false },
        { type: 'completeQuest', questId: 'side_care_noah' },
        { type: 'acceptQuest', questId: 'npc_noah_notes' },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: wakeKeys,
        },
      ]);
      this.bus.emit('NOAH_WOKE_UP', {});
    } finally {
      this.waking = false;
    }
  }
}
