import type { GameEngine } from '../core/GameEngine';
import type { CombatState } from '../core/combat';
import { ARCHETYPE_SPELLS } from '../core/systems/config';
import { regionMetaById, regionMetaByNodeId } from '../core/systems/config';
import type { ExploreChoiceDef } from '../core/systems/config';
import { effectiveSpellMpCost } from '../core/systems/deckEngineV2';
import { analysisLevel } from '../core/systems/npcEco';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import { getItemDisplayName } from '../core/equipment';

const SWAP_OUT_MS = 140;

function hintClass(label: string, tone: string): string {
  if (label === '污染 ↑' || label === '生命 ↓' || label === '耐久 ↓' || label === '鞋子耐久 ↓') return 'is-loss';
  if (label === '可能遇敌' || label === '贴身战斗' || label === '战斗' || label === '负重 ↑' || label === '风险') return 'is-risk';
  if (tone === 'good' || label.includes('↓') && label.startsWith('污染') || label.includes('专属') || label.includes('雾青') || label.includes('诺亚')) return 'is-gain';
  if (label === '时间 ↑') return 'is-time';
  return 'is-time';
}

/**
 * 统一单卡事件舞台（批次重构版）：
 * - 探索、卡内无缝战斗、结算共用同一张 L2 卡片（max-width: 500px，零边框）
 * - 支持全部 12 个探索区（6 室内 + 6 室外）、驻地突发卡、结界征兆与撤离冲散 4 连卡
 * - 主战指令 ≤4 条：普通攻击 + 已装配主动术式（1~2）+ 防御蓄力
 * - 魔物解析 Lv0 隐藏精确血量/破绽与伤害预告，Lv1 开放血量/破绽，Lv2 开放精确伤害
 */
export class SingleCardStage {
  private root: HTMLElement | null = null;
  private lastSig = '';
  private swapTimer: number | null = null;
  private floatTimers: number[] = [];
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private marqueeRaf: number | null = null;
  private onItemClick: ((itemId: string) => void) | null = null;

  constructor(private readonly engine: GameEngine) {
    this.engine.bus.on('COMBAT_FEEDBACK', (p) => this.playFeedback(p));
    this.engine.bus.on('COMBAT_ENDED', () => {
      this.lastSig = '';
    });
    this.engine.bus.on('EXPLORE_CARD_ADVANCED', () => {
      this.lastSig = '';
    });
    this.engine.bus.on('EXPLORE_CARD_RESOLVED', () => {
      this.lastSig = '';
    });
  }

  setItemClickHandler(fn: (itemId: string) => void): void {
    this.onItemClick = fn;
  }

  mount(): void {
    if (this.root?.isConnected) return;
    const el = document.createElement('div');
    el.id = 'single-card-stage';
    el.className = 'sc-stage';
    const decisionZone = document.getElementById('decision-zone');
    if (decisionZone?.parentElement) {
      decisionZone.parentElement.insertBefore(el, decisionZone);
    } else {
      document.querySelector('.center-inner')?.appendChild(el);
    }
    this.root = el;
    this.lastSig = '';
    this.bindKeys();
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
    this.floatTimers.forEach((t) => window.clearTimeout(t));
    this.floatTimers = [];
    this.stopMarquee();
  }

  private stageActive(): boolean {
    const s = this.engine.store.getState();
    const st = s.exploreDeckV2;
    if (st && st.currentCardId) return true;
    if (s.combat) {
      const meta = regionMetaByNodeId(s.locationId);
      return Boolean(meta);
    }
    if (st && st.mode === 'region') return true; // 空卡堆也显示收尾卡
    return false;
  }

  isActive(): boolean {
    return this.stageActive();
  }

  private visibleChoices(): ExploreChoiceDef[] {
    return this.engine.deckEngineV2.visibleChoices();
  }

