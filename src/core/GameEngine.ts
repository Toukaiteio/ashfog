import type { Command, EventNode, GameState, LogEntry, LogStyle } from './types';
import { CommandBus } from './CommandBus';
import { EventBus } from './EventBus';
import { StateStore } from './StateStore';
import { ContentRegistry } from './Registry';
import { EffectDispatcher, MAX_LOG_ENTRIES } from './EffectDispatcher';
import { TriggerSystem } from './TriggerSystem';
import { RNG } from './RNG';
import { SaveManager } from './SaveManager';
import { evaluateCondition, explainCondition } from './ConditionEvaluator';
import { CURRENT_SCHEMA_VERSION } from './version';

function createEmptyState(seed: number): GameState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    runId: `run_${seed.toString(16)}`,
    rngState: seed >>> 0,
    phase: 'prologue',
    locationId: '',
    time: 0,
    stats: {},
    inventory: {},
    tags: [],
    flags: {},
    triggeredOnce: [],
    visitedNodes: [],
    log: [],
    logSeq: 0,
  };
}

/**
 * 游戏主引擎（纯 TS，零 UI 依赖）。
 * UI 仅通过 engine.commands.dispatch(Command) 驱动状态机。
 */
export class GameEngine {
  readonly bus = new EventBus();
  readonly store: StateStore;
  readonly commands = new CommandBus();
  readonly effects: EffectDispatcher;
  readonly triggers: TriggerSystem;
  readonly rng: RNG;

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private autoSaveEnabled = true;

  constructor(
    readonly reg: ContentRegistry,
    readonly saves: SaveManager,
  ) {
    this.store = new StateStore(createEmptyState(1));
    this.rng = new RNG(1);
    this.effects = new EffectDispatcher({
      store: this.store,
      bus: this.bus,
      reg: this.reg,
      rng: this.rng,
      appendLog: (key, style, params) => this.appendLog(key, style, params),
    });
    this.triggers = new TriggerSystem(this.bus, this.store, this.reg, this.effects);
    this.registerCommands();
  }

  setAutoSave(enabled: boolean): void {
    this.autoSaveEnabled = enabled;
  }

  start(): void {
    this.triggers.start();

    // 进入节点 -> 渲染该节点的叙事文本（由 NODE_ENTERED 事件驱动，解耦于 gotoNode 效果本身）
    this.bus.on('NODE_ENTERED', ({ nodeId }) => {
      const node = this.reg.nodes.get(nodeId);
      this.store.mutate((s) => {
        if (!s.visitedNodes.includes(nodeId)) s.visitedNodes.push(nodeId);
      });
      for (const key of node.textKeys) {
        this.appendLog(key, node.phase === 'prologue' ? 'narrative' : 'system');
      }
      for (const ct of node.conditionalText ?? []) {
        if (evaluateCondition(ct.condition, { state: this.store.getState() })) {
          this.appendLog(ct.key, 'warn');
        }
      }
    });

    this.bus.on('CORRUPTION_CHANGED', ({ delta }) => {
      if (Math.abs(delta) >= 8) {
        this.bus.emit('FEEDBACK_FLASH', { tone: delta > 0 ? 'danger' : 'safe' });
      }
    });

    this.bus.on('TAG_ADDED', ({ tagId }) => {
      const def = this.reg.tags.tryGet(tagId);
      if (!def) return;
      const style: LogStyle =
        def.tone === 'danger' ? 'danger' : def.tone === 'arcane' ? 'relic' : def.tone === 'safe' ? 'safe' : 'warn';
      this.appendLog('log.tag_acquired', style, { name: this.reg.t(def.nameKey) });
      this.bus.emit('FEEDBACK_POP', {});
    });

    this.store.subscribe((state) => {
      this.rng.setState(state.rngState);
    });
  }

  stop(): void {
    this.triggers.stop();
    this.bus.clear();
    if (this.saveTimer) clearTimeout(this.saveTimer);
  }

  currentNode(): EventNode {
    return this.reg.nodes.get(this.store.getState().locationId);
  }

  choiceViews(node: EventNode = this.currentNode()): Array<{
    choice: EventNode['choices'][number];
    enabled: boolean;
    lockReason: string | null;
  }> {
    const state = this.store.getState();
    const result: Array<{ choice: EventNode['choices'][number]; enabled: boolean; lockReason: string | null }> = [];
    for (const choice of node.choices) {
      const enabled = choice.condition ? evaluateCondition(choice.condition, { state }) : true;
      if (!enabled && !choice.showWhenLocked) continue;
      const lockReason = enabled || !choice.condition ? null : explainCondition(choice.condition, state, this.reg);
      result.push({ choice, enabled, lockReason });
    }
    return result;
  }

  dispatch(command: Command): unknown {
    return this.commands.dispatch(command);
  }

