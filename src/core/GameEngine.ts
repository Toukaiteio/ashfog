import { RoadTravel } from './systems/RoadTravel';
import { ensureRoadState, roadThreat } from './systems/roadRules';
import { applyRoadActivity } from './systems/roadActivities';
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
import { ensureAllNpcRuntimes, ensureNpcRuntime, isNpcPermanentlyRemoved } from './npc/state';
import {
  applyAttitudeDelta,
  applyDailyAttitudeDecay,
  getAttitudeConfig,
  getAttitudeCounter,
  hasReadyAttitudeUnlockRule,
  processAttitudeUnlockRules,
  setActiveAttitudeState,
  setAttitudeCounter,
  unlockNpcCapRuntime,
  type AttitudeCapId,
  type AttitudeChangeResult,
  type AttitudeModifyOptions,
  type UnlockCapResult,
} from './relationship/AttitudeSystem';
import { annotateRichText } from './text/richAnnotations';
import { createEmptyCodex } from './glossary';
import { WorldSimulation } from './WorldSimulation';
import { createClimateState } from './climate';
import { createWallet, storyTextEffectId, TRAIN_FARE } from './economy';
import { currentShop, purchasableOffer } from './systems/shops';
import { CombatController } from './combat/CombatController';
import { createInitialRegionIntel } from './exploration';
import { refreshNpcDynamic } from './systems/npcEco';
import { canExchangeLinaOffer, getLinaBarterOffers, LINA_STATIC_TRADES } from './systems/linaBarter';
import { regionMetaByNodeId } from './systems/config';
import { runPostSleepHooks, checkCampusFrost } from './systems/campusLife';
import { emitNextSelfCareAilinLog } from './systems/ailinCare';
import { canStartAilinVisit, startAilinVisit, withAilinPreview } from './systems/ailinPreview';
import { discardPendingLoot, getAccessibleItemCount, takePendingLootItem } from './itemRouting';
import { findWorldMapPath, isFreeWorldMap } from './systems/worldMap';
import { rememberStoryMapTravel, restoreStoryMapPreviews, restoreStoryMapTravel, storyMapPreviewNode } from './systems/storyMapTravel';
import { campusChoice, creditCampusAction, missingMaterials, restoreCampusState } from './systems/campus';
import { roadServiceChoice } from './systems/roadStory';
import { currentFestival, festivalFreeTime, festivalKey } from './systems/festivals';
import { encounterKey, rollRegionalEncounter, withRegionalEncounter } from './systems/regionalEncounters';
import { createPractice, practiceStep } from './systems/practice';
import { awardExperience, spendPoint } from './systems/progression';
import { resolveGiftAction } from './gifts';
import { applyExploreRoundStartBuffs, getPartyCandidateInfo } from './party';
import { FIND_AILIN_EVENT_CHAIN, checkAilinReturnToDorm, evaluateEventChainOnRegion } from './eventChain';
import { DRESS_MORNING_WAKE_OFFSET_MINUTES, getNpcLocation, getNpcWakeMinutes, getTimeOfDayMinutes, isNpcSleeping } from './npc/schedule';
import {
  NOAH_BAG_ITEM_ID,
  NOAH_BAG_SLOTS,
  bagContentsUsed,
  computeTotalLoad,
  createDefaultEquipment,
  getPlayerLuck,
  isNoahBagEquipped,
  mainPackFreeSlots,
} from './equipment';
import type { Effect, EquipSlot, ItemContainerId, ItemStack } from './types';
import { STORAGE_SLOTS, getStorageSlots } from './storageGrid';
import {
  aggregateStacks,
  getEffectiveStorageSlots,
  normalizeContainerLayouts,
  samePositions,
  sameStackList,
  sameStorageSlots,
  storagePositionsFromSlots,
} from './itemStacks';
import { planStackMove, type StackMoveParams, type StackMovePlan } from './stackMove';
import {
  getActivePartyPocketEntries,
  getLegacyPartyPocketEntries,
  getPartyPocketStacks,
  isPartyPocketContainer,
  normalizePartyPockets,
  partyPocketContainerId,
  partyPocketNpcId,
} from './partyPockets';