  private combatCommandOrder(): Array<{ kind: 'attack' | 'defend' | 'spell'; spellId?: string }> {
    const s = this.engine.store.getState();
    const actives = (s.archetypeSlots?.actives ?? ['micro_bolt', '']).filter(Boolean).slice(0, 2);
    const cmds: Array<{ kind: 'attack' | 'defend' | 'spell'; spellId?: string }> = [{ kind: 'attack' }];
    for (const id of actives) {
      if (ARCHETYPE_SPELLS.some((d) => d.id === id && d.kind === 'active')) cmds.push({ kind: 'spell', spellId: id });
    }
    cmds.push({ kind: 'defend' });
    return cmds.slice(0, 4);
  }

  private bindKeys(): void {
    if (this.keyHandler) return;
    this.keyHandler = (ev: KeyboardEvent) => {
      if (!this.root?.isConnected || !this.stageActive()) return;
      // 打开弹窗时不劫持按键
      if (document.querySelector('.modal-backdrop')) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const s = this.engine.store.getState();
      if (s.combat) {
        const cmds = this.combatCommandOrder();
        const idx = ['1', '2', '3', '4'].indexOf(ev.key);
        if (idx >= 0 && cmds[idx]) {
          const c = cmds[idx];
          ev.preventDefault();
          this.runCombatCommand(c.kind, c.spellId);
          return;
        }
        return;
      }
      const st = s.exploreDeckV2;
      if (!st) return;
      if (st.resultText || !st.currentCardId) {
        if (ev.key === ' ' || ev.key === 'Enter') {
          ev.preventDefault();
          this.advanceOrExit();
          return;
        }
        return;
      }
      const choices = this.visibleChoices();
      const idx = ['1', '2', '3', '4'].indexOf(ev.key);
      if (idx >= 0 && choices[idx]) {
        ev.preventDefault();
        this.runChoice(choices[idx].id);
      }
    };
    document.addEventListener('keydown', this.keyHandler);
  }

  private playFeedback(p: { shake?: 'enemy' | 'player'; float?: string }): void {
    if (!this.root) return;
    if (p.shake) {
      const zone = this.root.querySelector(p.shake === 'enemy' ? '.sc-enemy-zone' : '.sc-player-zone');
      if (zone) {
        zone.classList.remove('is-hit');
        void (zone as HTMLElement).offsetWidth;
        zone.classList.add('is-hit');
        window.setTimeout(() => zone.classList.remove('is-hit'), 200);
      }
    }
    if (p.float) {
      const anchor = this.root.querySelector('.sc-enemy-zone');
      if (anchor) {
        const f = document.createElement('span');
        f.className = 'sc-float';
        f.textContent = p.float;
        anchor.appendChild(f);
        this.floatTimers.push(window.setTimeout(() => f.remove(), 580));
      }
    }
  }

  private swapContent(html: string): void {
    const root = this.root;
    if (!root) return;
    const inner = root.querySelector('.sc-card') as HTMLElement | null;
    if (inner && this.lastSig !== '' && inner.innerHTML.length !== html.length + 80) {
      inner.classList.add('is-swap-out');
      if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
      this.swapTimer = window.setTimeout(() => {
        if (!root.isConnected) return;
        root.innerHTML = `<div class="sc-card is-swap-in">${html}</div>`;
        this.bindActions();
      }, SWAP_OUT_MS);
    } else {
      root.innerHTML = `<div class="sc-card">${html}</div>`;
    }
    this.bindActions();
  }

