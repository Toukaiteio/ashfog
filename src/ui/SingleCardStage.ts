import type { GameEngine } from '../core/GameEngine';
import { COAT_BROKEN_THRESHOLD, STAGGER_DAMAGE_BONUS, type CombatState, type CombatPresentationStep } from '../core/combat';
import { combatPlaybackStatus, combatSummaryHtml } from './CombatPlayback';
import type { CombatPlayback } from './CombatPlayback';
import type { Command } from '../core/types';
import { ARCHETYPE_SPELLS } from '../core/systems/config';
import { regionMetaById, regionMetaByNodeId } from '../core/systems/config';
import type { ExploreCardDefV2, ExploreChoiceDef } from '../core/systems/config';
import type { ExploreDeckStateV2 } from '../core/systems/deckEngineV2';
import { effectiveSpellMpCost, weightRatio } from '../core/systems/deckEngineV2';
import { analysisLevel } from '../core/systems/npcEco';
import { CHOICE_NEXT_SHARDS_SVG } from './icons';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import { getItemDisplayName } from '../core/equipment';
import { getPartyManaCostMultiplier } from '../core/party';

const SWAP_OUT_MS = 140;
const REGION_STAT_ORDER = ['hp', 'aether', 'corruption', 'hunger', 'thirst', 'nutrition', 'outerwear'] as const;
const COMBAT_STATS = ['hp', 'aether'] as const;

type CombatStat = typeof COMBAT_STATS[number];
type CombatCommand = Extract<Command, { type: 'COMBAT_ACTION' | 'COMBAT_SUPPORT' | 'COMBAT_COVER' }>;
type CombatMenu = 'item' | 'support';
type CombatTag = { text: string; tone?: 'gain' | 'loss' | 'mana' };

interface CombatRow {
  command: CombatCommand;
  label: string;
  tags: CombatTag[];
  disabled?: boolean;
}

interface CombatActionFeedback {
  enemyHit: boolean;
  cues: Set<string>;
  stats: Array<{ stat: CombatStat; delta: number }>;
}

function afterChoicePress(btn: HTMLButtonElement, submit: () => void): void {
  const press = btn.getAnimations?.().find((a) => 'animationName' in a && a.animationName === 'choice-press');
  if (press) void press.finished.then(submit, submit);
  else submit();
}

