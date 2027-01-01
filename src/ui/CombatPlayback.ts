import type { GameEngine } from '../core/GameEngine';
import type { Command, GameState } from '../core/types';
import type {
  CombatPresentationAction,
  CombatPresentationSequence,
  CombatPresentationSnapshot,
  CombatPresentationStep,
} from '../core/combat';
import { ARCHETYPE_SPELLS } from '../core/systems/config';
import { analysisLevel } from '../core/systems/npcEco';
import { escapeHtml } from './Modals';

type CombatCommand = Extract<Command, { type: 'COMBAT_ACTION' | 'COMBAT_SUPPORT' | 'COMBAT_COVER' }>;
type PlaybackListener = (step: CombatPresentationStep | null) => void;

export const COMBAT_STEP_MS = { player: 1100, enemy: 1100, roundEnd: 650 } as const;

/** 只推进呈现快照，游戏结果、随机数和存档始终由引擎同步确定。 */
export class CombatPlayback {
  private held = false;
  private playing = false;
  private currentId: number | null = null;
  private currentSequence: CombatPresentationSequence | null = null;
  private previousSequence: CombatPresentationSequence | null = null;
  private snapshot: CombatPresentationSnapshot | null = null;
  private shown: CombatPresentationStep[] = [];
  private currentPhase: CombatPresentationStep['phase'] | null = null;
  private analysis: GameState['enemyAnalysis'] | null = null;
  private previousAnalysis: GameState['enemyAnalysis'] | null = null;
  private runId = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<PlaybackListener>();
  private readonly unsubs: Array<() => void> = [];