  render(): void {
    if (!this.root) return;
    const active = this.stageActive();
    this.root.hidden = !active;
    if (!active) {
      if (this.root.innerHTML !== '') this.root.innerHTML = '';
      this.lastSig = '';
      return;
    }

    const s = this.engine.store.getState();
    const st = s.exploreDeckV2;
    const reg = this.engine.reg;

    if (s.combat) {
      const html = this.wrapFrame(this.combatCardHtml(s.combat), '遭遇', 100);
      const sig = 'combat:' + s.combat.round + ':' + JSON.stringify([s.combat.hp, s.combat.poise, s.combat.distance, s.combat.intent?.kind, s.combat.intent?.damage, s.stats.hp, s.stats.aether, s.stats.corruption, s.combat.log.length, s.combat.staggered, s.combat.noahSupportCooldown, s.equipment.outerwear?.durability]);
      if (sig !== this.lastSig) {
        this.lastSig = sig;
        this.swapContent(html);
      }
      return;
    }

    const meta = st ? regionMetaById(st.regionId) : undefined;
    const regionName = st?.mode === 'evac'
      ? (st.currentCardId ? (reg.nodes.tryGet(s.locationId)?.titleKey ? reg.t(reg.nodes.get(s.locationId).titleKey) : '撤离途中') : '撤离途中')
      : meta?.name ?? (st?.mode === 'foothold' ? (s.locationId === 'exile_drain_room' ? '旧排水石室 · 临时死角' : '宿舍落脚点') : s.locationId);

    // 卡堆耗尽（region 模式）
    if (st && !st.currentCardId && !st.resultText) {
      const exp = st.regionId ? (s.regionIntel[st.regionId]?.exploration ?? 0) : 100;
      const text = exp >= 100 ? (st.regionId.length % 2 === 0 ? '这里已经没有什么东西了。' : '能翻的地方都已经翻完了。') : '这一趟翻找就到这里吧。能带走的都已经装进包里了。';
      const html = `
        <div class="sc-result-text">${escapeHtml(text)}</div>
        <div class="sc-region-exp">当前区域探索度：${exp}%</div>
        <button type="button" class="sc-continue" data-sc-advance="1">继续<span class="sc-option-key">Space</span></button>
      `;
      const htmlWrap = this.wrapFrame(html, `${regionName} · 翻找完成`, 100, true);
      if (htmlWrap !== this.lastSig) {
        this.lastSig = htmlWrap;
        this.swapContent(htmlWrap);
      }
      return;
    }

    if (!st) {
      this.root.innerHTML = '';
      return;
    }

    const card = this.engine.deckEngineV2.currentCard();
    if (!card) {
      this.root.innerHTML = '';
      return;
    }

    const total = Math.max(st.total, st.done + st.queue.length + (st.resultText ? 0 : 1), 1);
    const progressPct = Math.min(100, Math.round(((st.done + (st.resultText ? 0 : 0)) / total) * 100));
    const leftLabel = st.resultText ? `${regionName} · 结算` : `${regionName} · ${st.done} / ${total}`;

    const inner = s.exploreDeckV2?.resultText ? this.resultCardHtml() : this.eventCardHtml(card.choices);
    const html = this.wrapFrame(inner, leftLabel, progressPct, !st.resultText);

    // 换卡时通过签名比较避免打字机期间每帧全量重绘导致闪烁；动效轻量且立即执行
    const sig = `${leftLabel}|${html.length}|${card.id}|${st.resultText ? 'R' : 'C'}|${s.stats.aether}|${s.inventory.wooden_stick ?? 0}|${s.inventory.mat_cloth ?? 0}|${s.inventory.stone_shard ?? 0}|${s.inventory.warm_milk ?? 0}|${s.playerTraits?.length ?? 0}|${s.exploreDeckV2?.resultItems.join(',') ?? ''}`;
    if (sig !== this.lastSig) {
      this.lastSig = sig;
      this.swapContent(html);
    }
  }

  private wrapFrame(innerHtml: string, leftLabel: string, progressPct: number, canRetreat = true): string {
    const retreatHtml = canRetreat
      ? `<button type="button" class="sc-retreat-btn" data-sc-retreat="1">${this.engine.store.getState().exploreDeckV2?.mode === 'foothold' ? '先休息不理会' : '提前撤离'}</button>`
      : '<span></span>';
    return `
      <div class="sc-eyebrow">
        <span class="sc-eyebrow-left">${escapeHtml(leftLabel)}</span>
        ${retreatHtml}
      </div>
      <div class="sc-progress"><span style="width:${progressPct}%"></span></div>
      ${innerHtml}
    `;
  }