function setText(el: Element | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

function regionHintClass(label: string, tone: string): string {
  if (label === '污染 ↑' || label === '生命 ↓' || label === '耐久 ↓' || label === '鞋子耐久 ↓') return 'meta-danger';
  if (label === '可能遇敌' || label === '贴身战斗' || label === '战斗' || label === '负重 ↑' || label === '风险') return 'meta-warn';
  if (tone === 'good' || (label.includes('↓') && label.startsWith('污染')) || label.includes('专属') || label.includes('雾青') || label.includes('诺亚')) return 'sc-meta-good';
  return 'meta-neutral';
}

function unsignedNumber(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  if (Number.isInteger(rounded)) return String(Math.abs(rounded));
  return String(Math.abs(rounded)).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function signedNumber(value: number): string {
  return `${value > 0 ? '+' : '−'}${unsignedNumber(value)}`;
}

function hintClass(label: string, tone: string): string {
  if (label === '污染 ↑' || label === '生命 ↓' || label === '耐久 ↓' || label === '鞋子耐久 ↓') return 'is-loss';
  if (label === '可能遇敌' || label === '贴身战斗' || label === '战斗' || label === '负重 ↑' || label === '风险') return 'is-risk';
  if (tone === 'good' || label.includes('↓') && label.startsWith('污染') || label.includes('专属') || label.includes('雾青') || label.includes('诺亚')) return 'is-gain';
  if (label === '时间 ↑') return 'is-time';
  return 'is-time';
}

/**
 * 统一单卡事件舞台：
 * - 区域探索和遭遇战直接铺进中栏；驻地与撤离剧情卡沿用紧凑舞台
 * - 支持全部 12 个探索区（6 室内 + 6 室外）、驻地突发卡、结界征兆与撤离冲散 4 连卡
 * - 主战指令 ≤4 条：普通攻击 + 已装配主动术式（1~2）+ 防御蓄力
 * - 魔物解析 Lv0 隐藏精确血量/破绽与伤害预告，Lv1 开放血量/破绽，Lv2 开放精确伤害
 */
export class SingleCardStage {
  private root: HTMLElement | null = null;
  private lastSig = '';
  private lastRegionTopSig = '';
  private lastRegionBodySig = '';
  private swapTimer: number | null = null;
  private combatMenu: CombatMenu | null = null;
  private pressedCombatButton: HTMLButtonElement | null = null;
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private outsideTipHandler: ((ev: PointerEvent) => void) | null = null;
  private marqueeRaf: number | null = null;
  private onItemClick: ((itemId: string, anchor: HTMLElement) => void) | null = null;

  private readonly unsubBus: Array<() => void> = [];

  constructor(
    private readonly engine: GameEngine,
    private readonly playback: CombatPlayback,
    private readonly openCraft?: () => void,
  ) {}

  setItemClickHandler(fn: (itemId: string, anchor: HTMLElement) => void): void {
    this.onItemClick = fn;
  }

  mount(): void {
    if (this.root?.isConnected) return;
    // 返回标题后旧节点会脱离 DOM；重新挂载前清掉旧事件订阅，避免重复播放。
    this.unmount();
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
    if (this.outsideTipHandler) document.removeEventListener('pointerdown', this.outsideTipHandler, true);
    this.outsideTipHandler = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest('.sc-item-chip, .sc-region-item')) this.hideItemTooltip();
    };
    document.addEventListener('pointerdown', this.outsideTipHandler, true);
    const invalidate = () => { this.lastSig = ''; };
    this.unsubBus.push(
      this.playback.subscribe((step) => {
        this.render();
        if (step) this.playStepFeedback(step);
        else if (!this.playback.sequence) {
          this.root?.querySelectorAll('.sc-floats').forEach((el) => el.replaceChildren());
          this.root?.querySelectorAll('.is-hit').forEach((el) => el.classList.remove('is-hit'));
        }
      }),
      this.engine.bus.on('COMBAT_ENDED', invalidate),
      this.engine.bus.on('EXPLORE_CARD_ADVANCED', invalidate),
      this.engine.bus.on('EXPLORE_CARD_RESOLVED', invalidate),
    );
  }

  unmount(): void {
    for (const unsub of this.unsubBus.splice(0)) unsub();
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
    this.lastRegionTopSig = '';
    this.lastRegionBodySig = '';
    this.hideItemTooltip();
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (this.outsideTipHandler) {
      document.removeEventListener('pointerdown', this.outsideTipHandler, true);
      this.outsideTipHandler = null;
    }
    if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
    this.combatMenu = null;
    this.pressedCombatButton = null;
    this.playback.release();
    this.stopMarquee();
  }

  private stageActive(): boolean {
    const s = this.playback.getState();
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
    const s = this.playback.getState();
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
      const s = this.playback.getState();
      if (s.combat) {
        if (this.root.closest('[hidden]') || target?.isContentEditable || target?.closest('select')) return;
        const numberKey = /^[1-9]$/.test(ev.key);
        const activate = ev.key === ' ' || ev.key === 'Enter';
        const closeMenu = ev.key === 'Escape' && this.combatMenu;
        if (!numberKey && !activate && !closeMenu) return;
        if (activate && (!(target instanceof HTMLButtonElement) || !this.root.contains(target))) return;
        ev.stopPropagation();
        if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        ev.preventDefault();
        if (ev.repeat || this.pressedCombatButton || this.playback.busy) return;
        if (closeMenu) {
          const toggle = this.root.querySelector<HTMLButtonElement>('[data-sc-aux][aria-expanded="true"]');
          toggle?.click();
          toggle?.focus();
        } else if (numberKey) {
          this.root.querySelectorAll<HTMLButtonElement>('.sc-commands .sc-cmd')[Number(ev.key) - 1]?.click();
        } else if (target instanceof HTMLButtonElement) {
          target.click();
        }
        return;
      }
      const st = s.exploreDeckV2;
      if (!st) return;
      if (st.mode === 'region') {
        if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
        const numberKey = /^[1-4]$/.test(ev.key);
        const activate = ev.key === ' ' || ev.key === 'Enter';
        if (!numberKey && !activate) return;
        if (activate && target instanceof HTMLButtonElement && !this.root.contains(target)) return;
        // 同一按键不再传给底层对话，长按也不跨过结算页。
        ev.stopPropagation();
        ev.preventDefault();
        if (ev.repeat) return;
        if (numberKey) {
          this.root.querySelectorAll<HTMLButtonElement>('.sc-region-choice')[Number(ev.key) - 1]?.click();
        } else if (target instanceof HTMLButtonElement) {
          target.click();
        } else {
          this.root.querySelector<HTMLButtonElement>('[data-sc-advance]')?.click();
        }
        return;
      }
      if (st.resultText || !st.currentCardId) {
        if (ev.key === ' ' || ev.key === 'Enter') {
          const insideButton = target instanceof HTMLButtonElement && this.root.contains(target);
          if (insideButton) {
            const item = target.closest<HTMLElement>('[data-sc-item-chip]');
            if (item) {
              if (ev.key === ' ') {
                ev.preventDefault();
                item.click();
              }
              return;
            }
            ev.preventDefault();
            this.advanceOrExit();
            return;
          }
          if (target instanceof HTMLButtonElement) return;
          ev.preventDefault();
          this.advanceOrExit();
          return;
        }
        return;
      }
      if (ev.key === ' ' || ev.key === 'Enter') {
        if (target instanceof HTMLButtonElement && this.root.contains(target)) {
          ev.preventDefault();
          target.click();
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

  private playStepFeedback(step: CombatPresentationStep): void {
    const feedback: CombatActionFeedback = { enemyHit: false, cues: new Set(), stats: [] };
    const level = analysisLevel(this.playback.getState().enemyAnalysis[step.after.combat.enemyId]);
    for (const cue of step.feedback) {
      if (cue.shake === 'enemy') feedback.enemyHit = true;
      if (cue.shake === 'enemy' && cue.float && !/^[-−+]?\d/.test(cue.float) && (level >= 1 || !/\d/.test(cue.float))) feedback.cues.add(cue.float);
    }
    for (const stat of COMBAT_STATS) {
      const delta = (step.after.stats[stat] ?? 0) - (step.before.stats[stat] ?? 0);
      if (delta) feedback.stats.push({ stat, delta });
    }
    this.playFeedback(feedback, step.before.combat.hp - step.after.combat.hp);
  }

  private playFeedback(feedback: CombatActionFeedback, enemyLoss: number): void {
    const shell = this.root?.querySelector<HTMLElement>('.sc-combat-shell');
    if (!shell || document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const hit = (zone: HTMLElement, delay: number) => {
      zone.style.setProperty('--hit-delay', `${delay}ms`);
      zone.classList.remove('is-hit');
      void zone.offsetWidth;
      zone.classList.add('is-hit');
    };
    const float = (zone: HTMLElement, text: string, tone: string, delay: number) => {
      const el = document.createElement('span');
      el.className = `sc-float is-${tone}`;
      el.textContent = text;
      el.style.animationDelay = `${delay}ms`;
      zone.querySelector('.sc-floats')!.appendChild(el);
      el.addEventListener('animationend', () => el.remove(), { once: true });
      el.addEventListener('animationcancel', () => el.remove(), { once: true });
    };
    const enemy = shell.querySelector<HTMLElement>('.sc-enemy-vitals')!;
    if (feedback.enemyHit || enemyLoss > 0) hit(enemy, 0);
    if (enemyLoss > 0) float(enemy, signedNumber(-enemyLoss), 'loss', 0);
    if (feedback.cues.size) float(enemy, [...feedback.cues].join(' · '), 'cue', enemyLoss > 0 ? 90 : 0);
    let hpDelay = feedback.enemyHit ? 100 : 0;
    for (const { stat, delta } of feedback.stats) {
      const zone = shell.querySelector<HTMLElement>(`[data-sc-stat="${stat}"]`)!;
      const delay = stat === 'hp' ? hpDelay : 0;
      if (stat === 'hp' && delta < 0) hit(zone, delay);
      float(zone, signedNumber(delta), stat === 'aether' ? 'mana' : delta > 0 ? 'gain' : 'loss', delay);
      if (stat === 'hp') hpDelay += 110;
    }
  }

  private swapContent(html: string): void {
    const root = this.root;
    if (!root) return;
    this.hideItemTooltip();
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
    // 多次同步状态更新仍呈现同一快照，只由共享播放器推进阶段。
    if (!this.root) return;
    const active = this.stageActive();
    const s = this.playback.getState();
    this.root.hidden = !active;
    if (!s.combat && this.root.classList.contains('is-combat')) {
      this.root.classList.remove('is-combat');
      this.root.replaceChildren();
      this.combatMenu = null;
      this.pressedCombatButton = null;
      this.lastSig = '';
    }
    if (!active) {
      if (this.root.innerHTML !== '') this.root.innerHTML = '';
      this.root.classList.remove('is-region');
      this.lastSig = '';
      this.lastRegionTopSig = '';
      this.lastRegionBodySig = '';
      this.hideItemTooltip();
      return;
    }

    const st = s.exploreDeckV2;
    const reg = this.engine.reg;
    const regionMode = Boolean(!s.combat && st && st.mode === 'region');
    const hadRegion = this.root.classList.contains('is-region');
    this.root.classList.toggle('is-region', regionMode);
    if (!regionMode) {
      if (hadRegion || this.root.querySelector('.sc-region-shell')) {
        if (this.root.querySelector('.sc-region-shell')) this.root.innerHTML = '';
        this.lastSig = '';
        this.hideItemTooltip();
      }
      this.lastRegionTopSig = '';
      this.lastRegionBodySig = '';
    }

    if (s.combat) {
      this.renderCombat(this.root, s.combat);
      return;
    }

    if (regionMode && st) {
      this.renderRegion(st);
      return;
    }

    const meta = st ? regionMetaById(st.regionId) : undefined;
    const regionName = st?.mode === 'evac'
      ? (st.currentCardId ? (reg.nodes.tryGet(s.locationId)?.titleKey ? reg.t(reg.nodes.get(s.locationId).titleKey) : '撤离途中') : '撤离途中')
      : meta?.name ?? (st?.mode === 'foothold' ? (s.locationId === 'exile_drain_room' ? '旧排水石室 · 临时死角' : '宿舍落脚点') : s.locationId);

    // 卡堆耗尽（非区域模式）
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

  private regionTotal(st: ExploreDeckStateV2): number {
    const pending = !st.resultText && st.currentCardId ? 1 : 0;
    return Math.max(st.total, st.done + st.queue.length + pending, st.done, 1);
  }

  private regionExp(st: ExploreDeckStateV2): number {
    const raw = st.regionId ? (this.playback.getState().regionIntel[st.regionId]?.exploration ?? 0) : 0;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  private hideItemTooltip(): void {
    const tip = document.getElementById('pack-tooltip');
    if (tip) tip.hidden = true;
  }

  private renderRegion(st: ExploreDeckStateV2): void {
    const root = this.root;
    if (!root) return;
    // 战斗退场时，旧舞台的延迟换卡不能再覆盖区域结算。
    if (this.swapTimer !== null) {
      window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
    let top = root.querySelector<HTMLElement>('.sc-region-top');
    if (!top) {
      this.hideItemTooltip();
      root.innerHTML = this.regionShellHtml();
      top = root.querySelector<HTMLElement>('.sc-region-top')!;
      this.bindActions(top);
      this.lastRegionTopSig = '';
      this.lastRegionBodySig = '';
    } else if (st.actionStart && !st.resultText) {
      // 一次行动会先后更新背包、探索度和结果，不用中间值重新展示选项。
      return;
    }

    const isResult = Boolean(st.resultText);
    const isFinish = !isResult && !st.currentCardId;
    const exp = this.regionExp(st);
    this.updateRegionTop(top, st, exp, !isFinish && !isResult);

    const card = this.engine.deckEngineV2.currentCard();
    const title = isFinish ? this.engine.reg.t('explore.deck.finished') : card?.title ?? '';
    const bodyHtml = isFinish
      ? this.regionFinishHtml(st, exp)
      : isResult
        ? this.regionResultHtml(st, card)
        : card ? this.regionEventHtml(card) : '';
    const sig = `${st.currentCardId}|${title}|${bodyHtml}`;
    if (this.lastRegionBodySig === sig) return;
    this.lastRegionBodySig = sig;
    this.hideItemTooltip();
    const body = root.querySelector<HTMLElement>('.sc-region-body')!;
    body.classList.toggle('is-result', isResult);
    body.classList.toggle('is-finish', isFinish);
    const heading = body.querySelector<HTMLElement>('.sc-region-title')!;
    if (heading.textContent !== title) heading.textContent = title;
    const content = body.querySelector<HTMLElement>('.sc-region-content')!;
    content.innerHTML = bodyHtml;
    this.bindActions(content);
  }

  private regionShellHtml(): string {
    const reg = this.engine.reg;
    const run = escapeHtml(reg.t('explore.deck.run'));
    return `<div class="sc-region-shell">
      <div class="sc-region-top">
        <div class="sc-region-run">
          <span class="sc-region-runlabel">${run}</span>
          <span class="sc-region-count"></span>
          <span class="sc-region-segments" role="progressbar" aria-label="${run}" aria-valuemin="0"></span>
        </div>
        <div class="sc-region-meta">
          <span class="sc-region-exp-inline"><span class="sc-region-exp-label">${escapeHtml(reg.t('explore.deck.region_progress'))}</span><span class="sc-region-exp-val"></span></span>
          <button type="button" class="sc-retreat-btn sc-region-retreat" data-sc-retreat="1">${escapeHtml(reg.t('explore.deck.retreat'))}</button>
        </div>
      </div>
      <div class="sc-region-body">
        <h2 class="sc-region-title"></h2>
        <div class="sc-region-content"></div>
      </div>
    </div>`;
  }

  private updateRegionTop(top: HTMLElement, st: ExploreDeckStateV2, exp: number, canRetreat: boolean): void {
    const total = this.regionTotal(st);
    const done = Math.min(st.done, total);
    const sig = `${done}/${total}|${exp}|${canRetreat}`;
    if (this.lastRegionTopSig === sig) return;
    this.lastRegionTopSig = sig;
    top.querySelector<HTMLElement>('.sc-region-count')!.textContent = `${done} / ${total}`;
    top.querySelector<HTMLElement>('.sc-region-exp-val')!.textContent = `${exp}%`;
    top.querySelector<HTMLButtonElement>('.sc-region-retreat')!.disabled = !canRetreat;

    // 保留每一段，让当前段原位变为已完成；只有插入或移除事件才增减节点。
    const bar = top.querySelector<HTMLElement>('.sc-region-segments')!;
    bar.setAttribute('aria-valuemax', String(total));
    bar.setAttribute('aria-valuenow', String(done));
    while (bar.childElementCount > total) bar.lastElementChild!.remove();
    if (bar.childElementCount < total) {
      bar.insertAdjacentHTML('beforeend', '<span class="sc-region-segment" aria-hidden="true"></span>'.repeat(total - bar.childElementCount));
    }
    Array.from(bar.children).forEach((segment, idx) => {
      segment.classList.toggle('is-done', idx < done);
      segment.classList.toggle('is-current', idx === done && canRetreat);
    });
  }

  private regionEventHtml(card: ExploreCardDefV2): string {
    const rows = this.visibleChoices()
      .map((c, idx) => {
        const hints = c.previewTags
          .map((p) => `<span class="choice-meta ${regionHintClass(p.label, p.tone)}">${escapeHtml(p.label)}</span>`)
          .join('');
        return `<button type="button" class="choice-row sc-region-choice" data-sc-choice="${escapeHtml(c.id)}" style="--opt-delay:${idx * 45}ms">
          <span class="choice-sweep" aria-hidden="true"></span>
          <span class="choice-main"><span class="choice-label">${escapeHtml(c.label)}</span></span>
          ${hints ? `<span class="choice-tags">${hints}</span>` : ''}
        </button>`;
      })
      .join('');
    return `
      <p class="sc-region-desc">${escapeHtml(card.body)}</p>
      <div class="choice-stream sc-region-options is-revealed">${rows}</div>
    `;
  }

  private regionContinueButton(label: string): string {
    return `<button type="button" class="choice-row sc-region-continue" data-sc-advance="1" aria-keyshortcuts="Space Enter">
      <span class="choice-sweep" aria-hidden="true"></span>
      <span class="choice-main"><span class="choice-label">${escapeHtml(label)}</span></span>
      <span class="choice-next" aria-hidden="true">${CHOICE_NEXT_SHARDS_SVG}</span>
    </button>`;
  }

  private regionResultHtml(st: ExploreDeckStateV2, card: ExploreCardDefV2 | null): string {
    const reg = this.engine.reg;
    const result = st.actionResult;
    const choiceLabel = result && card ? card.choices.find((c) => c.id === result.choiceId)?.label : undefined;
    const minutes = Math.round(result?.minutes ?? 0);
    const elapsed = minutes > 0
      ? `<span class="sc-region-time">${choiceLabel ? '· ' : ''}${escapeHtml(reg.t('explore.deck.elapsed', { minutes }))}</span>`
      : '';
    const actionLine = choiceLabel || elapsed
      ? `<div class="sc-region-action">${choiceLabel ? `<span>${escapeHtml(choiceLabel)}</span>` : ''}${elapsed}</div>`
      : '';
    const textHtml = st.resultText ? `<p class="sc-region-desc sc-region-result-text">${renderInlineRichHtml(reg, st.resultText, false)}</p>` : '';
    const notesHtml = st.resultNotes.map((n) => `<div class="sc-region-note">${escapeHtml(n)}</div>`).join('');
    const lightenHtml = weightRatio(this.playback.getState()) >= 0.85
      ? `<button type="button" class="sc-aux-btn sc-region-lighten" data-sc-open-craft="1">${escapeHtml(reg.t('explore.deck.lighten'))}</button>`
      : '';
    return `${actionLine}${textHtml}${this.regionChangesHtml(st)}${notesHtml}${lightenHtml}${this.regionContinueButton(reg.t('explore.deck.next_event'))}`;
  }

  private regionChangeRow(label: string, values: string): string {
    if (!values) return '';
    return `<div class="sc-region-change-row"><span class="sc-region-change-label">${escapeHtml(label)}</span><div class="sc-region-change-values">${values}</div></div>`;
  }

  private regionChangesHtml(st: ExploreDeckStateV2): string {
    const reg = this.engine.reg;
    const state = this.playback.getState();
    const result = st.actionResult;
    const gains: string[] = [];
    const costs: string[] = [];
    const stats: string[] = [];
    // 保留事件的物品顺序，补上被动和里程碑的实际变动。没有快照时只显示物品名。
    const itemIds = new Set([...st.resultItems, ...Object.keys(result?.itemChanges ?? {})]);
    for (const id of itemIds) {
      const delta = result ? (result.itemChanges[id] ?? 0) : null;
      if (delta === 0) continue;
      const name = getItemDisplayName(reg, state, id);
      const spent = delta !== null && delta < 0;
      const count = delta === null ? '' : `<span class="sc-region-item-count">${spent ? '−' : '×'}${unsignedNumber(delta)}</span>`;
      const item = `<button type="button" class="sc-region-item${spent ? ' is-loss' : ''}" data-sc-item-chip="${escapeHtml(id)}"><span class="sc-region-item-name">${escapeHtml(name)}</span>${count}</button>`;
      (spent ? costs : gains).push(item);
    }

    for (const id of REGION_STAT_ORDER) {
      const delta = result?.statChanges[id];
      if (!delta) continue;
      const beneficial = id === 'corruption' ? delta < 0 : delta > 0;
      const def = reg.stats.tryGet(id);
      const label = id === 'outerwear' ? reg.t('explore.deck.coat_durability') : def ? reg.t(def.shortKey) : id;
      stats.push(`<span class="sc-region-stat ${beneficial ? 'is-gain' : 'is-loss'}"><span>${escapeHtml(label)}</span><span>${signedNumber(delta)}</span></span>`);
    }
    const progress = result && result.explorationAfter !== result.explorationBefore
      ? `<span class="sc-region-exp-before">${Math.round(result.explorationBefore)}%</span><span class="sc-region-exp-arrow" aria-hidden="true">→</span><span class="sc-region-exp-after">${Math.round(result.explorationAfter)}%</span>`
      : '';
    const rows = [
      this.regionChangeRow(reg.t('explore.deck.gained'), gains.join('')),
      this.regionChangeRow(reg.t('explore.deck.spent'), costs.join('')),
      this.regionChangeRow(reg.t('explore.deck.stat_changes'), stats.join('')),
      this.regionChangeRow(reg.t('explore.deck.region_progress'), progress),
    ].join('');
    return rows ? `<div class="sc-region-changes">${rows}</div>` : '';
  }

  private regionFinishHtml(st: ExploreDeckStateV2, exp: number): string {
    const reg = this.engine.reg;
    const text = exp >= 100
      ? reg.t(st.regionId.length % 2 === 0 ? 'explore.deck.end_even' : 'explore.deck.end_odd')
      : reg.t('explore.deck.end_run');
    return `<p class="sc-region-desc">${escapeHtml(text)}</p>
      <div class="sc-region-changes">
        ${this.regionChangeRow(reg.t('explore.deck.region_progress'), `<span class="sc-region-exp-after">${exp}%</span>`)}
      </div>
      ${this.regionContinueButton(reg.t('explore.deck.continue_btn'))}`;
  }

  private wrapFrame(innerHtml: string, leftLabel: string, progressPct: number, canRetreat = true): string {
    const retreatHtml = canRetreat
      ? `<button type="button" class="sc-retreat-btn" data-sc-retreat="1">${this.playback.getState().exploreDeckV2?.mode === 'foothold' ? '先休息不理会' : '提前撤离'}</button>`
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
    const st = this.playback.getState().exploreDeckV2!;
    const card = this.engine.deckEngineV2.currentCard();
    if (!card) return '';
    const choices = this.visibleChoices();
    const exclusiveIds = new Set<string>();
    const s = this.playback.getState();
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
            <span class="sc-option-label">${escapeHtml(c.label)}</span>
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
    const st = this.playback.getState().exploreDeckV2!;
    const reg = this.engine.reg;
    const itemsHtml = st.resultItems
      .map((id) => {
        const item = reg.items.tryGet(id);
        if (!item) return '';
        const name = escapeHtml(getItemDisplayName(reg, this.playback.getState(), id));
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

  private combatText(key: string, params?: Record<string, string | number>): string {
    return this.engine.reg.t(`explore.combat.${key}`, params);
  }

  private combatShellHtml(c: CombatState): string {
    const reg = this.engine.reg;
    const track = '<span class="sc-hp-track" aria-hidden="true"><span class="sc-hp-ghost"></span><span class="sc-hp-fill"></span></span>';
    const floats = '<span class="sc-floats" aria-hidden="true"></span>';
    const bars = COMBAT_STATS.map((id) => `
      <div class="sc-combat-stat" data-sc-stat="${id}">
        <span>${escapeHtml(reg.t(reg.stats.get(id).shortKey))}</span>${track}<span class="sc-bar-num"></span>${floats}
      </div>`).join('');
    return `
      <div class="sc-combat-shell">
        <div class="sc-enemy-zone">
          <div class="sc-enemy-vitals">
            <div class="sc-enemy-head">
              <h3 class="sc-enemy-name">${escapeHtml(reg.t(c.nameKey))}</h3>
              <span class="sc-trait">${escapeHtml(this.combatText(c.fogCreature ? 'trait_fog' : 'enemy_trait'))}</span>
              <span class="sc-enemy-hpnum"></span>
            </div>
            ${track}${floats}
          </div>
          <div class="sc-enemy-sub">
            <span class="sc-poise">${escapeHtml(this.combatText('poise_label'))}<span class="sc-poise-cells"></span></span>
            <span class="sc-distance"></span><span class="sc-fog-count"></span>
          </div>
          <div class="sc-intent" aria-live="polite"></div>
        </div>
        <div class="combat-playback-status" role="status" aria-live="polite"></div>
        <div class="sc-log" role="log" tabindex="0"></div>
        <div class="sc-round-summary" tabindex="0"></div>
        <div class="sc-player-zone">
          <div class="sc-combat-bars">${bars}</div>
          <div class="sc-combat-status">
            <span class="sc-coat-warning"></span><span class="sc-analysis"></span><span class="sc-companion"></span>
          </div>
          <div class="choice-stream sc-commands is-revealed"></div>
          <div class="sc-aux">
            <button type="button" class="sc-aux-btn" data-sc-aux="item" aria-controls="sc-combat-menu">${escapeHtml(this.combatText('aux_item'))}</button>
            <button type="button" class="sc-aux-btn is-noah" data-sc-aux="support" aria-controls="sc-combat-menu">${escapeHtml(this.combatText('noah_support'))}</button>
            <button type="button" class="sc-aux-btn is-noah" data-sc-cover>${escapeHtml(this.combatText('noah_cover'))}</button>
            <button type="button" class="sc-aux-btn" data-sc-cmd="retreat"></button>
          </div>
          <div class="choice-stream sc-combat-menu" id="sc-combat-menu" hidden></div>
        </div>
      </div>`;
  }

  private renderCombat(root: HTMLElement, c: CombatState): void {
    const s = this.playback.getState();
    const lv = analysisLevel(s.enemyAnalysis[c.enemyId]);
    const encounter = `${s.runId}:${c.enemyId}`;
    let shell = root.querySelector<HTMLElement>('.sc-combat-shell');
    if (!shell || shell.dataset.encounter !== encounter) {
      if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
      this.hideItemTooltip();
      this.combatMenu = null;
      root.classList.add('is-combat');
      root.innerHTML = this.combatShellHtml(c);
      shell = root.querySelector<HTMLElement>('.sc-combat-shell')!;
      shell.dataset.encounter = encounter;
      this.bindCombatActions(shell);
    }

    shell.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => { btn.disabled = false; });
    // 血条和浮字的锚点贯穿整场战斗，不随回合替换。
    const meter = (zone: HTMLElement, value: number, max: number) => {
      const ratio = Math.max(0, Math.min(1, value / max));
      const track = zone.querySelector<HTMLElement>('.sc-hp-track')!;
      const previous = track.style.getPropertyValue('--sc-fill');
      if (previous === String(ratio)) return;
      track.classList.toggle('is-restoring', ratio > Number(previous));
      track.style.setProperty('--sc-fill', String(ratio));
    };
    setText(shell.querySelector('.sc-enemy-hpnum'), lv >= 1 ? `${c.hp} / ${c.maxHp}` : '??');
    meter(shell.querySelector<HTMLElement>('.sc-enemy-vitals')!, c.hp, c.maxHp);
    for (const id of COMBAT_STATS) {
      const zone = shell.querySelector<HTMLElement>(`[data-sc-stat="${id}"]`)!;
      const value = s.stats[id] ?? 0;
      setText(zone.querySelector('.sc-bar-num'), unsignedNumber(value));
      meter(zone, value, this.engine.reg.stats.get(id).max);
    }
    this.updateCombatIntent(shell, c, lv);
    shell.setAttribute('aria-busy', String(this.playback.busy));
    setText(shell.querySelector('.combat-playback-status'), combatPlaybackStatus(this.engine, this.playback));
    const log = shell.querySelector<HTMLElement>('.sc-log')!;
    const steps = this.playback.sequence?.before.combat.enemyId === c.enemyId ? this.playback.steps : [];
    const lines = steps.length ? steps.flatMap((step) => step.logs) : c.log;
    if (log.dataset.round !== String(c.round) || lines.length !== log.childElementCount || lines.some((line, i) => log.children[i]?.textContent !== line)) {
      const following = log.scrollHeight - log.clientHeight - log.scrollTop < 8;
      log.dataset.round = String(c.round);
      log.innerHTML = lines.map((line) => `<div class="sc-log-line">${escapeHtml(line)}</div>`).join('');
      if (following) log.scrollTop = log.scrollHeight;
    }
    const summary = shell.querySelector<HTMLElement>('.sc-round-summary')!;
    const summaryHtml = combatSummaryHtml(this.engine, this.playback);
    if (summary.innerHTML !== summaryHtml) summary.innerHTML = summaryHtml;
    const coat = s.equipment.outerwear;
    setText(shell.querySelector('.sc-coat-warning'), coat && coat.durability <= COAT_BROKEN_THRESHOLD ? this.combatText('coat_inactive') : '');
    setText(shell.querySelector('.sc-analysis'), lv >= 3 ? this.combatText('analysis_bonus') : '');
    const cooldown = c.noahSupportCooldown;
    const controls = this.playback.busy ? (this.playback.sequence?.before.combat ?? c) : c;
    setText(shell.querySelector('.sc-companion'), cooldown < 0 ? '' : cooldown === 0
      ? this.combatText('noah_ready') : this.combatText('noah_cooldown', { rounds: cooldown }));
    this.updateCombatRows(shell.querySelector<HTMLElement>('.sc-commands')!, this.combatRows(c, lv), true);
    const retreat = shell.querySelector<HTMLButtonElement>('[data-sc-cmd="retreat"]')!;
    setText(retreat, this.combatText(c.staggered ? 'retreat_safe' : 'retreat_normal'));
    retreat.classList.toggle('is-safe', c.staggered);
    shell.querySelector<HTMLButtonElement>('[data-sc-aux="support"]')!.hidden = controls.noahSupportCooldown !== 0;
    const cover = shell.querySelector<HTMLButtonElement>('[data-sc-cover]')!;
    cover.hidden = controls.noahSupportCooldown < 0 || controls.intent?.kind !== 'charge';
    cover.disabled = c.defending;
    if (cooldown !== 0 && this.combatMenu === 'support') this.combatMenu = null;
    this.updateCombatMenu(shell);
    if (this.playback.busy) {
      shell.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => { btn.disabled = true; });
    }
  }

  private updateCombatIntent(shell: HTMLElement, c: CombatState, lv: number): void {
    const cells = shell.querySelector<HTMLElement>('.sc-poise-cells')!;
    if (lv === 0) {
      setText(cells, this.combatText('unknown_poise'));
      cells.removeAttribute('aria-label');
      cells.removeAttribute('role');
    } else {
      if (cells.childElementCount !== c.maxPoise) {
        cells.innerHTML = '<span class="sc-poise-cell"></span>'.repeat(c.maxPoise);
        cells.setAttribute('role', 'img');
      }
      cells.setAttribute('aria-label', this.combatText('poise_count', { count: c.poise, max: c.maxPoise }));
      Array.from(cells.children).forEach((cell, i) => {
        if (cell.classList.contains('is-full') === (i < c.poise)) return;
        (cell as HTMLElement).style.transitionDelay = `${Math.max(0, i - c.poise) * 70}ms`;
        cell.classList.toggle('is-full', i < c.poise);
      });
    }
    const distance = shell.querySelector<HTMLElement>('.sc-distance')!;
    if (distance.dataset.distance !== c.distance) {
      distance.dataset.distance = c.distance;
      distance.innerHTML = `<span>${escapeHtml(this.combatText(c.distance === 'far' ? 'distance_far' : 'distance_close'))}</span>`;
    }
    setText(shell.querySelector('.sc-fog-count'), this.combatText('fog_count', { count: c.fogCounter, max: c.fogCounterMax }));
    const slot = shell.querySelector<HTMLElement>('.sc-intent')!;
    const intent = c.intent;
    const kind = intent?.kind ?? '';
    const hint = !intent ? '' : kind === 'approach' ? this.combatText('closing')
      : kind === 'staggered' ? this.combatText('stagger_opening', { bonus: Math.round(100 * STAGGER_DAMAGE_BONUS) })
      : lv >= 2 && intent.damage !== undefined ? this.combatText('incoming', { damage: intent.damage })
      : this.combatText('unknown_damage');
    const sig = `${kind}:${intent?.label}:${hint}:${this.playback.busy}`;
    if (slot.dataset.sig === sig) return;
    slot.dataset.sig = sig;
    slot.dataset.kind = kind;
    const title = this.playback.busy ? this.combatText('playback.current_move') : this.combatText('next_move');
    slot.innerHTML = intent ? `<span>${escapeHtml(title)}</span>
      <strong>${escapeHtml(intent.label)}</strong><span class="sc-intent-hint">${escapeHtml(hint)}</span>` : '';
  }

  private combatRows(c: CombatState, lv: number): CombatRow[] {
    const s = this.playback.getState();
    const handId = s.equipment.hand?.itemId ?? '';
    const hand = handId ? this.engine.reg.items.tryGet(handId) : undefined;
    const close = c.distance === 'close' && !c.staggered;
    const aether = s.stats.aether ?? 0;
    const canParry = c.intent?.kind === 'attack';
    const rows: CombatRow[] = [];
    for (const { kind, spellId } of this.combatCommandOrder()) {
      const tags: CombatTag[] = [];
      if (kind === 'attack') {
        const bonus = (hand?.stats?.attack ?? 0) > 3 ? Math.floor((hand?.stats?.attack ?? 0) / 2) : 0;
        const [min, max] = handId === 'glimmer_staff' ? [17, 22] : handId === 'reinforced_stick' ? [14, 18]
          : handId === 'wooden_stick' ? [11, 14] : [8 + bonus, 11 + bonus];
        const damage = (base: number) => Math.round(Math.round(base * (lv >= 3 ? 1.12 : 1)) * (c.staggered ? 1 + STAGGER_DAMAGE_BONUS : 1));
        if (close && (hand?.tags?.includes('knockback') || ['wooden_stick', 'reinforced_stick', 'glimmer_staff'].includes(handId))) {
          tags.push({ text: this.combatText('repel'), tone: 'gain' });
        }
        if (hand?.tags?.includes('glimmer_weapon')) tags.push({ text: this.combatText('clear_fog'), tone: 'gain' });
        tags.push({ text: this.combatText('attack_range', { min: damage(min), max: damage(max) }) });
        rows.push({ command: { type: 'COMBAT_ACTION', action: kind }, label: this.combatText('attack'), tags });
      } else if (kind === 'spell') {
        const spell = ARCHETYPE_SPELLS.find((def) => def.id === spellId);
        if (!spell) continue;
        const cost = effectiveSpellMpCost(s, spell.mpCost);
        const disabled = aether < cost;
        const pulse = spell.id === 'dispel_pulse';
        if (spell.id === 'radiant_ward') {
          tags.push({ text: this.combatText('ward') });
        } else if (close) {
          tags.push({ text: this.combatText('counter_warning'), tone: 'loss' });
        } else {
          if (!disabled && c.intent?.kind === 'charge' && (pulse || (c.fogCreature && c.chargeProgress > 0))) {
            tags.push({ text: this.combatText('spell_interrupt'), tone: 'gain' });
          }
          if (!c.staggered && (pulse || c.fogCreature)) tags.push({ text: this.combatText('poise_loss', { value: pulse ? 2 : 1 }) });
          tags.push({ text: this.combatText('clear_fog') });
        }
        // 施法先检查门槛，同行减耗在实际扣魔时生效。
        const paid = cost * getPartyManaCostMultiplier(s);
        const costKey = disabled ? 'mp_short' : paid < cost ? 'mp_discount' : 'mp_use';
        tags.push({ text: this.combatText(costKey, { cost, paid: unsignedNumber(paid) }), tone: disabled ? 'loss' : 'mana' });
        rows.push({ command: { type: 'COMBAT_ACTION', action: kind, spellId: spell.id }, label: spell.name, tags, disabled });
      } else {
        if (canParry) tags.push({ text: this.combatText('defend_parry'), tone: 'gain' });
        tags.push({ text: this.combatText('guard') }, this.manaRestoreTag(6));
        rows.push({ command: { type: 'COMBAT_ACTION', action: kind }, label: this.combatText('defend'), tags });
      }
    }
    return rows;
  }

  private manaRestoreTag(maxGain: number): CombatTag {
    const mp = this.playback.getState().stats.aether ?? 0;
    const gain = Math.min(maxGain, this.engine.reg.stats.get('aether').max - mp);
    return { text: gain > 0 ? this.combatText('mp_restore', { value: unsignedNumber(gain) }) : this.combatText('mp_full'), tone: 'mana' };
  }

  private updateCombatRows(host: HTMLElement, rows: CombatRow[], numbered = false): void {
    // 保留按钮本身，焦点和悬停反馈不会随数值变化丢失。
    while (host.childElementCount > rows.length) host.lastElementChild!.remove();
    rows.forEach((row, i) => {
      let btn = host.children.item(i) as HTMLButtonElement | null;
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-row sc-cmd';
        btn.style.setProperty('--opt-delay', `${i * 45}ms`);
        if (numbered) btn.setAttribute('aria-keyshortcuts', String(i + 1));
        btn.innerHTML = `<span class="choice-sweep" aria-hidden="true"></span>
          <span class="choice-main">${numbered ? `<span class="choice-meta sc-cmd-key" aria-hidden="true">${i + 1}</span>` : ''}<span class="choice-label"></span></span>
          <span class="choice-tags"></span>`;
        host.appendChild(btn);
      }
      const { command } = row;
      if (command.type === 'COMBAT_ACTION') {
        btn.dataset.scCmd = command.action;
        if (command.spellId) btn.dataset.scSpell = command.spellId;
        else delete btn.dataset.scSpell;
        if (command.itemId) btn.dataset.scUseItem = command.itemId;
        delete btn.dataset.scSupport;
      } else if (command.type === 'COMBAT_SUPPORT') {
        btn.dataset.scSupport = command.kind;
        delete btn.dataset.scCmd;
        delete btn.dataset.scUseItem;
      }
      const button = btn;
      button.onclick = () => this.pressCombatAction(button, command);
      btn.disabled = Boolean(row.disabled);
      setText(btn.querySelector('.choice-label'), row.label);
      const tags = btn.querySelector<HTMLElement>('.choice-tags')!;
      const markup = row.tags.map(({ text, tone }) => `<span class="choice-meta sc-tag-${tone ?? 'normal'}">${escapeHtml(text)}</span>`).join('');
      if (tags.innerHTML !== markup) tags.innerHTML = markup;
    });
  }

  private updateCombatMenu(shell: HTMLElement): void {
    const menu = shell.querySelector<HTMLElement>('.sc-combat-menu')!;
    shell.querySelectorAll<HTMLElement>('[data-sc-aux]').forEach((btn) => {
      btn.setAttribute('aria-expanded', String(this.combatMenu === btn.dataset.scAux));
    });
    menu.hidden = !this.combatMenu;
    if (!this.combatMenu) {
      menu.replaceChildren();
      return;
    }
    const s = this.playback.getState();
    const rows: CombatRow[] = [];
    if (this.combatMenu === 'support') {
      rows.push(
        { command: { type: 'COMBAT_SUPPORT', kind: 'mana' }, label: this.combatText('noah_mana'), tags: [this.manaRestoreTag(10)] },
        { command: { type: 'COMBAT_SUPPORT', kind: 'distract' }, label: this.combatText('noah_distract'), tags: [{ text: this.combatText('noah_distract_hint') }] },
      );
    } else {
      for (const [itemId, n] of Object.entries(s.inventory)) {
        const item = this.engine.reg.items.tryGet(itemId);
        if (n <= 0 || !item || (!item.useEffects?.length && itemId !== 'fog_powder')) continue;
        rows.push({ command: { type: 'COMBAT_ACTION', action: 'item', itemId }, label: getItemDisplayName(this.engine.reg, s, itemId), tags: [{ text: `×${n}` }] });
      }
    }
    if (menu.firstChild?.nodeType === Node.TEXT_NODE) menu.replaceChildren();
    if (rows.length) this.updateCombatRows(menu, rows);
    else setText(menu, this.combatText('no_items'));
  }

  private bindActions(root = this.root): void {
    if (!root) return;
    root.querySelectorAll<HTMLButtonElement>('[data-sc-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.classList.contains('sc-region-choice')) this.pressRegionChoice(btn);
        else this.runChoice(btn.dataset.scChoice!);
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sc-advance]').forEach((btn) => {
      btn.addEventListener('click', () => this.advanceOrExit());
    });
    root.querySelector<HTMLButtonElement>('[data-sc-open-craft]')?.addEventListener('click', () => this.openCraft?.());
    root.querySelectorAll<HTMLButtonElement>('[data-sc-retreat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.root?.querySelector('.sc-region-choice.is-committed')) return;
        this.engine.dispatch({ type: 'EXPLORE_V2_RETREAT' });
        this.lastSig = '';
        this.render();
      });
    });

    // 物品芯片：旧舞台保留名称往返滚动；区域结算物品点击打开详情浮层
    root.querySelectorAll<HTMLElement>('.sc-item-chip, .sc-region-item').forEach((chip) => {
      const nameEl = chip.querySelector<HTMLElement>('.sc-marquee-name');
      if (nameEl) {
        chip.addEventListener('mouseenter', () => this.startMarquee(nameEl));
        chip.addEventListener('mouseleave', () => this.stopMarquee());
        chip.addEventListener('focus', () => this.startMarquee(nameEl));
        chip.addEventListener('blur', () => this.stopMarquee());
      }
      chip.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = chip.dataset.scItemChip;
        if (id && this.onItemClick) this.onItemClick(id, chip);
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

  private pressRegionChoice(btn: HTMLButtonElement): void {
    const deck = this.engine.deckEngineV2.state;
    if (deck?.mode !== 'region' || !deck.currentCardId || deck.resultText) return;
    if (this.root?.querySelector('.sc-region-choice.is-committed')) return;
    const cardId = deck.currentCardId;
    btn.closest('.sc-region-options')?.classList.remove('is-revealed');
    btn.classList.add('is-committed');

    const submit = () => {
      btn.classList.remove('is-committed');
      if (!btn.isConnected || this.engine.deckEngineV2.state !== deck || deck.currentCardId !== cardId) return;
      this.runChoice(btn.dataset.scChoice!);
    };
    // 跟随对话选项的实际按下时长；关闭动效时立即提交，卸载或换卡后不补发。
    afterChoicePress(btn, submit);
  }

  private runChoice(choiceId: string): void {
    this.engine.dispatch({ type: 'EXPLORE_V2_CHOOSE', choiceId });
    this.lastSig = '';
    this.render();
  }

  private advanceOrExit(): void {
    const st = this.playback.getState().exploreDeckV2;
    if (!st) return;
    if (st.resultText) {
      this.engine.dispatch({ type: 'EXPLORE_V2_ADVANCE' });
    } else if (!st.currentCardId) {
      // 卡堆翻完：点击 [ 继续 ] 离开区域返回大厅/落脚点
      const meta = regionMetaById(st.regionId);
      this.engine.dispatch({ type: 'EXPLORE_V2_RETREAT' });
      const s = this.playback.getState();
      if (meta?.id !== 'drain_stone_room' && !s.combat) {
        this.engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
      }
    }
    this.lastSig = '';
    this.render();
  }

  private bindCombatActions(shell: HTMLElement): void {
    shell.addEventListener('animationend', (event) => {
      if (event.animationName === 'combat-shake' && event.target instanceof HTMLElement) event.target.classList.remove('is-hit');
    });
    const retreat = shell.querySelector<HTMLButtonElement>('[data-sc-cmd="retreat"]')!;
    retreat.onclick = () => this.pressCombatAction(retreat, { type: 'COMBAT_ACTION', action: 'retreat' });
    const cover = shell.querySelector<HTMLButtonElement>('[data-sc-cover]')!;
    cover.onclick = () => this.pressCombatAction(cover, { type: 'COMBAT_COVER' });
    shell.querySelectorAll<HTMLButtonElement>('[data-sc-aux]').forEach((btn) => {
      btn.onclick = () => {
        if (this.pressedCombatButton || this.playback.busy) return;
        const menu = btn.dataset.scAux as CombatMenu;
        this.combatMenu = this.combatMenu === menu ? null : menu;
        this.updateCombatMenu(shell);
      };
    });
  }

  private pressCombatAction(btn: HTMLButtonElement, command: CombatCommand): void {
    const combat = this.playback.getState().combat;
    if (!combat || btn.disabled || this.pressedCombatButton || !this.root?.contains(btn) || !this.playback.reserve()) return;
    this.pressedCombatButton = btn;
    btn.closest('.choice-stream')?.classList.remove('is-revealed');
    btn.classList.add('is-committed');
    afterChoicePress(btn, () => {
      btn.classList.remove('is-committed');
      if (this.pressedCombatButton !== btn) return;
      this.pressedCombatButton = null;
      if (!btn.isConnected || this.playback.getState().combat !== combat) {
        this.playback.release();
        this.render();
        return;
      }
      const menu = this.combatMenu;
      const restoreFocus = menu && document.activeElement === btn && btn.closest('.sc-combat-menu');
      this.combatMenu = null;
      this.playback.submit(command);
      this.render();
      if (restoreFocus) {
        const toggle = this.root?.querySelector<HTMLButtonElement>(`[data-sc-aux="${menu}"]`);
        const target = toggle && !toggle.hidden ? toggle : this.root?.querySelector<HTMLButtonElement>('.sc-commands .sc-cmd');
        target?.focus({ preventScroll: true });
      }
    });
  }
}