  constructor(private readonly engine: GameEngine, private readonly enabled: () => boolean = () => true) {
    this.unsubs.push(
      engine.bus.on('COMBAT_PRESENTATION_STARTED', ({ id, before }) => {
        if (!this.enabled()) return;
        this.clearTimer();
        this.held = false;
        this.playing = true;
        this.currentId = id;
        this.previousSequence = this.currentSequence;
        this.previousAnalysis = this.analysis;
        this.currentSequence = null;
        this.currentPhase = null;
        this.snapshot = before;
        this.shown = [];
        const state = engine.store.getState();
        this.runId = state.runId;
        this.analysis = Object.fromEntries(Object.entries(state.enemyAnalysis).map(([key, value]) => [key, { ...value }]));
        engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: true });
        this.notify(null);
      }, { priority: 100 }),
      engine.bus.on('COMBAT_PRESENTATION_READY', (sequence) => {
        if (!this.playing || sequence.id !== this.currentId) return;
        this.currentSequence = sequence;
        this.previousSequence = null;
        this.previousAnalysis = null;
        this.playStep(0);
      }),
      engine.bus.on('COMBAT_PRESENTATION_CANCELLED', ({ id }) => {
        if (id !== this.currentId) return;
        this.clearTimer();
        this.playing = false;
        this.held = false;
        this.currentId = null;
        this.currentPhase = null;
        this.snapshot = null;
        this.analysis = this.previousAnalysis;
        this.currentSequence = this.previousSequence;
        this.shown = this.previousSequence?.steps ?? [];
        this.previousSequence = null;
        this.previousAnalysis = null;
        this.engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: false });
        this.notify(null);
      }),
      engine.bus.on('COMBAT_STARTED', () => this.cancel()),
      engine.bus.on('GAME_STARTED', () => this.cancel(), { priority: 100 }),
      engine.bus.on('LOAD_COMPLETED', () => this.cancel(), { priority: 100 }),
      engine.bus.on('NODE_ENTERED', () => {
        // 战斗结束命令内的撤离落点属于终局演出，等待 READY 后继续播放本轮快照。
        if (this.playing && !this.currentSequence && !engine.store.getState().combat) return;
        this.cancel();
      }, { priority: 100 }),
    );
  }

  get busy(): boolean { return this.held || this.playing; }
  get phase(): CombatPresentationStep['phase'] | null { return this.currentPhase; }
  get sequence(): CombatPresentationSequence | null { return this.currentSequence; }
  get steps(): readonly CombatPresentationStep[] { return this.shown; }

  getState(): GameState {
    const state = this.engine.store.getState();
    if (!this.playing || !this.snapshot || state.runId !== this.runId) return state;
    return {
      ...state,
      combat: this.snapshot.combat,
      stats: this.snapshot.stats,
      equipment: this.snapshot.equipment,
      inventory: this.snapshot.inventory,
      climate: this.snapshot.climate,
      time: this.snapshot.time,
      buffs: this.snapshot.buffs,
      dormLampFuelHours: this.snapshot.dormLampFuelHours,
      locationId: this.snapshot.locationId,
      player: { ...state.player, flags: this.snapshot.player.flags },
      phase: this.snapshot.phase,
      unlockedHud: this.snapshot.unlockedHud,
      spellMastery: this.snapshot.spellMastery,
      enemyAnalysis: this.analysis ?? state.enemyAnalysis,
    };
  }

  /** 摘要沿用本回合开始时的解析等级，战斗结束后的新击败记录不改变已展示信息。 */
  getSummaryAnalysis(): GameState['enemyAnalysis'] {
    return this.analysis ?? this.engine.store.getState().enemyAnalysis;
  }

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** 按下反馈也属于同一次操作，不能在这段间隙从背包或快捷键再提交。 */
  reserve(): boolean {
    if (this.busy) return false;
    this.held = true;
    return true;
  }

  release(): void {
    this.held = false;
  }

  submit(command: CombatCommand): boolean {
    if (this.playing) {
      this.held = false;
      return false;
    }
    this.held = false;
    try {
      return this.engine.dispatch(command) === true;
    } catch (error) {
      this.cancel();
      throw error;
    }
  }

  cancel(): void {
    const wasPlaying = this.playing;
    this.clearTimer();
    this.held = false;
    this.playing = false;
    this.currentId = null;
    this.currentSequence = null;
    this.previousSequence = null;
    this.currentPhase = null;
    this.snapshot = null;
    this.analysis = null;
    this.previousAnalysis = null;
    this.shown = [];
    if (wasPlaying) this.engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: false, cancelled: true });
    this.notify(null);
  }

  dispose(): void {
    this.cancel();
    for (const unsub of this.unsubs.splice(0)) unsub();
    this.listeners.clear();
  }

  private playStep(index: number): void {
    const sequence = this.currentSequence;
    if (!sequence || !this.playing) return;
    if (!this.enabled() || this.engine.store.getState().runId !== this.runId) {
      this.cancel();
      return;
    }
    const step = sequence.steps[index];
    if (!step) {
      this.playing = false;
      this.currentPhase = null;
      this.snapshot = null;
      this.currentId = null;
      this.engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: false });
      this.notify(null);
      return;
    }
    this.currentPhase = step.phase;
    // 下一回合的预告只在整轮播放完毕后显示，避免把新意图误读为正在执行的动作。
    this.snapshot = step.phase === 'roundEnd'
      ? { ...step.after, combat: { ...step.after.combat, intent: step.before.combat.intent } }
      : step.after;
    this.shown = [...this.shown, step];
    this.notify(step);
    if (!this.playing || this.currentId !== sequence.id) return;
    this.engine.bus.emit('COMBAT_PLAYBACK_CUE', {
      sounds: [...new Set(step.feedback.flatMap((feedback) => feedback.sound ? [feedback.sound] : []))],
    });
    if (!this.playing || this.currentId !== sequence.id) return;
    const id = sequence.id;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.currentId === id) this.playStep(index + 1);
    }, COMBAT_STEP_MS[step.phase]);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private notify(step: CombatPresentationStep | null): void {
    for (const listener of [...this.listeners]) listener(step);
  }
}