  private eventCardHtml(_visible: ExploreChoiceDef[]): string {
    const st = this.engine.store.getState().exploreDeckV2!;
    const card = this.engine.deckEngineV2.currentCard();
    if (!card) return '';
    const choices = this.visibleChoices();
    const exclusiveIds = new Set<string>();
    const s = this.engine.store.getState();
    // 条件专属解标记：带 condition 且满足条件的选项标记为雾青专属
    for (const c of card.choices) {
      if (c.condition && choices.some((x) => x.id === c.id)) exclusiveIds.add(c.id);
    }
    const rows = choices
      .map((c, idx) => {
        const hints = c.previewTags
          .map((p) => `<span class="sc-hint ${hintClass(p.label, p.tone)}">${escapeHtml(p.label)}</span>`)
          .join('');
        const isExcl = exclusiveIds.has(c.id);
        return `<button type="button" class="sc-option${isExcl ? ' is-exclusive' : ''}" data-sc-choice="${escapeHtml(c.id)}">
          <span class="sc-option-main">
            <span class="sc-option-label">${isExcl ? '<span class="sc-excl-dot"></span>' : ''}${escapeHtml(c.label)}</span>
            ${hints ? `<span class="sc-option-hints">${hints}</span>` : ''}
          </span>
          <span class="sc-option-key">${idx + 1}</span>
        </button>`;
      })
      .join('');
    void s;
    void st;
    return `
      <div class="sc-title">${escapeHtml(card.title)}</div>
      <p class="sc-desc">${escapeHtml(card.body)}</p>
      <div class="sc-options">${rows}</div>
    `;
  }

  private resultCardHtml(): string {
    const st = this.engine.store.getState().exploreDeckV2!;
    const reg = this.engine.reg;
    const itemsHtml = st.resultItems
      .map((id) => {
        const item = reg.items.tryGet(id);
        if (!item) return '';
        const name = escapeHtml(getItemDisplayName(reg, this.engine.store.getState(), id));
        return `<button type="button" class="sc-item-chip" data-sc-item-chip="${escapeHtml(id)}" title="${name}"><span class="sc-marquee-name">${name}</span></button>`;
      })
      .filter(Boolean)
      .join('');
    const notesHtml = st.resultNotes.map((n) => `<div class="sc-result-note">${escapeHtml(n)}</div>`).join('');
    const itemsBlock = itemsHtml ? `<div class="sc-result-items"><span class="sc-result-items-label">获得</span>${itemsHtml}</div>` : '';
    return `
      <div class="sc-result-text">${renderInlineRichHtml(reg, st.resultText!, false)}</div>
      ${itemsBlock}
      ${notesHtml}
      <button type="button" class="sc-continue" data-sc-advance="1">继续<span class="sc-option-key">Space</span></button>
    `;
  }