  appendLog(key: string, style: LogStyle = 'narrative', params?: Record<string, string | number>): LogEntry {
    let entry!: LogEntry;
    this.store.mutate((s) => {
      s.logSeq += 1;
      entry = {
        id: `${s.runId}_${s.logSeq}`,
        seq: s.logSeq,
        style,
        key,
        params,
        text: this.reg.t(key, params),
        at: s.time,
      };
      s.log.push(entry);
      if (s.log.length > MAX_LOG_ENTRIES) {
        s.log.splice(0, s.log.length - MAX_LOG_ENTRIES);
      }
    });
    this.bus.emit('TEXT_RENDER_REQUEST', { entry });
    this.bus.emit('LOG_APPENDED', { entry });
    return entry;
  }

  private registerCommands(): void {
    this.commands.register('NEW_GAME', (cmd) => this.newGame(cmd.seed));
    this.commands.register('CHOOSE', (cmd) => this.choose(cmd.choiceId));
    this.commands.register('SAVE_SLOT', (cmd) => {
      this.saves.save(cmd.slotId, this.store.getState(), cmd.label);
      this.bus.emit('SAVE_COMPLETED', { slotId: cmd.slotId });
    });
    this.commands.register('LOAD_SLOT', (cmd) => {
      const state = this.saves.load(cmd.slotId);
      this.loadState(state, cmd.slotId);
    });
    this.commands.register('DELETE_SAVE', (cmd) => {
      this.saves.delete(cmd.slotId);
    });
    this.commands.register('IMPORT_SAVE', (cmd) => {
      const state = this.saves.importToSlot(cmd.raw, cmd.slotId, cmd.format ?? 'auto');
      this.loadState(state, cmd.slotId);
    });
    this.commands.register('TRAVEL', (cmd) => {
      if (!this.reg.nodes.has(cmd.nodeId)) return false;
      this.effects.dispatch([{ type: 'gotoNode', nodeId: cmd.nodeId }]);
      this.scheduleAutoSave();
      return true;
    });
    this.commands.register('USE_ITEM', (cmd) => {
      const item = this.reg.items.tryGet(cmd.itemId);
      if (!item || !item.useEffects || item.useEffects.length === 0) return false;
      if ((this.store.getState().inventory[cmd.itemId] ?? 0) <= 0) return false;
      this.effects.dispatch(item.useEffects);
      this.scheduleAutoSave();
      return true;
    });
    this.commands.register('CONTINUE_GAME', () => {
      const slotId = this.saves.latestSlot();
      if (!slotId) return false;
      this.loadState(this.saves.load(slotId), slotId);
      return true;
    });
  }

  private newGame(seed?: number): void {
    const actualSeed = (seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const state = createEmptyState(actualSeed);
    for (const stat of this.reg.orderedStats()) {
      state.stats[stat.id] = stat.initial;
    }
    state.inventory = { ...this.reg.initialInventory };
    state.rngState = actualSeed;
    this.rng.setState(actualSeed);
    this.store.replace(state);
    this.bus.emit('GAME_STARTED', { isNew: true });
    this.effects.dispatch([{ type: 'gotoNode', nodeId: this.reg.startNodeId }]);
    this.scheduleAutoSave();
  }

  private choose(choiceId: string): boolean {
    const node = this.currentNode();
    const found = node.choices.find((c) => c.id === choiceId);
    if (!found) return false;
    const state = this.store.getState();
    const enabled = found.condition ? evaluateCondition(found.condition, { state }) : true;
    if (!enabled) {
      this.bus.emit('FEEDBACK_FLASH', { tone: 'warn' });
      return false;
    }

    // 带代价/高风险选项：通过事件总线发出震动与红闪反馈，由 UI 订阅呈现
    const hasHeavyCost = found.effects.some(
      (e) =>
        (e.type === 'modifyStat' && ((e.target === 'corruption' && (e.delta ?? 0) >= 5) || (e.target === 'hp' && (e.delta ?? 0) < 0))) ||
        e.type === 'addTag',
    );
    if (found.risk === 'danger' || hasHeavyCost) {
      this.bus.emit('FEEDBACK_SHAKE', {});
      this.bus.emit('FEEDBACK_FLASH', { tone: 'danger' });
    }

    this.bus.emit('CHOICE_SELECTED', { nodeId: node.id, choiceId: found.id, risk: found.risk });
    this.appendLog('log.choice_taken', 'system', { text: this.reg.t(found.labelKey) });
    this.effects.dispatch(found.effects);
    this.scheduleAutoSave();
    return true;
  }

  private loadState(state: GameState, slotId: string): void {
    this.store.replace(structuredClone(state));
    this.rng.setState(state.rngState);
    this.bus.emit('LOAD_COMPLETED', { slotId });
    this.appendLog('log.loaded', 'system');
  }

  private scheduleAutoSave(): void {
    if (!this.autoSaveEnabled) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.saves.save('auto', this.store.getState());
        this.bus.emit('SAVE_COMPLETED', { slotId: 'auto' });
      } catch {
        // 存储异常不阻塞主流程
      }
    }, 250);
  }
}