function actionName(engine: GameEngine, action: CombatPresentationAction): string {
  const t = (key: string) => engine.reg.t(`explore.combat.${key}`);
  if (action.kind === 'spell') {
    const id = action.spellId === 'glimmer_bolt' ? 'micro_bolt' : (action.spellId ?? 'micro_bolt');
    return ARCHETYPE_SPELLS.find((spell) => spell.id === id)?.name ?? t('spell');
  }
  if (action.kind === 'item') {
    const item = action.itemId ? engine.reg.items.tryGet(action.itemId) : undefined;
    return item ? engine.reg.t(item.nameKey) : t('aux_item');
  }
  if (action.kind === 'support') return t(action.supportKind === 'distract' ? 'noah_distract' : 'noah_mana');
  if (action.kind === 'cover') return t('noah_cover');
  return t(action.kind);
}

export function combatPlaybackStatus(engine: GameEngine, playback: CombatPlayback): string {
  const t = (key: string, params?: Record<string, string | number>) => engine.reg.t(`explore.combat.playback.${key}`, params);
  if (!playback.busy) {
    const sequence = playback.sequence;
    if (!sequence) return '';
    return sequence.steps.some((step) => step.phase === 'roundEnd')
      ? t('complete', { round: sequence.before.combat.round }) : t('action_complete');
  }
  const sequence = playback.sequence;
  if (!sequence || !playback.phase) return t('resolving');
  if (playback.phase === 'player') return t('player', { action: actionName(engine, sequence.action) });
  if (playback.phase === 'enemy') return t('enemy', { name: engine.reg.t(sequence.before.combat.nameKey) });
  return t('round_end');
}

function number(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

export function combatSummaryHtml(engine: GameEngine, playback: CombatPlayback): string {
  if (!playback.sequence || !playback.steps.length) return '';
  const reg = engine.reg;
  const t = (key: string, params?: Record<string, string | number>) => reg.t(`explore.combat.playback.${key}`, params);
  const level = analysisLevel(playback.getSummaryAnalysis()[playback.sequence.before.combat.enemyId]);
  const entries: Array<{ text: string; tone: string }> = [];
  const add = (key: string, tone: string, params?: Record<string, string | number>) => entries.push({ text: t(key, params), tone });
  for (const step of playback.steps) {
    const { before, after } = step;
    const damage = before.combat.hp - after.combat.hp;
    if (damage > 0) add('damage', 'gain', { value: number(damage) });
    for (const stat of ['hp', 'aether', 'corruption'] as const) {
      const delta = (after.stats[stat] ?? 0) - (before.stats[stat] ?? 0);
      if (!delta) continue;
      const key = `${stat}_${delta > 0 ? 'gain' : 'loss'}`;
      const tone = stat === 'aether' ? 'mana' : (delta > 0) === (stat !== 'corruption') ? 'gain' : 'loss';
      add(key, tone, { value: number(Math.abs(delta)) });
    }
    const a = before.combat;
    const b = after.combat;
    if (level >= 1 && a.poise !== b.poise) add('poise', 'neutral', { before: a.poise, after: b.poise });
    if (a.distance !== b.distance) add(b.distance === 'far' ? 'distance_far' : 'distance_close', 'neutral');
    if (a.staggered !== b.staggered) add(b.staggered ? 'stagger' : 'recover', b.staggered ? 'gain' : 'neutral');
    if (a.fogCounter !== b.fogCounter) add('fog', 'neutral', { before: a.fogCounter, after: b.fogCounter, max: b.fogCounterMax });
    const durability = (after.equipment.outerwear?.durability ?? 0) - (before.equipment.outerwear?.durability ?? 0);
    if (durability < 0) add('coat', 'loss', { value: number(-durability) });
    if (a.noahSupportCooldown !== b.noahSupportCooldown && b.noahSupportCooldown >= 0) {
      add(b.noahSupportCooldown === 0 ? 'support_ready' : 'support_cooldown', 'neutral', { rounds: b.noahSupportCooldown });
    }
  }
  if (!entries.length) return '';
  return `<div class="combat-round-summary"><span class="combat-summary-label">${escapeHtml(t('summary'))}</span><div class="combat-summary-values">${entries.map(({ text, tone }) => `<span class="combat-summary-value is-${tone}">${escapeHtml(text)}</span>`).join('')}</div></div>`;
}