  private combatCardHtml(c: CombatState): string {
    const s = this.engine.store.getState();
    const entry = s.enemyAnalysis[c.enemyId];
    const lv = analysisLevel(entry);
    const hp = s.stats.hp ?? 100;
    const aether = s.stats.aether ?? 0;
    const pct = Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100));
    const noahCompanion = c.noahSupportCooldown >= 0;
    const coatBroken = s.equipment?.outerwear && s.equipment.outerwear.durability <= 25;

    const hpNumText = lv >= 1 ? `${c.hp} / ${c.maxHp}` : '??';
    const poiseHtml = c.staggered
      ? `<span class="sc-staggered">破防失衡 · 受伤 +30% · 撤退必成</span>`
      : lv === 0
        ? `<span class="sc-tension">破绽：${'◆'.repeat(Math.min(3, Math.ceil(c.maxPoise / 2)))}（未解析）</span>`
        : Array.from({ length: c.maxPoise }).map((_, i) => `<span class="sc-poise-cell${i < c.poise ? ' is-full' : ''}"></span>`).join('');

    const intent = c.intent;
    let intentText = '';
    const intentCls = intent?.kind === 'attack' || intent?.kind === 'charge' ? 'is-danger' : intent?.kind === 'approach' ? 'is-warm' : 'is-cool';
    if (intent) {
      const dmgPart = lv >= 2 || intent.kind === 'approach' || intent.kind === 'staggered' ? ` · 预计 ${intent.damage ?? 0} 伤` : ' · 伤害未明';
      if (intent.kind === 'attack') intentText = `意图 · ${intent.label}${dmgPart}`;
      else if (intent.kind === 'charge') intentText = `意图 · ${intent.label}${dmgPart} · 魔法可打断`;
      else if (intent.kind === 'approach') intentText = `意图 · ${intent.label} · 切换为贴身`;
      else intentText = '破防失衡 · 下回合无法行动';
    }

    const logHtml = c.log.slice(-2)
      .map((line, idx, arr) => `<div class="sc-log-line${idx === arr.length - 1 ? ' is-latest' : ''}">${escapeHtml(line)}</div>`)
      .join('');

    const handId = s.equipment?.hand?.itemId ?? '';
    const knockback = (handId === 'wooden_stick' || handId === 'reinforced_stick' || handId === 'glimmer_staff') && c.distance === 'close';

    const cmdHtml = this.combatCommandOrder().map((cmd) => {
      if (cmd.kind === 'attack') {
        const dmgRange = handId === 'glimmer_staff' ? '17~22 伤' : handId === 'reinforced_stick' ? '14~18 伤' : handId === 'wooden_stick' ? '11~14 伤' : '8~11 伤';
        return `<button type="button" class="sc-cmd" data-sc-cmd="attack">
          <span class="sc-option-main"><span class="sc-option-label">普通攻击${knockback ? '<span class="sc-hint is-safe">击退</span>' : ''}${handId === 'glimmer_staff' ? '<span class="sc-hint is-safe">驱雾</span>' : ''}</span></span>
          <span class="sc-cmd-num">${dmgRange} · 0 耗</span>
        </button>`;
      }
      if (cmd.kind === 'spell' && cmd.spellId) {
        const def = ARCHETYPE_SPELLS.find((d) => d.id === cmd.spellId)!;
        const mpCost = effectiveSpellMpCost(s, def.mpCost);
        const risky = c.distance === 'close' && !c.staggered && cmd.spellId !== 'radiant_ward';
        const interrupt = c.intent?.kind === 'charge' && cmd.spellId === 'micro_bolt';
        const extra = cmd.spellId === 'radiant_ward' ? '护幕减伤 · 清污染' : cmd.spellId === 'dispel_pulse' ? '破绽 -2 · 驱雾' : '破绽 -1 · 驱雾';
        return `<button type="button" class="sc-cmd${interrupt ? ' is-interrupt' : ''}" data-sc-cmd="spell" data-sc-spell="${escapeHtml(cmd.spellId)}" ${aether < mpCost ? 'disabled' : ''}>
          <span class="sc-option-main"><span class="sc-option-label">${escapeHtml(def.name)}${risky ? '<span class="sc-hint is-loss">贴身受反击</span>' : interrupt ? '<span class="sc-hint is-safe">可打断</span>' : ''}</span></span>
          <span class="sc-cmd-num">${extra} · 耗魔 ${mpCost}</span>
        </button>`;
      }
      return `<button type="button" class="sc-cmd" data-sc-cmd="defend">
        <span class="sc-option-main"><span class="sc-option-label">防御蓄力${c.intent?.kind === 'attack' ? '<span class="sc-hint is-safe">架开破绽</span>' : ''}</span></span>
        <span class="sc-cmd-num">减伤 50% · 魔力 +6</span>
      </button>`;
    }).join('');

    const aux = [
      `<button type="button" class="sc-aux-btn" data-sc-aux="item">使用道具</button>`,
      c.staggered
        ? `<button type="button" class="sc-aux-btn is-safe" data-sc-cmd="retreat">安全撤退 · 必成</button>`
        : `<button type="button" class="sc-aux-btn" data-sc-cmd="retreat">尝试撤退</button>`,
      noahCompanion && c.noahSupportCooldown === 0 ? `<button type="button" class="sc-aux-btn is-noah" data-sc-aux="support">诺亚援护</button>` : '',
      noahCompanion && c.intent?.kind === 'charge' ? `<button type="button" class="sc-aux-btn is-noah" data-sc-cover="1">掩护诺亚</button>` : '',
    ].filter(Boolean).join('');

    const subList = noahCompanion && c.noahSupportCooldown === 0
      ? `<div class="sc-support-list is-inline">
          <button type="button" class="sc-option is-exclusive" data-sc-support="mana"><span class="sc-option-main"><span class="sc-option-label">诺亚 · 魔力分流</span></span><span class="sc-cmd-num">魔力 +10</span></button>
          <button type="button" class="sc-option is-exclusive" data-sc-support="distract"><span class="sc-option-main"><span class="sc-option-label">诺亚 · 牵制干扰</span></span><span class="sc-cmd-num">破绽 -1</span></button>
        </div>`
      : '';

    const coatChip = coatBroken ? '<span class="sc-coat-broken">外套破损</span>' : (lv >= 3 ? '<span class="sc-coat-ok">解析 Lv3 · 伤害 +12%</span>' : '');

    return `
      <div class="sc-enemy-zone">
        <div class="sc-enemy-head">
          <span class="sc-trait">${c.fogCreature ? '雾蚀生物' : '敌对生物'}</span>
          <span class="sc-enemy-hpnum">${hpNumText}</span>
        </div>
        <div class="sc-enemy-name">${escapeHtml(this.engine.reg.t(c.nameKey))}</div>
        <div class="sc-hp-track"><span class="sc-hp-ghost" style="width:${pct}%"></span><span class="sc-hp-fill" style="width:${pct}%"></span></div>
        <div class="sc-enemy-sub">
          <span class="sc-poise">${poiseHtml}</span>
          <span class="sc-tension ${c.distance === 'close' ? 'is-close' : ''}">${c.distance === 'far' ? '距离：拉开' : '距离：贴身'} · 雾蚀 ${c.fogCounter}/${c.fogCounterMax}</span>
        </div>
        ${intent ? `<div class="sc-intent ${intentCls}">${escapeHtml(intentText)}</div>` : ''}
      </div>
      <div class="sc-player-zone">
        <div class="sc-log">${logHtml}</div>
        <div class="sc-player-bars-row">
          <span class="sc-pbar-label">生命</span><span class="sc-pbar"><b style="width:${Math.max(0, Math.min(100, hp))}%"></b></span><span class="sc-bar-num">${hp}</span>
          <span class="sc-pbar-label">魔力</span><span class="sc-pbar is-mp"><b style="width:${Math.max(0, Math.min(100, aether))}%"></b></span><span class="sc-bar-num">${aether}</span>
        </div>
        ${coatChip || noahCompanion ? `<div class="sc-status-chips">${coatChip}${noahCompanion ? `<span class="sc-noah-chip">${c.noahSupportCooldown === 0 ? '诺亚同行 · 援护就绪' : `诺亚援护冷却 ${c.noahSupportCooldown} 回合`}</span>` : ''}</div>` : ''}
        <div class="sc-commands">${cmdHtml}</div>
        <div class="sc-aux">${aux}</div>
        ${subList}
      </div>
    `;
  }

  private bindActions(): void {
    const root = this.root;
    if (!root) return;
    root.querySelectorAll<HTMLButtonElement>('[data-sc-choice]').forEach((btn) => {
      btn.addEventListener('click', () => this.runChoice(btn.dataset.scChoice!));
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sc-advance]').forEach((btn) => {
      btn.addEventListener('click', () => this.advanceOrExit());
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sc-retreat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.dispatch({ type: 'EXPLORE_V2_RETREAT' });
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sc-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.runCombatCommand(btn.dataset.scCmd as 'attack' | 'spell' | 'defend' | 'retreat', btn.dataset.scSpell);
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sc-support]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.dispatch({ type: 'COMBAT_SUPPORT', kind: btn.dataset.scSupport as 'mana' | 'distract' });
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelector('[data-sc-cover]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COMBAT_COVER' });
      this.lastSig = '';
      this.render();
    });
    root.querySelector('[data-sc-aux="item"]')?.addEventListener('click', () => this.showItemMenu());
    root.querySelector('[data-sc-aux="support"]')?.addEventListener('click', () => {
      // 援护两个选项列表已平铺在下方，如果折叠则展开
      const box = root.querySelector('.sc-support-list');
      if (box) box.classList.toggle('is-hidden');
    });

    // 物品名 hover 左右往返滚动展示
    root.querySelectorAll<HTMLElement>('.sc-item-chip').forEach((chip) => {
      const nameEl = chip.querySelector<HTMLElement>('.sc-marquee-name');
      if (!nameEl) return;
      chip.addEventListener('mouseenter', () => this.startMarquee(nameEl));
      chip.addEventListener('mouseleave', () => this.stopMarquee());
      chip.addEventListener('focus', () => this.startMarquee(nameEl));
      chip.addEventListener('blur', () => this.stopMarquee());
      chip.addEventListener('click', () => {
        const id = chip.dataset.scItemChip;
        if (id && this.onItemClick) this.onItemClick(id);
      });
    });
  }

  private startMarquee(el: HTMLElement): void {
    this.stopMarquee();
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 1) return;
    let pos = 0;
    let dir = 1;
    let pauseUntil = performance.now() + 250;
    let last = performance.now();
    const step = (now: number) => {
      if (!el.isConnected) {
        this.marqueeRaf = null;
        return;
      }
      const dt = Math.min(50, now - last);
      last = now;
      if (now >= pauseUntil) {
        pos += dir * 36 * (dt / 1000);
        if (pos >= max) { pos = max; dir = -1; pauseUntil = now + 700; }
        else if (pos <= 0) { pos = 0; dir = 1; pauseUntil = now + 700; }
      }
      el.scrollLeft = Math.round(pos);
      this.marqueeRaf = requestAnimationFrame(step);
    };
    this.marqueeRaf = requestAnimationFrame(step);
  }

  private stopMarquee(): void {
    if (this.marqueeRaf !== null) cancelAnimationFrame(this.marqueeRaf);
    this.marqueeRaf = null;
  }

  private runChoice(choiceId: string): void {
    this.engine.dispatch({ type: 'EXPLORE_V2_CHOOSE', choiceId });
    this.lastSig = '';
    this.render();
  }

  private advanceOrExit(): void {
    const st = this.engine.store.getState().exploreDeckV2;
    if (!st) return;
    if (st.resultText) {
      this.engine.dispatch({ type: 'EXPLORE_V2_ADVANCE' });
    } else if (!st.currentCardId) {
      // 卡堆翻完：点击 [ 继续 ] 离开区域返回大厅/落脚点
      const meta = regionMetaById(st.regionId);
      this.engine.dispatch({ type: 'EXPLORE_V2_RETREAT' });
      const s = this.engine.store.getState();
      if (meta?.id !== 'drain_stone_room' && !s.combat) {
        this.engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
      }
    }
    this.lastSig = '';
    this.render();
  }

  private runCombatCommand(kind: 'attack' | 'spell' | 'defend' | 'retreat', spellId?: string): void {
    if (kind === 'spell' && spellId) {
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId });
    } else {
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: kind });
    }
    this.lastSig = '';
    this.render();
  }

  private showItemMenu(): void {
    const s = this.engine.store.getState();
    const reg = this.engine.reg;
    const items = Object.entries(s.inventory)
      .filter(([id, n]) => n > 0 && ((reg.items.tryGet(id)?.useEffects?.length ?? 0) > 0 || id === 'fog_powder'))
      .map(([id, n]) => ({ id, name: reg.t(reg.items.get(id).nameKey), count: n }));
    const root = this.root;
    if (!root) return;
    const existing = root.querySelector('.sc-item-menu');
    if (existing) {
      existing.remove();
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'sc-item-menu';
    menu.innerHTML = items
      .map((it) => `<button type="button" class="sc-option" data-sc-use-item="${escapeHtml(it.id)}"><span class="sc-option-main"><span class="sc-option-label">${escapeHtml(it.name)}</span></span><span class="sc-cmd-num">×${it.count}</span></button>`)
      .join('');
    root.querySelector('.sc-player-zone')?.appendChild(menu);
    menu.querySelectorAll<HTMLButtonElement>('[data-sc-use-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'item', itemId: btn.dataset.scUseItem! });
        this.lastSig = '';
        this.render();
      });
    });
  }
}
