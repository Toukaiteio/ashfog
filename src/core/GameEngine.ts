import type { Command, EventChoice, EventNode, GameState, LogEntry, LogStyle, ScavengePoolEntry } from './types';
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
import { createLockedHudMap, DEFAULT_PLAYER_GENDER, DEFAULT_PLAYER_NAME, PLAYER_NAME_MAX_LENGTH } from './defaults';
import { ensureAllNpcRuntimes, isNpcPermanentlyRemoved } from './npc/state';
import { parseRichText, tokensToPlainText } from './text/richTextParser';
import { createEmptyCodex } from './glossary';

function createEmptyState(seed: number): GameState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    runId: `run_${seed.toString(16)}`,
    rngState: seed >>> 0,
    phase: 'prologue',
    locationId: '',
    time: 0,
    player: { name: DEFAULT_PLAYER_NAME, gender: DEFAULT_PLAYER_GENDER, flags: {} },
    unlockedHud: createLockedHudMap(),
    objectiveKey: null,
    npcs: {},
    codex: createEmptyCodex(),
    achievements: {},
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
    // 全局上下文注入：文本中的 {playerName} 会自动取当前主角名，显式 params 仍优先
    this.reg.i18n.setContextResolver(() => ({ playerName: this.store.getState().player.name }));
    this.rng = new RNG(1);
    this.effects = new EffectDispatcher({
      store: this.store,
      bus: this.bus,
      reg: this.reg,
      rng: this.rng,
      appendLog: (key, style, params, beatStart) => this.appendLog(key, style, params, beatStart),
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
      const variant = node.textVariants?.find((v) =>
        evaluateCondition(v.condition, { state: this.store.getState(), reg: this.reg }),
      );
      for (const key of variant ? variant.textKeys : node.textKeys) {
        this.appendLog(key, node.phase === 'prologue' ? 'narrative' : 'system');
      }
      for (const ct of node.conditionalText ?? []) {
        if (evaluateCondition(ct.condition, { state: this.store.getState(), reg: this.reg })) {
          this.appendLog(ct.key, 'warn');
        }
      }
      if (node.onEnterEffects?.length) {
        this.effects.dispatch(node.onEnterEffects);
      }
    });

    this.bus.on('HUD_MODULES_UNLOCKED', () => {
      this.scheduleAutoSave();
    });

    // 地图节点移动事件：点击可通行周边区域或外部派发 MAP_NODE_TRAVEL 均经由此处统一加载目标剧情节点
    this.bus.on('MAP_NODE_TRAVEL', ({ targetNodeId }) => {
      if (!this.reg.nodes.has(targetNodeId)) return;
      if (this.store.getState().locationId === targetNodeId) return;
      this.effects.dispatch([{ type: 'gotoNode', nodeId: targetNodeId }]);
      this.scheduleAutoSave();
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
      this.appendLog('ui.log.tag_acquired', style, { name: this.reg.t(def.nameKey) });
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
      // 永久离场 NPC 相关的同伴邀请/好感互动等选项直接跳过
      if (this.choiceBlockedByRemovedNpc(choice)) continue;
      const enabled = choice.condition ? evaluateCondition(choice.condition, { state, reg: this.reg }) : true;
      if (!enabled && !choice.showWhenLocked) continue;
      const lockReason = enabled || !choice.condition ? null : explainCondition(choice.condition, state, this.reg);
      result.push({ choice, enabled, lockReason });
    }
    return result;
  }

  dispatch(command: Command): unknown {
    return this.commands.dispatch(command);
  }

  appendLog(key: string, style: LogStyle = 'narrative', params?: Record<string, string | number>, beatStart = false): LogEntry {
    let entry!: LogEntry;
    const rawText = this.reg.t(key, params);
    // 先完成 i18n 插值（{playerName} 等），再做 RichText 解析；存档 text 字段保持纯文本
    const richText = rawText.includes('[[') ? rawText : undefined;
    const plainText = richText ? tokensToPlainText(parseRichText(richText)) : rawText;
    this.store.mutate((s) => {
      s.logSeq += 1;
      entry = {
        id: `${s.runId}_${s.logSeq}`,
        seq: s.logSeq,
        style,
        key,
        params,
        text: plainText,
        ...(richText ? { richText } : {}),
        ...(beatStart ? { beatStart: true } : {}),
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
    this.commands.register('TRAVEL', (cmd) => this.travelTo(cmd.nodeId));
    this.commands.register('USE_ITEM', (cmd) => {
      const item = this.reg.items.tryGet(cmd.itemId);
      if (!item || !item.useEffects || item.useEffects.length === 0) return false;
      const count = cmd.count ?? 1;
      if ((this.store.getState().inventory[cmd.itemId] ?? 0) <= 0) return false;
      this.effects.dispatch([{ type: 'useItem', itemId: cmd.itemId, count }]);
      this.scheduleAutoSave();
      return true;
    });
    this.commands.register('SUBMIT_NAME', (cmd) => this.submitName(cmd.name));
    this.commands.register('MARK_CODEX_READ', (cmd) => {
      const entry = this.store.getState().codex?.entries[cmd.entryId];
      if (!entry || !entry.unread) return false;
      this.store.mutate((s) => {
        if (s.codex?.entries[cmd.entryId]) s.codex.entries[cmd.entryId].unread = false;
      });
      this.bus.emit('CODEX_READ', { entryId: cmd.entryId });
      return true;
    });
    this.commands.register('MARK_ALL_CODEX_READ', () => {
      const hasUnread = Object.values(this.store.getState().codex?.entries ?? {}).some((e) => e.unread);
      if (!hasUnread) return false;
      this.store.mutate((s) => {
        if (!s.codex) return;
        for (const entry of Object.values(s.codex.entries)) entry.unread = false;
      });
      this.bus.emit('CODEX_READ', { entryId: '*' });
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
    ensureAllNpcRuntimes(state.npcs, this.reg.npcs.all());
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
    if (!found || this.choiceBlockedByRemovedNpc(found)) return false;
    const state = this.store.getState();
    const enabled = found.condition ? evaluateCondition(found.condition, { state, reg: this.reg }) : true;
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
    const hasExplicitFeedback = found.effects.some((e) => e.type === 'feedback');
    if (!hasExplicitFeedback && (found.risk === 'danger' || hasHeavyCost)) {
      this.bus.emit('FEEDBACK_SHAKE', {});
      this.bus.emit('FEEDBACK_FLASH', { tone: 'danger' });
    }

    this.bus.emit('CHOICE_SELECTED', { nodeId: node.id, choiceId: found.id, risk: found.risk });
    if (found.echoLog !== false) {
      this.appendLog('ui.log.choice_taken', 'system', { text: this.reg.t(found.labelKey) });
    }
    this.effects.dispatch(found.effects);
    this.scheduleAutoSave();
    return true;
  }

  /** 当前节点可通行的周边出口（校验 unlockedHud.map 或主世界阶段、条件满足且目标节点存在） */
  travelableExits(node: EventNode = this.currentNode()) {
    const state = this.store.getState();
    const mapAllowed = state.unlockedHud.map || state.phase === 'world';
    if (!mapAllowed || !node.world) return [];
    return node.world.exits.filter((ex) => {
      if (!ex.targetNodeId || ex.targetNodeId === node.id) return false;
      if (!this.reg.nodes.has(ex.targetNodeId)) return false;
      if (ex.condition && !evaluateCondition(ex.condition, { state, reg: this.reg })) return false;
      return true;
    });
  }

  private travelTo(nodeId: string): boolean {
    const node = this.currentNode();
    const exit = this.travelableExits(node).find((ex) => ex.targetNodeId === nodeId);
    if (!exit || !exit.targetNodeId) return false;
    const eventId = exit.onEnterEventId ?? exit.targetNodeId;
    this.bus.emit('MAP_NODE_TRAVEL', { eventId, targetNodeId: exit.targetNodeId });
    return true;
  }

  /** 判断选项是否为已永久离场 NPC 的同伴邀请/专属互动（纯 removeNpcPermanently 除外） */
  private choiceBlockedByRemovedNpc(choice: EventChoice): boolean {
    const s = this.store.getState();
    return choice.effects.some(
      (e) =>
        (e.type === 'setNpcCompanion' ||
          e.type === 'modifyNpcAffection' ||
          e.type === 'setNpcMet' ||
          e.type === 'setNpcStatus') &&
        isNpcPermanentlyRemoved(s, e.npcId),
    );
  }

  /** 读取指定搜刮池中当前可出现的条目（永久离场 NPC 关联物品与条件不满足项一律剔除） */
  getScavengePoolEntries(poolId: string): ScavengePoolEntry[] {
    const pool = this.reg.scavengePools.tryGet(poolId);
    if (!pool) return [];
    const s = this.store.getState();
    return pool.entries.filter((entry) => {
      const npcId = entry.npcId ?? (entry.itemId.startsWith('noah_') ? 'noah' : undefined);
      if (npcId && isNpcPermanentlyRemoved(s, npcId)) return false;
      if (entry.condition && !evaluateCondition(entry.condition, { state: s, reg: this.reg })) return false;
      return true;
    });
  }

  /** 从搜刮池按权重抽取一次物品（纯数据驱动；池为空或全部剔除时返回 null） */
  rollScavengeDrop(poolId: string): string | null {
    const entries = this.getScavengePoolEntries(poolId);
    if (entries.length === 0) return null;
    const total = entries.reduce((sum, e) => sum + (e.weight ?? 1), 0);
    let roll = this.rng.next() * total;
    for (const entry of entries) {
      roll -= entry.weight ?? 1;
      if (roll <= 0) return entry.itemId;
    }
    return entries[entries.length - 1].itemId;
  }

  private submitName(rawName: string): boolean {
    const node = this.currentNode();
    const naming = node.naming;
    if (!naming) return false;

    const min = naming.minLength ?? 1;
    const max = Math.min(naming.maxLength ?? PLAYER_NAME_MAX_LENGTH, PLAYER_NAME_MAX_LENGTH);
    const trimmed = rawName.trim();
    const name = trimmed.length >= min && trimmed.length > 0 ? trimmed.slice(0, max) : DEFAULT_PLAYER_NAME;

    this.effects.dispatch([
      { type: 'setPlayerName', name },
      { type: 'gotoNode', nodeId: naming.nextNodeId },
    ]);
    this.scheduleAutoSave();
    return true;
  }

  private loadState(state: GameState, slotId: string): void {
    const next = structuredClone(state);
    next.npcs ??= {};
    next.codex ??= createEmptyCodex();
    next.codex.entries ??= {};
    next.achievements ??= {};
    const defaultHud = createLockedHudMap();
    next.unlockedHud = { ...defaultHud, ...(next.unlockedHud ?? {}) };
    next.objectiveKey ??= null;
    for (const stat of this.reg.orderedStats()) {
      if (typeof next.stats[stat.id] !== 'number') next.stats[stat.id] = stat.initial;
    }
    ensureAllNpcRuntimes(next.npcs, this.reg.npcs.all());
    this.store.replace(next);
    this.rng.setState(next.rngState);
    this.bus.emit('LOAD_COMPLETED', { slotId });
    this.appendLog('ui.log.loaded', 'system');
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