function createEmptyState(seed: number): GameState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    runId: `run_${seed.toString(16)}`,
    rngState: seed >>> 0,
    climate: createClimateState(seed),
    phase: 'prologue',
    wallet: createWallet(),
    locationId: '',
    time: 0,
    player: {
      name: DEFAULT_PLAYER_NAME,
      gender: DEFAULT_PLAYER_GENDER,
      luck: 0,
      flags: {},
    },
    unlockedHud: createLockedHudMap(),
    objectiveKey: null,
    npcs: {},
    codex: createEmptyCodex(),
    achievements: {},
    quests: {},
    timedObjectives: {},
    buffs: [],
    dormLampFuelHours: 72,
    noahCorruption: 0,
    storage: {},
    storagePositions: {},
    questItems: {},
    pendingLoot: [],
    noahDeepTalkCount: 0,
    noahCoopSurviveCount: 0,
    learnedSpells: ['glimmer_bolt'],
    spellMastery: { micro_bolt: 60 },
    regionIntel: createInitialRegionIntel(),
    combat: null,
    archetypeSlots: { actives: ['micro_bolt', ''], passive: '' },
    npcDynamic: { lastRefreshDay: 0, linaDemandIds: [], linaOfferIds: [] },
    enemyAnalysis: {},
    loreFragments: [],
    vigilLight: null,
    playerTraits: [],
    regionRewards50: [],
    equipment: createDefaultEquipment(),
    bagContents: {},
    inventoryStacks: [],
    bagStacks: [],
    storageSlots: new Array(STORAGE_SLOTS).fill(null),
    partyPockets: {},
    stats: {},
    inventory: {},
    tags: [],
    flags: {},
    triggeredOnce: [],
    visitedNodes: [],
    revealedMapNodes: [],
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
  readonly simulation: WorldSimulation;
  readonly combat: CombatController;
  readonly travel: RoadTravel;

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private syncingDerived = false;
  private autoSaveEnabled = true;

  constructor(
    readonly reg: ContentRegistry,
    readonly saves: SaveManager,
  ) {
    this.store = new StateStore(createEmptyState(1));
    // 全局上下文注入：文本中的 {playerName} / {PlayerName} 会自动取当前主角名，显式 params 仍优先
    this.reg.i18n.setContextResolver(() => ({
      playerName: this.store.getState().player.name,
      PlayerName: this.store.getState().player.name,
    }));
    this.rng = new RNG(1);
    this.effects = new EffectDispatcher({
      store: this.store,
      bus: this.bus,
      reg: this.reg,
      rng: this.rng,
      appendLog: (key, style, params, beatStart) => this.appendLog(key, style, params, beatStart),
    });
    this.triggers = new TriggerSystem(this.bus, this.store, this.reg, this.effects);
    this.simulation = new WorldSimulation(this.store, this.bus, this.reg, this.effects);
    this.combat = new CombatController(this.store, this.bus, this.reg, this.effects, this.rng);
    this.travel = new RoadTravel(this, () => this.checkRegionalEncounter());
    this.bus.on('COMBAT_ENDED', ({ result }) => {
      this.store.batch(() => { this.travel.combatEnded(result); applyRoadActivity(this, { action: 'combatEnd', result }); });
      this.scheduleAutoSave();
    });
    this.effects.registerHandler('roadActivity', effect => applyRoadActivity(this, effect as Extract<Effect, { type: 'roadActivity' }>));
    refreshNpcDynamic(this);
    this.effects.locationHooks = { onEnterNode: (nodeId, prevNodeId) => {
      if (nodeId !== prevNodeId && this.store.getState().player.flags.campus_ward_site) this.store.mutate(st => { st.player.flags.campus_ward_site = false; });
      this.onEnteredLocation(nodeId, prevNodeId);
    } };
    this.bus.on('QUEST_UPDATED', ({ action, questId }) => {
      if (action === 'completed') this.store.mutate(st => awardExperience(st, questId === 'main_survive_campus' ? 80 : 30));
    });
    this.effects.simHooks = {
      afterTimeElapsed: (minutes, finishesAction, context) => this.simulation.afterTimeElapsed(minutes, finishesAction, context),
      afterItemUsed: () => this.simulation.afterItemUsed(),
      onEnterComa: (npcId) => this.simulation.onEnterComa(npcId),
      startCombat: (enemyId, initialDamage, opts) => this.combat.start(enemyId, initialDamage, opts),
      modifyLampFuel: (hours) => this.simulation.modifyLampFuel(hours),
      modifyNoahCorruption: (delta) => this.simulation.modifyNoahCorruption(delta),
      onDayAdvance: (days) => {
        this.onDayAdvance(days);
        refreshNpcDynamic(this);
        checkCampusFrost(this, Math.floor(this.store.getState().time / 1440) + 1);
      },
    };
    this.registerCommands();
  }

  setAutoSave(enabled: boolean): void {
    this.autoSaveEnabled = enabled;
  }

  start(): void {
    this.triggers.start();

    // 进入节点 -> 渲染该节点的叙事文本（由 NODE_ENTERED 事件驱动，解耦于 gotoNode 效果本身）
    this.bus.on('NODE_ENTERED', ({ nodeId, previousId }) => {
      const node = this.reg.nodes.get(nodeId);
      this.store.mutate((s) => {
        const previous = previousId ? this.reg.nodes.tryGet(previousId) : undefined;
        if (previous && (!isFreeWorldMap(s) || (previous.mapNodeId ?? previous.id) === 'dorm_304' || (node.mapNodeId ?? node.id) === 'dorm_304')) {
          rememberStoryMapTravel(s, previous, node);
        }
        if (!s.visitedNodes.includes(nodeId)) s.visitedNodes.push(nodeId);
      });
      const passing = this.store.getState().journey?.status === 'moving' && this.store.getState().journey!.cursor < this.store.getState().journey!.path.length - 1;
      const variant = node.textVariants?.find((v) =>
        evaluateCondition(v.condition, { state: this.store.getState(), reg: this.reg }),
      );
      for (const key of passing ? [] : variant ? variant.textKeys : node.textKeys) {
        this.appendLog(key, node.bodyLogStyle ?? (node.phase === 'prologue' ? 'narrative' : 'system'));
      }
      for (const ct of node.conditionalText ?? []) {
        if (evaluateCondition(ct.condition, { state: this.store.getState(), reg: this.reg })) {
          this.appendLog(ct.key, 'warn');
        }
      }
      if (node.onEnterEffects?.length) {
        this.effects.dispatch(node.onEnterEffects);
      }
      this.simulation.onNodeEntered();
      this.scheduleAutoSave();
    });

    this.bus.on('HUD_MODULES_UNLOCKED', () => {
      this.scheduleAutoSave();
    });

    // 地图节点移动事件：点击可通行周边区域或外部派发 MAP_NODE_TRAVEL 均经由此处统一加载目标剧情节点
    this.bus.on('MAP_NODE_TRAVEL', ({ targetNodeId }) => {
      if (!this.travelableExits().some((exit) => exit.targetNodeId === targetNodeId)) return;
      if (isFreeWorldMap(this.store.getState())) {
        if (this.travelWorldMapPath(targetNodeId)) this.scheduleAutoSave();
        return;
      }
      if (this.beginDeparture() !== 'travel') return;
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
      this.syncDerivedState(state);
    });
  }

  stop(): void {
    this.triggers.stop();
    this.bus.clear();
    if (this.saveTimer) clearTimeout(this.saveTimer);
  }

  private onEnteredLocation(nodeId: string, prevNodeId: string): void {
    if (this.store.getState().pendingChoiceText?.nodeId === prevNodeId) this.finishChoiceText();
    if (nodeId !== 'dorm_hall' && this.store.getState().player.flags.lina_goods_open === true) {
      this.store.mutate((st) => {
        st.player.flags.lina_goods_open = false;
      });
    }
    const meta = regionMetaByNodeId(nodeId);
    if (nodeId === 'region_back_lot') {
      evaluateEventChainOnRegion(this, 'back_lot', FIND_AILIN_EVENT_CHAIN);
      refreshNpcDynamic(this);
    } else if (meta) {
      if (meta.requiredItemId && getAccessibleItemCount(this.store.getState(), meta.requiredItemId) <= 0) {
        return;
      }
      if (evaluateEventChainOnRegion(this, meta.id, FIND_AILIN_EVENT_CHAIN)) {
        return;
      }
      refreshNpcDynamic(this);
    } else if (nodeId === 'dorm_hall') {
      checkAilinReturnToDorm(this);
      refreshNpcDynamic(this);
      checkCampusFrost(this, Math.floor(this.store.getState().time / 1440) + 1);
    } else if (nodeId === 'dorm_hub' || nodeId === 'exile_drain_room') {
      if (nodeId === 'dorm_hub') checkAilinReturnToDorm(this);
      refreshNpcDynamic(this);
      if (nodeId === 'dorm_hub') checkCampusFrost(this, Math.floor(this.store.getState().time / 1440) + 1);
    }
  }

  /** 地图可在移动演出前查询；查询本身不消耗一次性事件。 */
  departureMode(): 'blocked' | 'event' | 'travel' {
    const s = this.store.getState();
    if (s.combat || s.practice || s.pendingChoiceText || ['moving', 'encounter', 'combat'].includes(s.journey?.status ?? '') || this.currentNode().mapChoicesOnly) return 'blocked';
    return canStartAilinVisit(this) ? 'event' : 'travel';
  }

  /** 出口、寻路和主动离开地点的选项都在路线有效后、结算前经过这里。 */
  private beginDeparture() {
    const mode = this.departureMode();
    if (mode === 'event') {
      startAilinVisit(this);
      this.scheduleAutoSave();
    }
    return mode;
  }

  private travelWorldMapPath(targetNodeId: string, deferred = false): boolean {
    const s = this.store.getState();
    if (!isFreeWorldMap(s)) return false;
    const path = findWorldMapPath(s, s.locationId, targetNodeId);
    if (!path || path.length < 2) return false;
    const dest = path[path.length - 1];
    if (!this.reg.nodes.has(dest.nodeId)) return false;
    const departure = this.beginDeparture();
    if (departure !== 'travel') return departure === 'event';

    if (path[0].group === 'dorm' && dest.group === 'campus') {
      const day = Math.floor(s.time / 1440) + 1;
      if (s.player.flags.campus_departure_day !== day) {
        this.store.mutate(st => { st.player.flags.campus_departure_day = day; });
        applyExploreRoundStartBuffs(s, this.rng, effects => this.effects.dispatch(effects));
      }
    }
    if (dest.regionId === 'corridor_dorm' && getAccessibleItemCount(s, 'dorm_spare_key') > 0) {
      this.store.mutate((st) => { st.player.flags.can_unlock_307 = true; });
    }
    return this.travel.begin(path.map(n => n.id), dest.nodeId, deferred);
  }

  private checkRegionalEncounter(): void {
    let offered: string | null = null;
    this.store.batch(() => {
      this.store.mutate(s => { offered = rollRegionalEncounter(s, this.reg); });
      if (offered) this.appendLog('ai_encounters.notice', 'system', { name: this.reg.t(encounterKey(offered, 'title')) });
    });
  }

  currentNode(): EventNode {
    const state = this.store.getState();
    const node = withAilinPreview(this.reg.nodes.get(state.locationId), state);
    if (!isFreeWorldMap(state) || node.mapChoicesOnly) return node;
    const restricted = node.id === 'dorm_hall' && ['horl_intro_open', 'vera_intro_open', 'lina_intro_open', 'lina_goods_open', 'lina_ailin_flow'].some(key => state.player.flags[key]);
    return withRegionalEncounter({
      ...node,
      mapChoicesOnly: restricted || (node.id === 'dorm_hall' && state.player.flags.horl_intro_stage === 'referred'),
      choices: node.choices.flatMap(c => campusChoice(state, node.id, c)).map(c => roadServiceChoice(state, c)),
    }, state);
  }

  choiceViews(node: EventNode = this.currentNode()): Array<{
    choice: EventNode['choices'][number];
    enabled: boolean;
    lockReason: string | null;
  }> {
    const state = this.store.getState();
    const result: Array<{ choice: EventNode['choices'][number]; enabled: boolean; lockReason: string | null }> = [];
    if (state.practice || state.combat || ['moving', 'encounter', 'combat'].includes(state.journey?.status ?? '')) return result;
    for (const choice of node.choices) {
      if (choice.openPanel === 'shop' && !currentShop(state, this.reg)) continue;
      if (this.choiceBlockedByRemovedNpc(choice)) continue;
      const challenge = choice.effects.find(e => e.type === 'roadActivity' && e.action === 'challenge');
      if (challenge?.type === 'roadActivity' && roadThreat(state, challenge.siteId) <= 0) continue;
      if (choice.visibleWhen && !evaluateCondition(choice.visibleWhen, { state, reg: this.reg })) continue;
      const met = !choice.condition || evaluateCondition(choice.condition, { state, reg: this.reg });
      if (!met && !choice.showWhenLocked) continue;
      const mana = choice.manaCost ?? 0;
      const enabled = met && (state.stats.aether ?? 0) >= mana;
      const lockReason = !met && choice.condition
        ? missingMaterials(choice, state, this.reg) ?? explainCondition(choice.condition, state, this.reg)
        : enabled ? null : this.reg.t('campus.mana', { mana });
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
    // 先完成 i18n 插值（{playerName} 等），再做 RichText 解析与特殊名自动标注；存档 text 字段保持纯文本
    const { richText, plainText } = annotateRichText(this.reg, rawText);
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
    this.commands.register('REVEAL_STORY_TEXT', cmd => this.act(() => this.revealStoryText(cmd.entryId, cmd.visibleChars)));
    this.commands.register('BUY_GOODS', cmd => this.act(() => this.buyGoods(cmd.offerId)));
    this.commands.register('NEW_GAME', (cmd) => this.newGame(cmd.seed));
    this.commands.register('CHOOSE', (cmd) => this.act(() => this.choose(cmd.choiceId, cmd.waitForText)));
    this.commands.register('PRACTICE_INPUT', ({ input, waitForText }) => this.act(() => this.practiceInput(input, waitForText)));
    this.commands.register('ALLOCATE_POINT', ({ attribute }) => {
      const s = this.store.getState();
      if (!isFreeWorldMap(s) || s.practice || s.combat || s.pendingChoiceText) return false;
      let spent = false;
      this.store.mutate(st => { spent = spendPoint(st, attribute); });
      if (spent) this.scheduleAutoSave();
      return spent;
    });
    this.commands.register('FINISH_CHOICE_TEXT', () => this.finishChoiceText());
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
    this.commands.register('TAKE_PENDING_LOOT', (cmd) => {
      let ok = false;
      this.store.mutate((s) => {
        ok = takePendingLootItem(s, cmd.itemId, cmd.to, cmd.swapItemId);
      });
      if (ok) this.scheduleAutoSave();
      return ok;
    });
    this.commands.register('DISCARD_PENDING_LOOT', (cmd) => {
      let ok = false;
      this.store.mutate((s) => {
        ok = discardPendingLoot(s, cmd.itemId);
      });
      if (ok) this.scheduleAutoSave();
      return ok;
    });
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
    this.commands.register('PLACEHOLDER_EXIT', (cmd: { type: 'PLACEHOLDER_EXIT'; placeholderKey: string }) => {
      const text = this.reg.t(cmd.placeholderKey);
      if (!text || text.startsWith('[missing:')) return false;
      this.appendLog(cmd.placeholderKey, 'system');
      return true;
    });
    this.commands.register('INSPECT_ITEM', (cmd) => this.inspectItem(cmd.itemId));
    this.commands.register('TRANSFER_ITEM', (cmd) =>
      this.transferItem(cmd.itemId, cmd.toStorage, cmd.count ?? (this.store.getState()[cmd.toStorage ? 'inventory' : 'storage'][cmd.itemId] ?? 0)),
    );
    this.commands.register('STORAGE_TRANSFER_ALL', (cmd) => this.transferAll(cmd.toStorage, cmd.container));
    this.commands.register('BARTER_ITEM', (cmd) => this.barterItem(cmd.tradeId));
    this.commands.register('COMPLETE_TIMED_OBJECTIVE', (cmd) => {
      const obj = this.store.getState().timedObjectives?.[cmd.objectiveId];
      if (!obj || obj.status !== 'active' || !this.reg.timedObjectives.has(cmd.objectiveId)) return false;
      this.effects.dispatch([{ type: 'completeTimedObjective', objectiveId: cmd.objectiveId, by: 'player' }]);
      this.scheduleAutoSave();
      return true;
    });
    this.commands.register('EQUIP_ITEM', (cmd) => this.equipItem(cmd.itemId));
    this.commands.register('UNEQUIP_ITEM', (cmd) => this.unequipItem(cmd.slot));
    this.commands.register('MOVE_ITEM', (cmd) =>
      this.moveItem(cmd.itemId, cmd.from, cmd.to, cmd.count, cmd.fromSlot, cmd.toSlot, cmd.targetItemId, {
        fromStack: cmd.fromStack,
        targetStack: cmd.targetStack,
        toEmptySlot: cmd.toEmptySlot,
      }),
    );
    this.commands.register('GIVE_GIFT', (cmd) => this.giveGift(cmd.itemId, cmd.targetNpcId));
    this.commands.register('TOGGLE_PARTY_MEMBER', (cmd) => this.togglePartyMember(cmd.npcId));
    this.commands.register('COMBAT_ACTION', (cmd) => {
      const r = this.combat.performAction(cmd.action, { spellId: cmd.spellId, itemId: cmd.itemId });
      this.scheduleAutoSave();
      return r;
    });
    this.commands.register('COMBAT_SUPPORT', (cmd) => {
      const r = this.combat.noahSupport(cmd.kind);
      this.scheduleAutoSave();
      return r;
    });
    this.commands.register('COMBAT_COVER', () => {
      const r = this.combat.coverNoah();
      this.scheduleAutoSave();
      return r;
    });
    this.commands.register('WORLD_MAP_PATH_TRAVEL', (cmd) => {
      const ok = this.travelWorldMapPath(cmd.targetNodeId, cmd.deferred);
      if (ok) this.scheduleAutoSave();
      return ok;
    });
    this.commands.register('TRAVEL_STEP', cmd => this.act(() => {
      const ok = this.travel.step(cmd.journeyId, cmd.cursor); if (ok) this.scheduleAutoSave(); return ok;
    }));
    this.commands.register('TRAVEL_PAUSE', () => { const ok = this.travel.pause(); if (ok) this.scheduleAutoSave(); return ok; });
    this.commands.register('TRAVEL_RESUME', cmd => this.act(() => { const ok = this.travel.resume(cmd.deferred); if (ok) this.scheduleAutoSave(); return ok; }));
    this.commands.register('TRAVEL_CANCEL', () => { const ok = this.travel.cancel(); if (ok) this.scheduleAutoSave(); return ok; });
    this.commands.register('TRAVEL_RESPONSE', cmd => this.act(() => { const ok = this.travel.respond(cmd.response); if (ok) this.scheduleAutoSave(); return ok; }));
    this.commands.register('SET_TRAVEL_OPTIONS', cmd => {
      if (this.store.getState().journey?.status === 'moving') return false;
      this.store.mutate(s => { const roads = ensureRoadState(s); if (cmd.mode) roads.mode = cmd.mode;
        if (cmd.stopAtDiscoveries !== undefined) roads.stopAtDiscoveries = cmd.stopAtDiscoveries; });
      this.scheduleAutoSave(); return true;
    });
    this.commands.register('REFRESH_NPC_ECO', () => {
      refreshNpcDynamic(this);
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
    state.stats.load = computeTotalLoad(this.reg, state);
    this.store.replace(state);
    this.bus.emit('GAME_STARTED', { isNew: true });
    this.effects.dispatch([{ type: 'gotoNode', nodeId: this.reg.startNodeId }]);
    this.scheduleAutoSave();
  }

  /** 统一态度增减入口（单向态度阶段系统）：支持 canDemote 降阶与来源标记 */
  modifyNpcAttitude(
    npcId: string,
    rawDelta: number,
    options: AttitudeModifyOptions = {},
  ): AttitudeChangeResult | null {
    const def = this.reg.npcs.tryGet(npcId);
    if (!def || def.noAttitude === true) return null;
    let result: AttitudeChangeResult | null = null;
    this.store.mutate((s) => {
      if (isNpcPermanentlyRemoved(s, npcId)) return;
      const npc = ensureNpcRuntime(s.npcs, def);
      result = applyAttitudeDelta(npc, rawDelta, options, getAttitudeConfig(npcId));
    });
    if (result) {
      const res = result as AttitudeChangeResult;
      if (res.stageChanged) {
        this.appendLog('attitude.stage_change', 'system', { name: def.name });
        this.effects.checkRelationshipCodexStages(npcId);
      }
    }
    return result;
  }

  /** 仅解锁指定 NPC 的指定上限位（绝不顺延解锁其它阶段上限） */
  unlockNpcCap(npcId: string, capId: AttitudeCapId): boolean {
    const def = this.reg.npcs.tryGet(npcId);
    if (!def || def.noAttitude === true) return false;
    let result: UnlockCapResult | null = null;
    this.store.mutate((s) => {
      if (isNpcPermanentlyRemoved(s, npcId)) return;
      const npc = ensureNpcRuntime(s.npcs, def);
      result = unlockNpcCapRuntime(npc, capId, getAttitudeConfig(npcId));
    });
    if (result) {
      const res = result as UnlockCapResult;
      if (res.newlyUnlocked || res.stageChanged) {
        this.appendLog('attitude.stage_change', 'system', { name: def.name });
        this.effects.checkRelationshipCodexStages(npcId);
        return true;
      }
    }
    return false;
  }

  /** 态度计数钩子（入夜长谈 / 共同高危探索撤离等）：累计后自动检查解锁规则 */
  incrementAttitudeCounter(npcId: string, counterKey: string, delta = 1): number {
    const def = this.reg.npcs.tryGet(npcId);
    if (!def || def.noAttitude === true) return 0;
    let nextCount = 0;
    let newlyUnlocked: AttitudeCapId[] = [];
    this.store.mutate((s) => {
      if (isNpcPermanentlyRemoved(s, npcId)) {
        const existing = s.npcs[npcId];
        nextCount = existing ? getAttitudeCounter(s, existing, counterKey) : 0;
        return;
      }
      const npc = ensureNpcRuntime(s.npcs, def);
      nextCount = Math.max(0, getAttitudeCounter(s, npc, counterKey) + delta);
      setAttitudeCounter(s, npc, counterKey, nextCount);
      const ruleRes = processAttitudeUnlockRules(s, npcId, getAttitudeConfig(npcId));
      newlyUnlocked = ruleRes.newlyUnlockedCaps;
    });
    if (newlyUnlocked.length > 0) {
      this.appendLog('attitude.stage_change', 'system', { name: def.name });
      this.effects.checkRelationshipCodexStages(npcId);
    }
    return nextCount;
  }

  /** 每日跨天结算：只执行自然衰减，不降阶且不低于阶段衰减下限 */
  onDayAdvance(days = 1): void {
    if (!Number.isFinite(days) || days <= 0) return;
    this.store.mutate((s) => {
      for (const runtime of Object.values(s.npcs)) {
        if (!runtime) continue;
        if (this.reg.npcs.tryGet(runtime.id)?.noAttitude === true) continue;
        applyDailyAttitudeDecay(runtime, days, getAttitudeConfig(runtime.id));
      }
      // 次日彩蛋触发后：每天按 5% 概率决定诺亚当天是否穿女仆装
      if (s.player.flags.noah_dress_morning_done === true) {
        const today = Math.floor(s.time / 1440) + 1;
        const noah = s.npcs.noah;
        const canWear =
          Boolean(noah) &&
          noah.status === 'normal' &&
          noah.permanentlyRemoved !== true &&
          s.player.flags.noah_permanently_removed !== true;
        if (!canWear) {
          s.player.flags.noah_maid_outfit_today = false;
          s.player.flags.noah_maid_outfit_day = today;
        } else if (Number(s.player.flags.noah_maid_outfit_day ?? 0) !== today) {
          s.player.flags.noah_maid_outfit_today = this.rng.next() < 0.05;
          s.player.flags.noah_maid_outfit_day = today;
        }
      }
    });
  }

  private finishChoiceText(): void {
    const pending = this.store.getState().pendingChoiceText;
    if (!pending) return;
    const choice = this.reg.nodes.tryGet(pending.nodeId)?.choices.find((c) => c.id === pending.choiceId);
    this.store.batch(() => {
      this.store.mutate((s) => { delete s.pendingChoiceText; });
      if (choice?.afterTextEffects) this.effects.dispatch(choice.afterTextEffects);
      this.simulation.syncLampBuffs();
    });
    this.scheduleAutoSave();
  }

  private revealStoryText(entryId: string, visibleChars: number): boolean {
    if (!Number.isFinite(visibleChars) || visibleChars < 0) return false;
    const state = this.store.getState();
    const node = this.currentNode();
    const entry = state.log.find(e => e.id === entryId);
    if (!entry) return false;
    let changed = false;
    const previewId = storyMapPreviewNode(entry, visibleChars);
    if (previewId && !state.revealedMapNodes?.includes(previewId)) {
      this.store.mutate(s => { (s.revealedMapNodes ??= []).push(previewId); });
      changed = true;
    }
    for (const cue of node.textEffects ?? []) {
      const id = storyTextEffectId(node.id, cue.id);
      if (cue.textKey !== entry.key || state.triggeredOnce.includes(id)) continue;
      const index = entry.text.indexOf(cue.afterText);
      if (index < 0 || visibleChars < index + cue.afterText.length) continue;
      this.effects.dispatch(cue.effects);
      this.store.mutate(s => { s.triggeredOnce.push(id); });
      changed = true;
    }
    if (changed) this.scheduleAutoSave();
    return changed;
  }

  private buyGoods(offerId: string): boolean {
    const offer = purchasableOffer(this.store.getState(), this.reg, offerId);
    if (!offer) return false;
    this.effects.dispatch([
      { type: 'modifyMoney', delta: -offer.price },
      { type: 'addItem', itemId: offer.itemId, count: 1 },
    ]);
    this.scheduleAutoSave();
    return true;
  }

  private act(action: () => boolean): boolean {
    let ok = false;
    this.store.batch(() => { ok = action(); });
    return ok;
  }

  private practiceInput(input: string, waitForText = false): boolean {
    const s = this.store.getState();
    if (!s.practice || s.combat || s.pendingChoiceText) return false;
    if (input === 'cancel') {
      this.store.mutate(st => { delete st.practice; });
    } else {
      const p = structuredClone(s.practice);
      const outcome = practiceStep(p, input);
      if (outcome === 'invalid') return false;
      if (outcome === 'changed') {
        this.store.mutate(st => { st.practice = p; });
      } else {
        // 材料、装配和队伍都可能变化，完成时再校验一次；取消、重试不消耗。
        this.store.mutate(st => { delete st.practice; });
        const choice = this.currentNode().choices.find(c => c.id === p.choiceId);
        if (choice?.practice !== p.kind || !this.choose(p.choiceId, waitForText, outcome)) {
          this.store.mutate(st => { st.practice = p; });
          return false;
        }
      }
    }
    this.scheduleAutoSave();
    return true;
  }

  private choose(choiceId: string, waitForText = false, practice?: 'solved' | 'assisted'): boolean {
    const state = this.store.getState();
    const actionStartedAt = state.time;
    if (state.combat || state.practice || state.pendingChoiceText) return false;
    const node = this.currentNode();
    const view = this.choiceViews(node).find(v => v.choice.id === choiceId);
    if (!view?.enabled) {
      this.bus.emit('FEEDBACK_FLASH', { tone: 'warn' });
      return false;
    }
    const found = view.choice;
    // 无表现层的流程与直接跳过正文同样结算一次，避免漏付剧情中的固定消费。
    for (const entry of state.log) {
      if (node.textEffects?.some(cue => cue.textKey === entry.key)) this.revealStoryText(entry.id, entry.text.length);
    }
    if (found.practice && !practice) {
      const kind = found.practice;
      const variant = Number(state.player.flags[`practiced_${kind}`] ?? 0);
      this.store.mutate(s => { s.practice = createPractice(kind, choiceId, variant); });
      this.scheduleAutoSave();
      return true;
    }

    const resolvedEffects = this.getChoiceEffects(found);
    if (state.journey?.status === 'paused' && [...resolvedEffects, ...(found.afterTextEffects ?? [])].some(e => e.type === 'gotoNode')) {
      this.store.mutate(st => { delete st.journey; });
    }
    if (practice === 'assisted') resolvedEffects.unshift({ type: 'advanceTime', minutes: 20 });
    if (practice === 'solved' && found.practice === 'brew') resolvedEffects.push({ type: 'addItem', itemId: 'fog_cure', count: 1 });
    const hasHeavyCost = resolvedEffects.some(
      (e) =>
        (e.type === 'modifyStat' && ((e.target === 'corruption' && (e.delta ?? 0) >= 5) || (e.target === 'hp' && (e.delta ?? 0) < 0))) ||
        e.type === 'addTag',
    );
    const hasExplicitFeedback = resolvedEffects.some((e) => e.type === 'feedback');
    if (!hasExplicitFeedback && (found.risk === 'danger' || hasHeavyCost)) {
      this.bus.emit('FEEDBACK_SHAKE', {});
      this.bus.emit('FEEDBACK_FLASH', { tone: 'danger' });
    }

    this.bus.emit('CHOICE_SELECTED', { nodeId: node.id, choiceId: found.id, risk: found.risk });
    if (isFreeWorldMap(state) && !found.mapAction && resolvedEffects.every(e => e.type === 'gotoNode' || e.type === 'advanceTime')) {
      const move = resolvedEffects.find(e => e.type === 'gotoNode');
      if (move?.type === 'gotoNode') {
        const ok = this.travelWorldMapPath(move.nodeId);
        if (ok) this.scheduleAutoSave();
        return ok;
      }
    }
    if (found.echoLog !== false) {
      this.appendLog('ui.log.choice_taken', 'system', { text: this.reg.t(found.labelKey) });
    }
    const beforeText = this.store.getState().logSeq;
    this.effects.dispatch(resolvedEffects);
    creditCampusAction(this, node.id, found, practice === 'assisted');
    if (node.id === 'region_back_lot' && found.id === 'back_lot_explore') {
      evaluateEventChainOnRegion(this, 'back_lot', FIND_AILIN_EVENT_CHAIN, { isBackLotExploreAction: true });
    }
    if (node.id === 'dorm_hub' && found.id === 'hub_help_ailin_self') {
      emitNextSelfCareAilinLog(this);
    }
    if (found.afterTextEffects?.length) {
      if (waitForText && this.store.getState().logSeq > beforeText) {
        this.store.mutate((s) => { s.pendingChoiceText = { nodeId: node.id, choiceId }; });
      } else {
        this.effects.dispatch(found.afterTextEffects);
        this.simulation.syncLampBuffs();
      }
    }
    if (resolvedEffects.some(e => e.type === 'sleepUntilMorning')) {
      runPostSleepHooks(this);
    }
    if (this.store.getState().locationId === node.id && this.store.getState().time - actionStartedAt >= 10
      && !found.advancesStory && !found.afterTextEffects?.length && !found.practice
      && !found.effects.some(e => e.type === 'regionalEncounter' || e.type === 'gotoNode' || e.type === 'startCombat' || e.type === 'sleepUntilMorning')) {
      this.checkRegionalEncounter();
    }
    this.scheduleAutoSave();
    return true;
  }

  /** 合并选项基础效果与当前状态命中的 conditionalEffects（条件在点击时刻求值） */
  getChoiceEffects(choice: EventChoice): EventChoice['effects'] {
    const state = this.store.getState();
    const extra = (choice.conditionalEffects ?? [])
      .filter((group) => evaluateCondition(group.condition, { state, reg: this.reg }))
      .flatMap((group) => group.effects);
    return [...choice.effects, ...extra];
  }

  /** 当前节点中可点击的未实装区域占位出口（不跳转，仅输出 placeholderKey 日志） */
  placeholderExits(node: EventNode = this.currentNode()) {
    const state = this.store.getState();
    if (!state.unlockedHud.map && state.phase !== 'world') return [];
    return (node.world?.exits ?? []).filter((ex) => {
      if (state.combat) return false;
      if (!ex.placeholderKey) return false;
      if (ex.condition && !evaluateCondition(ex.condition, { state, reg: this.reg })) return false;
      return true;
    });
  }

  /** 当前节点可通行的周边出口（校验 unlockedHud.map 或主世界阶段、条件满足且目标节点存在） */
  travelableExits(node: EventNode = this.currentNode()) {
    const state = this.store.getState();
    if (state.combat || state.practice || state.pendingChoiceText || node.mapChoicesOnly) return [];
    const mapAllowed = state.unlockedHud.map || state.phase === 'world';
    if (!mapAllowed || !node.world) return [];
    return node.world.exits.filter((ex) => {
      if (!ex.targetNodeId || ex.targetNodeId === node.id) return false;
      if (!this.reg.nodes.has(ex.targetNodeId)) return false;
      if (isFreeWorldMap(state) && !findWorldMapPath(state, node.id, ex.targetNodeId)) return false;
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
          e.type === 'modifyNpcAttitude' ||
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

  /** 检视彩蛋物品（不消耗物品） */
  private inspectItem(itemId: string): boolean {
    const item = this.reg.items.tryGet(itemId);
    if (!item?.inspectAction) return false;
    if ((this.store.getState().inventory[itemId] ?? 0) <= 0) return false;
    const ins = item.inspectAction;
    if (ins.logKey) this.appendLog(ins.logKey, 'narrative', undefined, true);
    if (ins.effects?.length) this.effects.dispatch(ins.effects);
    this.scheduleAutoSave();
    return true;
  }

  /** 背包 <-> 宿舍储物箱 转移物品（储物箱容量上限 40 种/格） */
  transferItem(itemId: string, toStorage: boolean, count: number): boolean {
    if (count <= 0) return false;
    return this.moveItem(itemId, toStorage ? 'inventory' : 'storage', toStorage ? 'storage' : 'inventory', count);
  }

  /**
   * 批量存取：container 指定操作的容器列（默认 inventory 保持原有行为）
   * - 全部存入：inventory / bag / 队友口袋仅存入各自容器；storage 汇总主背包、诺亚的包与队友口袋
   * - 全部取出：bag / storage 均优先放入主背包，装满后再放入已装备的诺亚的包；队友口袋仅从储物箱取回该口袋
   */
  private transferAll(
    toStorage: boolean,
    container: ItemContainerId = 'inventory',
  ): boolean {
    let any = false;
    const transferFrom = (src: ItemContainerId, dst: ItemContainerId): void => {
      const s = this.store.getState();
      let entries: Array<[string, number]>;
      if (isPartyPocketContainer(src)) {
        const npcId = partyPocketNpcId(src);
        entries = (npcId ? getPartyPocketStacks(s, npcId) : []).map((st): [string, number] => [st.itemId, st.count]);
      } else if (isPartyPocketContainer(dst) && src === 'storage') {
        entries = getEffectiveStorageSlots(s)
          .filter((st): st is ItemStack => !!st && st.count > 0)
          .map((st): [string, number] => [st.itemId, st.count]);
      } else {
        const map = src === 'inventory' ? s.inventory : src === 'bag' ? (s.bagContents ?? {}) : (s.storage ?? {});
        entries = Object.entries({ ...map });
      }
      for (const [id, count] of entries) {
        if (count <= 0) continue;
        if (this.moveItem(id, src, dst, count)) any = true;
        else break;
      }
    };
    if (toStorage) {
      if (container === 'inventory' || container === 'storage') transferFrom('inventory', 'storage');
      if ((container === 'bag' || container === 'storage') && isNoahBagEquipped(this.store.getState())) {
        transferFrom('bag', 'storage');
      }
      if (isPartyPocketContainer(container)) {
        transferFrom(container, 'storage');
      } else if (container === 'storage') {
        const s = this.store.getState();
        for (const entry of [...getActivePartyPocketEntries(s), ...getLegacyPartyPocketEntries(s)]) {
          transferFrom(partyPocketContainerId(entry.npcId), 'storage');
        }
      }
    } else if (isPartyPocketContainer(container)) {
      transferFrom('storage', container);
    } else {
      const targets: Array<'inventory' | 'bag'> =
        container === 'inventory' ? ['inventory'] : ['inventory', 'bag'];
      for (const target of targets) {
        if (target === 'bag' && !isNoahBagEquipped(this.store.getState())) continue;
        transferFrom('storage', target);
      }
    }
    return any;
  }

  /** 莉娜以物易物固定货架（基础代价；实际结算见 systems/linaBarter） */
  static readonly BARTER_TRADES = LINA_STATIC_TRADES;

  private barterItem(tradeId: string): boolean {
    const trade = getLinaBarterOffers(this).find((t) => t.id === tradeId);
    if (!trade || !canExchangeLinaOffer(this, trade)) return false;
    const s = this.store.getState();
    const effects: Effect[] = [
      { type: 'removeItem', itemId: trade.costItem, count: trade.costCount },
      { type: 'addItem', itemId: trade.gainItem, count: trade.gainCount },
      trade.dynamic
        ? { type: 'modifyNpcAttitude', npcId: 'lina', delta: 1, source: 'lina_barter' }
        : { type: 'modifyNpcAffection', npcId: 'lina', delta: 2 },
    ];
    if (trade.limitFlag) effects.push({ type: 'setFlag', key: trade.limitFlag, value: true });
    this.effects.dispatch(effects);
    if (!s.achievements.ach_barter_first) {
      this.effects.dispatch([{ type: 'unlockAchievement', id: 'ach_barter_first' }]);
    }
    this.scheduleAutoSave();
    return true;
  }

  private emitToast(textKey: string): void {
    this.bus.emit('UI_TOAST', { textKey });
  }

  private syncDerivedState(_state: GameState): void {
    if (this.syncingDerived) return;
    this.syncingDerived = true;
    try {
      const current = this.store.getState();
      setActiveAttitudeState(current);
      const normalized = normalizeContainerLayouts(current);
      const normalizedPockets = normalizePartyPockets(current);
      const layoutChanged =
        !sameStackList(current.inventoryStacks, normalized.inventoryStacks) ||
        !sameStackList(current.bagStacks, normalized.bagStacks) ||
        !sameStorageSlots(current.storageSlots, normalized.storageSlots) ||
        !samePositions(current.storagePositions, normalized.storagePositions);
      const pocketsChanged =
        JSON.stringify(current.partyPockets ?? {}) !== JSON.stringify(normalizedPockets);
      if (layoutChanged || pocketsChanged) {
        this.store.mutate((s) => {
          if (layoutChanged) {
            s.inventoryStacks = normalized.inventoryStacks;
            s.bagStacks = normalized.bagStacks;
            s.storageSlots = normalized.storageSlots;
            s.storagePositions = normalized.storagePositions;
          }
          if (pocketsChanged) s.partyPockets = normalizedPockets;
        });
      }
      const latest = this.store.getState();
      if (latest.stats && Object.keys(latest.stats).length > 0) {
        const load = computeTotalLoad(this.reg, latest);
        if ((latest.stats.load ?? 0) !== load) {
          this.store.mutate((s) => { s.stats.load = load; });
        }
        const luck = getPlayerLuck(this.reg, latest);
        if ((latest.player.luck ?? 0) !== luck) {
          this.store.mutate((s) => { s.player.luck = luck; });
        }
      }
      this.checkDressMorningEvent(this.store.getState());
      const festivalState = this.store.getState();
      const festival = currentFestival(festivalState.time);
      if (festival && festivalFreeTime(festivalState, this.reg)) {
        const key = festivalKey(festivalState.time, festival.id);
        if (!festivalState.festivals?.noticed.includes(key)) {
          this.store.mutate(s => { (s.festivals ??= { noticed: [], events: {} }).noticed.push(key); });
          this.appendLog('festival.today', 'system', { name: this.reg.t(`festival.${festival.id}.name`) });
        }
      }
      this.simulation.syncPartyBuffs();
      // 两位清醒的伴侣同时在场时，隐瞒的承诺会被当面发现。
      const witnessed = this.store.getState();
      const presentPartners = Object.keys(witnessed.partnerships?.partners ?? {}).filter(id =>
        witnessed.npcs[id]?.status === 'normal'
        && !isNpcSleeping(this.reg.npcs.tryGet(id), witnessed.time)
        && getNpcLocation(witnessed, this.reg, id) === witnessed.locationId);
      if (presentPartners.length > 1 && !witnessed.pendingChoiceText && !witnessed.combat) {
        this.effects.dispatchOne({ type: 'exposePartnership', npcId: presentPartners[0] });
      }
      if (hasReadyAttitudeUnlockRule(this.store.getState())) {
        let entries: Array<{ npcId: string }> = [];
        this.store.mutate((s) => {
          const ruleRes = processAttitudeUnlockRules(s);
          entries = ruleRes.unlockedByRule.map((e) => ({ npcId: e.npcId }));
        });
        const seen = new Set<string>();
        for (const entry of entries) {
          if (seen.has(entry.npcId)) continue;
          seen.add(entry.npcId);
          const def = this.reg.npcs.tryGet(entry.npcId);
          if (def) this.appendLog('attitude.stage_change', 'system', { name: def.name });
          this.effects.checkRelationshipCodexStages(entry.npcId);
        }
      }
    } finally {
      this.syncingDerived = false;
    }
  }

  private checkDressMorningEvent(state: GameState): void {
    if (state.noahDressGiftedDay === undefined) return;
    if (state.player.flags.noah_dress_morning_done === true) return;
    const day = Math.floor(state.time / 1440) + 1;
    if (day <= state.noahDressGiftedDay) return;
    const triggerMins = (getNpcWakeMinutes(this.reg.npcs.tryGet('noah')) + DRESS_MORNING_WAKE_OFFSET_MINUTES) % 1440;
    const tod = getTimeOfDayMinutes(state.time);
    if (day === state.noahDressGiftedDay + 1 && tod < triggerMins) return;
    if (state.locationId !== 'dorm_hub') return;
    if (getNpcLocation(state, this.reg, 'noah') !== 'dorm_hub') return;
    const noah = state.npcs.noah;
    if (!noah || noah.status !== 'normal') return;
    if (isNpcPermanentlyRemoved(state, 'noah') || state.player.flags.noah_permanently_removed === true) return;
    this.effects.dispatch([
      {
        type: 'emitLog',
        style: 'narrative',
        keys: [
          'equipment.gift.gift_morning_1',
          'equipment.gift.gift_morning_2',
          'equipment.gift.gift_morning_3',
          'equipment.gift.gift_morning_4',
          'equipment.gift.gift_morning_5',
          'equipment.gift.gift_morning_6',
          'equipment.gift.gift_morning_7',
          'equipment.gift.gift_morning_8',
          'equipment.gift.gift_morning_9',
          'equipment.gift.gift_morning_10',
          'equipment.gift.gift_morning_11',
          'equipment.gift.gift_morning_12',
          'equipment.gift.gift_morning_13',
          'equipment.gift.gift_morning_14',
          'equipment.gift.gift_morning_15',
        ],
      },
      { type: 'setFlag', key: 'noah_dress_morning_done', value: true },
      { type: 'setFlag', key: 'noah_maid_outfit_today', value: true },
      { type: 'setFlag', key: 'noah_maid_outfit_day', value: day },
      { type: 'unlockNpcCap', npcId: 'noah', capId: 'cap_friend_60' },
      { type: 'unlockAchievement', id: 'ach_unexpected_fit' },
    ]);
  }

  private equipItem(itemId: string): boolean {
    const item = this.reg.items.tryGet(itemId);
    if (!item?.slot || item.category !== 'equipment') return false;
    const s = this.store.getState();
    if ((s.inventory[itemId] ?? 0) <= 0) return false;
    const slot = item.slot;
    const old = s.equipment?.[slot];
    if (old?.itemId === NOAH_BAG_ITEM_ID) {
      const need = Math.max(1, bagContentsUsed(s));
      if (mainPackFreeSlots(s) + 1 < need) {
        this.emitToast('equipment.ui.err_no_space');
        return false;
      }
    }
    this.store.mutate((st) => {
      st.equipment ??= {};
      const cur = st.equipment[slot];
      const inv = st.inventory;
      inv[itemId] = (inv[itemId] ?? 0) - 1;
      if (inv[itemId] <= 0) delete inv[itemId];
      if (cur) inv[cur.itemId] = (inv[cur.itemId] ?? 0) + 1;
      st.equipment[slot] = {
        itemId,
        durability: item.durability ?? item.maxDurability ?? 100,
        maxDurability: item.maxDurability ?? 100,
      };
    });
    this.scheduleAutoSave();
    return true;
  }

  private unequipItem(slot: EquipSlot): boolean {
    const s = this.store.getState();
    const entry = s.equipment?.[slot];
    if (!entry) return false;
    if (entry.itemId === NOAH_BAG_ITEM_ID) {
      const need = Math.max(1, bagContentsUsed(s));
      if (mainPackFreeSlots(s) < need) {
        this.emitToast('equipment.ui.err_unequip_no_space');
        return false;
      }
    } else if (mainPackFreeSlots(s) < 1) {
      this.emitToast('equipment.ui.err_no_space');
      return false;
    }
    this.store.mutate((st) => {
      if (!st.equipment?.[slot]) return;
      delete st.equipment[slot];
      st.inventory[entry.itemId] = (st.inventory[entry.itemId] ?? 0) + 1;
    });
    this.scheduleAutoSave();
    return true;
  }

  private moveItem(
    itemId: string,
    from: ItemContainerId,
    to: ItemContainerId,
    count?: number,
    fromSlot?: number,
    toSlot?: number,
    targetItemId?: string,
    stackOpts?: { fromStack?: number; targetStack?: number; toEmptySlot?: boolean },
  ): boolean {
    if (isPartyPocketContainer(from) || isPartyPocketContainer(to)) {
      return this.moveItemInGrid(itemId, from, to, count, fromSlot, toSlot, targetItemId, stackOpts);
    }
    const hasGridHint =
      fromSlot !== undefined ||
      toSlot !== undefined ||
      targetItemId !== undefined ||
      stackOpts?.fromStack !== undefined ||
      stackOpts?.targetStack !== undefined ||
      stackOpts?.toEmptySlot === true;
    if (hasGridHint) {
      return this.moveItemInGrid(itemId, from, to, count, fromSlot, toSlot, targetItemId, stackOpts);
    }
    if (from === to) return false;
    const s = this.store.getState();
    const item = this.reg.items.tryGet(itemId);
    if (!item) return false;
    const bagInInventory = (s.inventory?.[NOAH_BAG_ITEM_ID] ?? 0) > 0;
    if (to === 'bag' && !isNoahBagEquipped(s)) return false;
    if (from === 'bag' && !isNoahBagEquipped(s) && !bagInInventory) return false;

    const getMap = (st: GameState, container: ItemContainerId) =>
      container === 'inventory' ? st.inventory : container === 'bag' ? st.bagContents : st.storage;
    const srcMap = getMap(s, from);
    const available = srcMap[itemId] ?? 0;
    if (available <= 0) return false;
    const moveCount = Math.max(1, Math.min(count ?? available, available));
    const maxStack = item.maxStack ?? 999;

    if (to === 'inventory') {
      if (!(itemId in s.inventory)) {
        let need = itemId === NOAH_BAG_ITEM_ID ? Math.max(1, bagContentsUsed(s)) : 1;
        // 未装备的包在主背包中时，取出包内物品只是从虚化占位转为实体格：N>=2 不额外占格
        if (from === 'bag' && !isNoahBagEquipped(s) && bagContentsUsed(s) >= 2) need = 0;
        if (mainPackFreeSlots(s) < need) {
          this.emitToast('equipment.ui.err_no_space');
          return false;
        }
      }
    } else if (to === 'storage') {
      const storageSlotsNow = getStorageSlots(s);
      const usedStorage = storageSlotsNow.filter(Boolean).length;
      const storageHasItem = storageSlotsNow.some((occ) => occ?.itemId === itemId);
      if (!storageHasItem && usedStorage >= STORAGE_SLOTS) return false;
    } else if (to === 'bag') {
      if (!(itemId in s.bagContents) && bagContentsUsed(s) >= NOAH_BAG_SLOTS) {
        this.emitToast('equipment.ui.bag_full');
        return false;
      }
    }

    let moved = 0;
    this.store.mutate((st) => {
      const src = getMap(st, from);
      const dst = getMap(st, to);
      moved = Math.min(moveCount, src[itemId] ?? 0);
      if (moved <= 0) return;
      const left = (src[itemId] ?? 0) - moved;
      if (left <= 0) delete src[itemId];
      else src[itemId] = left;
      dst[itemId] = Math.min(maxStack, (dst[itemId] ?? 0) + moved);
    });
    if (moved > 0) {
      this.bus.emit('BUFFS_UPDATED', {});
      this.scheduleAutoSave();
    }
    return moved > 0;
  }

  /** 供 UI 在弹出拆分/拖拽前做无副作用校验 */
  canMoveItem(params: StackMoveParams): boolean {
    if (!this.reg.items.tryGet(params.itemId)) return false;
    return planStackMove(this.store.getState(), params).ok;
  }

  private applyStackPlan(st: GameState, plan: StackMovePlan): void {
    if (plan.inventory) {
      st.inventoryStacks = plan.inventory.map((s) => ({ ...s }));
      st.inventory = aggregateStacks(plan.inventory);
    }
    if (plan.bag) {
      st.bagStacks = plan.bag.map((s) => ({ ...s }));
      st.bagContents = aggregateStacks(plan.bag);
    }
    if (plan.storage) {
      st.storageSlots = plan.storage.map((s) => (s ? { ...s } : null));
      st.storage = aggregateStacks(plan.storage);
      st.storagePositions = storagePositionsFromSlots(plan.storage);
    }
    if (plan.partyPockets) {
      const nextPockets: Record<string, ItemStack[]> = {};
      for (const [npcId, stacks] of Object.entries(plan.partyPockets)) {
        if (stacks.length > 0) nextPockets[npcId] = stacks.map((s) => ({ ...s }));
      }
      st.partyPockets = nextPockets;
    }
  }

  /** 堆叠拖拽：整组/单个/拆分剥离、同容器空格拆分、跨容器合并/交换/精确落位 */
  private moveItemInGrid(
    itemId: string,
    from: ItemContainerId,
    to: ItemContainerId,
    count?: number,
    fromSlot?: number,
    toSlot?: number,
    targetItemId?: string,
    stackOpts?: { fromStack?: number; targetStack?: number; toEmptySlot?: boolean },
  ): boolean {
    if (!this.reg.items.tryGet(itemId)) return false;
    const s = this.store.getState();
    const plan = planStackMove(s, {
      itemId,
      from,
      to,
      count,
      fromSlot,
      toSlot,
      targetItemId,
      fromStack: stackOpts?.fromStack,
      targetStack: stackOpts?.targetStack,
      toEmptySlot: stackOpts?.toEmptySlot,
    });
    if (!plan.ok) {
      if (plan.errorKey) this.emitToast(plan.errorKey);
      return false;
    }
    this.store.mutate((st) => this.applyStackPlan(st, plan));
    this.bus.emit('BUFFS_UPDATED', {});
    this.scheduleAutoSave();
    return true;
  }

  private giveGift(itemId: string, targetNpcId?: string): boolean {
    const state = this.store.getState();
    const res = resolveGiftAction(state, this.reg, itemId, targetNpcId);
    if (res.kind === 'invalid') return false;

    if (res.kind === 'reject') {
      if (res.logKeys.length > 0) {
        this.effects.dispatch([
          { type: 'emitLog', style: 'narrative', keys: res.logKeys },
        ]);
      }
      this.scheduleAutoSave();
      return false;
    }

    if (res.kind === 'condition_failed') {
      if (res.logKeys.length > 0) {
        this.effects.dispatch([
          { type: 'emitLog', style: 'narrative', keys: res.logKeys },
        ]);
      }
      return false;
    }

    const recipientId = res.npcId;
    if (
      itemId === 'item_wrapped_dress_box' &&
      recipientId === 'noah' &&
      state.player.flags.noah_gifted_dress_box !== true
    ) {
      const day = Math.floor(state.time / 1440) + 1;
      const curNoah = state.npcs.noah;
      const curVal = curNoah
        ? typeof curNoah.attitude === 'number'
          ? curNoah.attitude
          : curNoah.affection
        : 0;
      const targetAttitude = Math.max(61, Math.ceil(curVal));
      this.effects.dispatch([
        { type: 'removeItem', itemId, count: 1 },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: ['equipment.gift.gift_box_1', 'equipment.gift.gift_box_2', 'equipment.gift.gift_box_3'],
        },
        { type: 'setFlag', key: 'noah_gifted_dress_box', value: true },
        { type: 'unlockNpcCap', npcId: 'noah', capId: 'cap_friend_60' },
        { type: 'modifyNpcAttitude', npcId: 'noah', set: targetAttitude, source: 'gift_dress_box' },
      ]);
      this.store.mutate((st) => {
        st.noahDressGiftedDay = day;
      });
      this.scheduleAutoSave();
      return true;
    }

    this.effects.dispatch([
      { type: 'removeItem', itemId, count: 1 },
      { type: 'emitLog', style: 'narrative', key: 'equipment.gift.gift_accepted' },
      { type: 'modifyNpcAffection', npcId: recipientId, delta: 2 },
    ]);
    this.scheduleAutoSave();
    return true;
  }

  private togglePartyMember(npcId: string): boolean {
    const state = this.store.getState();
    const info = getPartyCandidateInfo(state, this.reg, npcId);
    if (!info || !info.canToggle) return false;

    const nextInParty = !info.inParty;
    this.store.mutate((s) => {
      const list = new Set(s.partyMembers ?? []);
      if (nextInParty) list.add(npcId);
      else list.delete(npcId);
      s.partyMembers = [...list];
      const rt = s.npcs[npcId];
      if (rt) rt.isCompanion = nextInParty;
    });
    this.simulation.syncPartyBuffs();
    this.bus.emit('NPC_ECO_CHANGED', {});
    this.scheduleAutoSave();
    return true;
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
    if (!next.wallet) {
      next.wallet = createWallet();
      const station = this.reg.nodes.get('prologue_station');
      const passedStation = !['prologue_departure', station.id].includes(next.locationId);
      // 老存档中的车票台词同步为新物价，正文中途的阅读位置仍然保留。
      if (next.locationId === station.id) {
        for (const entry of next.log.filter(e => [
          'prologue.node.prologue_station.p7', 'prologue.node.prologue_station.p8',
        ].includes(e.key))) {
          const text = annotateRichText(this.reg, this.reg.t(entry.key));
          entry.text = text.plainText;
          entry.richText = text.richText;
        }
      }
      const progress = next.storyReading?.nodeId === station.id ? next.storyReading : undefined;
      const cursor = progress ? next.log.findIndex(e => e.id === progress.entryId) : -1;
      for (const cue of station.textEffects ?? []) {
        const index = next.log.findIndex(e => e.key === cue.textKey);
        const entry = next.log[index];
        const seen = passedStation || (next.locationId === station.id && entry && (
          !progress || (cursor >= 0 && (index < cursor || (index === cursor &&
            progress.visibleChars >= entry.text.indexOf(cue.afterText) + cue.afterText.length)))
        ));
        if (!seen) continue;
        const id = storyTextEffectId(station.id, cue.id);
        if (!next.triggeredOnce.includes(id)) next.triggeredOnce.push(id);
        if (cue.id === 'wallet') next.wallet.revealed = true;
        if (cue.id === 'ticket') next.wallet.balance -= TRAIN_FARE;
      }
    }
    if (!next.stats) next.stats = {};
    if (next.stats.luck === undefined) next.stats.luck = 0;
    if (!next.timedObjectives) next.timedObjectives = {};
    const normalized = normalizeContainerLayouts(next);
    next.inventoryStacks = normalized.inventoryStacks;
    next.bagStacks = normalized.bagStacks;
    next.storageSlots = normalized.storageSlots;
    next.storagePositions = normalized.storagePositions;
    next.partyPockets = normalizePartyPockets(next);
    next.stats.load = computeTotalLoad(this.reg, next);
    next.player.luck = getPlayerLuck(this.reg, next);
    ensureAllNpcRuntimes(next.npcs, this.reg.npcs.all());
    restoreCampusState(next);
    restoreStoryMapTravel(next, this.reg);
    restoreStoryMapPreviews(next);
    const practice = next.practice;
    if (practice && (next.combat || !this.reg.nodes.tryGet(next.locationId)?.choices.some(c => c.id === practice.choiceId && c.practice === practice.kind))) {
      delete next.practice;
    }
    const loadedText = this.reg.t('ui.log.loaded');
    next.log = next.log.filter((e) => e.key !== 'ui.log.loaded' && e.text !== loadedText);
    this.store.replace(next);
    this.travel.restore();
    this.simulation.syncLampBuffs();
    refreshNpcDynamic(this);
    this.rng.setState(next.rngState);
    this.bus.emit('LOAD_COMPLETED', { slotId });
    const cur = this.store.getState();
    const entry: LogEntry = {
      id: `${cur.runId}_loaded_${Date.now()}`,
      seq: cur.logSeq,
      style: 'system',
      key: 'ui.log.loaded',
      text: loadedText,
      at: cur.time,
    };
    this.bus.emit('TEXT_RENDER_REQUEST', { entry });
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
