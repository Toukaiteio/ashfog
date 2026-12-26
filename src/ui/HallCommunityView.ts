import type { GameEngine } from '../core/GameEngine';
import type { RegionDayModifier } from '../core/systems/config';
import { REGIONS_META, regionMetaById } from '../core/systems/config';
import { refreshNpcDynamic, acceptBulletinNote, donateToHallTable, openOldParcel, horlTeach, startHorlTrial, completeVeraOrder, veraEmergencyPurge, npcAttitudeReached } from '../core/systems/npcEco';
import { canAffordVigil, VIGIL_OPTIONS, careNoahAction, startEvacBriefingModalCard, startEvacMarch, giftTrinketToNpc, type VigilMode } from '../core/systems/evacAndFoothold';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import { openPortableCraftModal } from './PortableCraftModal';
import { openStorageModal } from './featureModals';

/** 大厅顶部现状条（按天数/事件/阵眼阶段动态切换） */
export function hallStatusLine(engine: GameEngine): string {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  if (s.locationId === 'exile_drain_room') {
    return '这里目前的灰雾还算稀薄，预计还能停留几天';
  }
  if (step >= 1 && step <= 7) {
    const fever = step === 1 && !s.player.flags.evac_omen_2_dealt;
    if (fever) return '楼里还留着 34 个人 · 有人突然开始发烧，二楼东侧拉起来隔离带';
    return `楼里还留着 ${step >= 4 ? 31 : 34} 个人 · ${step >= 3 ? '今晚之前全体从后门出发，各回屋收拾东西' : '公告栏前聚了不少人，都在看撤离路线'}`;
  }
  const day = Math.floor(s.time / 1440) + 1;
  if (day <= 3) {
    if ((s.noahCorruption ?? 0) >= 50 && s.npcs.noah?.status === 'coma') {
      return '楼里还留着 34 个人 · 水房现在改成了限时放水';
    }
    return '楼里还留着 34 个人 · 水房现在改成了限时放水';
  }
  return '楼里还留着 31 个人 · 刚才阵眼晃了一下，楼道里的灯暗了一半';
}

/** 大厅环境句（时段 + 结界阶段切换，每次 1~2 句） */
export function hallAmbientSentences(engine: GameEngine): string[] {
  const s = engine.store.getState();
  const step = s.evacStep ?? 0;
  if (step >= 1 && step <= 7) {
    return ['大厅里比前两天安静了不少。公告栏前面站着五六个人，看完通知以后就各自回屋去翻东西了。'];
  }
  const mins = ((Math.floor(s.time) % 1440) + 1440) % 1440;
  if (mins >= 6 * 60 && mins < 16 * 60) {
    return ['走廊里有人在用小炉子煮面糊。门口两个男生正把几块木板拼在一起，横着挡在门缝下面。'];
  }
  if (mins >= 16 * 60 && mins < 19 * 60) {
    return ['排队接水的人一直排到了楼梯口。后面有人催了一句，前面的人没有搭理他，只把水桶往里面挪了半步。'];
  }
  return ['楼上偶尔会传出来拖椅子的声音。今晚负责值班的两个男生把一张旧长桌横在了一楼大门后面。'];
}

const MODIFIER_SHORT: Record<RegionDayModifier, { text: string; cls: string }> = {
  normal: { text: '雾情平稳', cls: 'is-neutral' },
  dense_fog: { text: '浓雾加重', cls: 'is-warn' },
  high_threat: { text: '兽群活跃', cls: 'is-danger' },
  rich_loot: { text: '物资散落', cls: 'is-safe' },
  rare_trace: { text: '异常痕迹', cls: 'is-warm' },
};

/**
 * 大厅/宿舍房间/流亡石室 环境群像面板（插在场景标题下方、叙事日志上方）：
 * - 现状条（常驻无边框 L1 小字）
 * - 大厅环境句 1~2 句
 * - 宿舍 6 大分区二级列表（无边框卡片 + 极细雾青进度条）
 * - 公告栏入口 / 霍尔雾情提示 / 撤离阶段操作
 */
export class HallCommunityView {
  private root: HTMLElement | null = null;
  private expanded = false;
  private lastSig = '';

  constructor(private readonly engine: GameEngine, private readonly host: ModalHost) {}

  mount(): void {
    if (this.root?.isConnected) return;
    const el = document.createElement('div');
    el.id = 'hall-community';
    el.className = 'hc-panel';
    const title = document.getElementById('scene-title');
    if (title?.parentElement) {
      title.insertAdjacentElement('afterend', el);
    } else {
      document.querySelector('.center-inner')?.prepend(el);
    }
    this.root = el;
    this.lastSig = '';
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
  }

  /** 当前是否展示大厅面板（大厅、宿舍房间、流亡点展示） */
  shouldShow(): boolean {
    const s = this.engine.store.getState();
    if (s.phase !== 'world' || s.combat) return false;
    if (s.exploreDeckV2 && s.exploreDeckV2.mode === 'region') return false;
    return ['dorm_hall', 'dorm_hub', 'exile_drain_room'].includes(s.locationId);
  }

  render(): void {
    if (!this.root) return;
    if (!this.shouldShow()) {
      if (this.root.innerHTML !== '') this.root.innerHTML = '';
      return;
    }
    refreshNpcDynamic(this.engine);
    const s = this.engine.store.getState();
    const loc = s.locationId;
    const step = s.evacStep ?? 0;
    const sig = JSON.stringify([
      loc, step, s.time, s.npcDynamic.bulletinDay, s.npcDynamic.bulletinNotes?.map((n) => `${n.id}:${n.done}`).join(','),
      s.evacDoorKnockDone, s.evacBriefDone, s.npcs.noah?.status, s.noahCorruption, s.npcs.noah?.attitude, s.npcs.noah?.attitudeStage,
      this.expanded, s.vigilLight, s.inventory.stone_shard, s.inventory.mat_dust,
      REGIONS_META.map((m) => s.regionIntel[m.id]?.exploration ?? 0).join(','),
      (s.playerTraits ?? []).join(','),
      s.npcDynamic.hallScoutingByRegion,
    ]);
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    const isHall = loc === 'dorm_hall';
    const isExile = loc === 'exile_drain_room';
    const parts: string[] = [];

    if (isExile) {
      parts.push(`<div class="hc-status-bar is-exile">${escapeHtml(hallStatusLine(this.engine))}</div>`);
    } else if (isHall) {
      parts.push(`<div class="hc-status-bar">${escapeHtml(hallStatusLine(this.engine))}</div>`);
      const ambient = hallAmbientSentences(this.engine);
      parts.push(`<div class="hc-ambient">${ambient.map((a) => `<p>${escapeHtml(a)}</p>`).join('')}</div>`);
    }

    // 撤离状态提示（阶段 1~3）
    if (step >= 1 && step <= 3 && !isExile) {
      parts.push(`<div class="hc-evac-banner">
        <div class="hc-evac-banner-text">宿舍阵眼正在变弱，撑不了几天了</div>
        <div class="hc-evac-banner-actions">
          ${step <= 2 && isHall ? `<button type="button" class="hc-btn is-warm" data-hc-act="brief_evac">听大厅撤离说明</button>` : ''}
          <button type="button" class="hc-btn" data-hc-act="open_craft">${step >= 3 ? '整理物资与制作' : '制作'}</button>
          ${step >= 2 ? `<button type="button" class="hc-btn" data-hc-act="open_storage_pack">分配背包与存放多余物资</button>` : ''}
          ${step >= 3 || s.player.flags.evac_brief_acked ? `<button type="button" class="hc-btn is-danger" data-hc-act="march_evac">背起背包，今晚出发</button>` : ''}
        </div>
      </div>`);
    }

    // 大厅 6 室内分区二级列表
    if (isHall && step < 4) {
      const innerRows = REGIONS_META.filter((m) => m.listedInHall).map((m) => {
        const exp = Math.max(0, Math.min(100, Math.round(s.regionIntel[m.id]?.exploration ?? 0)));
        const mod = MODIFIER_SHORT[(s.npcDynamic.hallScoutingByRegion[m.id] as RegionDayModifier) ?? 'normal'] ?? MODIFIER_SHORT.normal;
        const needKey = m.requiredItemId ? (s.inventory[m.requiredItemId] ?? 0) <= 0 : false;
        const hasTraitBadge = m.trait && (s.playerTraits ?? []).includes(m.trait);
        const tag = hasTraitBadge
          ? `<span class="hc-tag is-safe">已获得 · ${escapeHtml(m.traitName ?? '')}</span>`
          : exp >= 100
            ? `<span class="hc-tag is-safe">已翻完</span>`
            : m.id === 'corridor_dorm' && (s.inventory.dorm_spare_key ?? 0) <= 0 && exp < 100
              ? `<span class="hc-tag is-warm">307 需钥匙</span>`
              : needKey
                ? `<span class="hc-tag is-warm">需宿舍备用钥匙开门</span>`
              : `<span class="hc-tag ${mod.cls}">${escapeHtml(mod.text)}</span>`;
        return `<button type="button" class="hc-region-row" data-hc-region="${m.id}" ${exp >= 100 ? 'data-cleared="1"' : ''}>
          <div class="hc-region-head">
            <span class="hc-region-name">${escapeHtml(m.name)}</span>
            <span class="hc-region-right">${tag}<span class="hc-region-pct">${exp}%</span></span>
          </div>
          <div class="hc-region-sub">${escapeHtml(m.risk)}</div>
          <div class="hc-region-track"><span style="width:${exp}%"></span></div>
        </button>`;
      }).join('');
      parts.push(`<div class="hc-sub-list is-inline">
        <div class="hc-sub-head"><span>宿舍内部分区</span><span class="hc-sub-hint">6 个分区 · 探索度满 100% 得随身特质</span></div>
        ${innerRows}
      </div>`);
    }

    // 公告栏入口（大厅） + 霍尔预警摘要
    if (isHall && step < 4) {
      const unreadCount = (s.npcDynamic.bulletinNotes ?? []).filter((n) => !n.done && n.kind === 'barter').length;
      parts.push(`<div class="hc-entry-row">
        <button type="button" class="hc-btn is-l2" data-hc-act="open_board">公告栏${unreadCount > 0 ? ` <span class="hc-tag is-warm">${unreadCount} 条交换</span>` : ''}</button>
        <button type="button" class="hc-btn is-l2" data-hc-act="open_hall_aid">求助与整备桌</button>
      </div>`);
    }

    // 大厅/宿舍门口可直接去的外部区域快捷二级列表（低雾主列表也补这里，确保新区域好找）
    if (isHall && step < 4) {
      const outdoorList: Array<{ id: string; note: string }> = [
        { id: 'dorm_outskirts', note: '花坛净化草 · 夜巡残页' },
        { id: 'campus_shop', note: '医用蒸馏水 · 草莓牛奶 · 莉娜包裹' },
        { id: 'teaching_corridor', note: '魔力结晶 · 阶梯讲义' },
        { id: 'shed_yard', note: '油布 · 麻绳 · 手推车杂物院' },
        { id: 'clinic_wing', note: '薇拉药柜 · 绷带 · 薄荷草' },
        { id: 'bleachers', note: '铜哨 · 包铁短杖 · 高危过渡区' },
      ];
      const outHtml = outdoorList.map((o) => {
        const m = regionMetaById(o.id)!;
        const exp = Math.max(0, Math.min(100, Math.round(s.regionIntel[m.id]?.exploration ?? 0)));
        const mod = MODIFIER_SHORT[(s.npcDynamic.hallScoutingByRegion[o.id] as RegionDayModifier) ?? 'normal'] ?? MODIFIER_SHORT.normal;
        return `<button type="button" class="hc-out-row" data-hc-region="${o.id}">
          <span class="hc-out-main"><span class="hc-out-name">${escapeHtml(m.name)}</span><span class="hc-out-note">${escapeHtml(o.note)}</span></span>
          <span class="hc-out-right"><span class="hc-tag ${mod.cls}">${escapeHtml(mod.text)}</span><span class="hc-region-pct">${exp}%</span></span>
        </button>`;
      }).join('');
      parts.push(`<div class="hc-out-wrap">
        <div class="hc-sub-head"><span>楼外与过渡区域</span><span class="hc-sub-hint">从大厅直达</span></div>
        ${outHtml}
      </div>`);
    }

    // 落脚点守夜权衡（宿舍房间或流亡点）
    if ((loc === 'dorm_hub' || loc === 'exile_drain_room') && step < 4) {
      parts.push(this.vigilHtml());
      parts.push(this.noahCareHtml());
    }

    // 流亡期据点入口
    if (isExile) {
      const anchorOn = Boolean(s.player.flags.exile_anchor_lit);
      parts.push(`<div class="hc-exile-block">
        <div class="hc-exile-desc">便携式微型锚灯：${anchorOn ? '已由微光校准，正在撑开低雾死角' : '尚未校准'}</div>
        <div class="hc-evac-banner-actions">
          <button type="button" class="hc-btn is-safe" data-hc-act="go_drain_survey">沿低雾死角出门探索</button>
          <button type="button" class="hc-btn" data-hc-act="open_craft">制作</button>
          <button type="button" class="hc-btn" data-hc-act="try_find_allies">外出寻找失散的老师和同学</button>
        </div>
      </div>`);
      parts.push(this.vigilHtml());
      parts.push(this.noahCareHtml());
    }

    this.root.innerHTML = parts.join('');
    this.bind();
  }

  private vigilHtml(): string {
    const s = this.engine.store.getState();
    const cur = s.vigilLight ?? 'lit';
    const opts = VIGIL_OPTIONS.map((o) => {
      const affordable = canAffordVigil(this.engine, o.mode);
      return `<button type="button" class="hc-vigil-opt${cur === o.mode ? ' is-active' : ''}" data-vigil-sleep="${o.mode}" ${affordable ? '' : 'disabled'}>
        <span class="hc-vigil-name">${o.label}</span>
        <span class="hc-vigil-cost">${escapeHtml(o.costText)}</span>
        <span class="hc-vigil-desc">${escapeHtml(o.desc)}</span>
      </button>`;
    }).join('');
    return `<div class="hc-vigil-block">
      <div class="hc-sub-head"><span>守夜</span><span class="hc-sub-hint">睡到天亮</span></div>
      <div class="hc-vigil-grid">${opts}</div>
    </div>`;
  }

  private noahCareHtml(): string {
    const s = this.engine.store.getState();
    const noah = s.npcs.noah;
    if (!noah || noah.permanentlyRemoved || s.player.flags.noah_permanently_removed) return '';
    const day = Math.floor(s.time / 1440) + 1;
    const coma = noah.status === 'coma';
    if (coma) {
      const urgent = (s.noahCorruption ?? 0) >= 75 ? `<span class="hc-tag is-danger">污染 ${Math.round(s.noahCorruption)}</span>` : '';
      const canWipe = (s.inventory.moss_water ?? 0) > 0 || (s.inventory.clean_water ?? 0) > 0 || (s.playerTraits ?? []).includes('water_saver');
      return `<div class="hc-care-block">
        <div class="hc-sub-head"><span>照护诺亚</span><span class="hc-care-tags">${urgent}</span></div>
        <div class="hc-care-actions">
          <button type="button" class="hc-btn" data-care="wipe" ${canWipe ? '' : 'disabled'}>擦拭降温</button>
          <button type="button" class="hc-btn" data-care="feed_warm" ${(s.inventory.warm_milk ?? 0) > 0 ? '' : 'disabled'}>喂温热牛奶</button>
          ${(s.noahCorruption ?? 0) >= 75 ? `<button type="button" class="hc-btn is-warm" data-care="urgent_fever">处理高热</button>` : ''}
        </div>
      </div>`;
    }
    const hasTrinket = ['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].some((t) => (s.inventory[t] ?? 0) > 0);
    const stageOk = noah.attitudeStage !== 'friend' || (noah.attitude ?? 0) >= 40;
    return `<div class="hc-care-block">
      <div class="hc-sub-head"><span>和诺亚待一会儿</span></div>
      <div class="hc-care-actions">
        <button type="button" class="hc-btn" data-care="daily_chat" ${s.player.flags[`noah_daily_chat_${day}`] ? 'disabled' : ''}>坐下聊聊</button>
        <button type="button" class="hc-btn" data-care="daily_walk" ${!stageOk || s.player.flags[`noah_daily_walk_${day}`] ? 'disabled' : ''}>陪他到走廊透口气</button>
        ${hasTrinket ? `<button type="button" class="hc-btn" data-care="gift_trinket">把翻到的小物件送给诺亚</button>` : ''}
      </div>
    </div>`;
  }

  private bind(): void {
    const root = this.root;
    if (!root) return;
    root.querySelectorAll<HTMLButtonElement>('[data-hc-region]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.hcRegion!;
        const meta = regionMetaById(id);
        if (!meta) return;
        if (meta.requiredItemId && (this.engine.store.getState().inventory[meta.requiredItemId] ?? 0) <= 0) {
          this.engine.appendLog('expansion.hall.need_rooftop_key', 'warn');
          return;
        }
        this.engine.dispatch({ type: 'OPEN_EXPLORE_REGION', regionId: meta.id });
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-vigil-sleep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.vigilSleep as VigilMode;
        this.engine.dispatch({ type: 'SLEEP_VIGIL', mode });
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-care]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.care!;
        if (kind === 'urgent_fever') {
          this.openUrgentFeverModal();
        } else if (kind === 'gift_trinket') {
          const item = ['souvenir_mint', 'souvenir_bookmark', 'souvenir_badge'].find((t) => (this.engine.store.getState().inventory[t] ?? 0) > 0)!;
          careNoahAction(this.engine, 'gift_trinket', item);
        } else {
          careNoahAction(this.engine, kind as 'wipe' | 'feed_warm' | 'daily_chat' | 'daily_walk');
        }
        this.lastSig = '';
        this.render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>('[data-hc-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.hcAct!;
        if (act === 'open_board') this.openBulletinModal();
        else if (act === 'open_craft') openPortableCraftModal(this.host, this.engine);
        else if (act === 'open_storage_pack') openStorageModal(this.host, this.engine, () => undefined);
        else if (act === 'open_hall_aid') this.openHallAidModal();
        else if (act === 'brief_evac') startEvacBriefingModalCard(this.engine);
        else if (act === 'march_evac') startEvacMarch(this.engine);
        else if (act === 'go_drain_survey') {
          this.engine.store.mutate((st) => {
            if (st.exploreDeckV2 && st.exploreDeckV2.regionId === 'drain_stone_room') st.exploreDeckV2 = null;
          });
          this.engine.deckEngineV2.enterRegion('drain_stone_room');
        } else if (act === 'try_find_allies') {
          this.engine.deckEngineV2.enterRegion('drain_stone_room');
        }
        this.lastSig = '';
        this.render();
      });
    });
  }

  private openBulletinModal(): void {
    const host = this.host;
    host.openModal((body, close) => {
      const render = () => {
        refreshNpcDynamic(this.engine);
        const s = this.engine.store.getState();
        const step = s.evacStep ?? 0;
        const notes = s.npcDynamic.bulletinNotes ?? [];
        const listHtml = notes.map((n) => {
          const costTxt = n.kind === 'barter' && n.costItem && n.gainItem
            ? `${this.engine.reg.t(this.engine.reg.items.get(n.costItem).nameKey)} ${s.inventory[n.costItem] ?? 0}/${n.costCount} → ${this.engine.reg.t(this.engine.reg.items.get(n.gainItem).nameKey)} ×${n.gainCount}`
            : '';
          const canTrade = n.kind === 'barter' && !n.done && n.costItem && (s.inventory[n.costItem] ?? 0) >= (n.costCount ?? 1);
          return `<div class="hc-note-card">
            <div class="hc-note-text">${renderInlineRichHtml(this.engine.reg, n.text)}</div>
            ${costTxt ? `<div class="hc-note-foot">
              <span class="hc-note-cost">${escapeHtml(costTxt)}</span>
              <button type="button" class="hc-btn is-small" data-bn-id="${escapeHtml(n.id)}" ${canTrade ? '' : 'disabled'}>${n.done ? '已换过' : canTrade ? '去交换' : '材料不足'}</button>
            </div>` : ''}
          </div>`;
        }).join('');
        body.innerHTML = `
          <div class="modal-head">
            <h2>${step >= 1 ? '公告栏 · 撤离通知' : '公告栏 · 今日纸条'}</h2>
            <button type="button" class="link-btn" data-close="1">关闭</button>
          </div>
          <div class="hc-notes">${listHtml}</div>
        `;
        body.querySelector('[data-close]')?.addEventListener('click', close);
        body.querySelectorAll<HTMLButtonElement>('[data-bn-id]').forEach((b) => {
          b.addEventListener('click', () => {
            acceptBulletinNote(this.engine, b.dataset.bnId!);
            render();
          });
        });
      };
      render();
    });
  }

  private openUrgentFeverModal(): void {
    this.engine.deckEngineV2.openFootholdDeck();
    // 直接强制用高热卡
    this.engine.store.mutate((st) => {
      if (st.exploreDeckV2) {
        st.exploreDeckV2.queue = [];
        st.exploreDeckV2.total = 1;
        st.exploreDeckV2.done = 0;
        st.exploreDeckV2.currentCardId = 'foothold_noah_critical';
        st.exploreDeckV2.resultText = null;
      }
    });
    this.lastSig = '';
    this.render();
  }

  private openHallAidModal(): void {
    const engine = this.engine;
    this.host.openModal((body, close) => {
      const render = () => {
        const s = engine.store.getState();
        const veraOrder = s.npcDynamic.veraOrder;
        const veraStageOk = npcAttitudeReached(engine, 'vera', 'above_friend');
        const emReady = Math.floor(s.time / 1440) + 1 >= (s.npcDynamic.veraEmergencyCooldownUntilDay ?? 0);
        const hasRations = (s.inventory.rations ?? 0) > 0;
        const hasWater = (s.inventory.clean_water ?? 0) > 0 || (s.inventory.moss_water ?? 0) > 0;
        body.innerHTML = `
          <div class="modal-head">
            <h2>大厅求助与随身物件</h2>
            <button type="button" class="link-btn" data-close="1">关闭</button>
          </div>
          <div class="hc-aid-section">
            <div class="hc-sub-head"><span>大厅公共长桌</span></div>
            <p class="hc-note-muted">自己背不动的多余食物和水放在这里，留给有需要的同学自己拿。</p>
            <div class="hc-care-actions">
              <button type="button" class="hc-btn" data-aid="donate_rations" ${hasRations ? '' : 'disabled'}>放 1 份干粮到桌上</button>
              <button type="button" class="hc-btn" data-aid="donate_water" ${hasWater ? '' : 'disabled'}>放 1 瓶水到桌上</button>
            </div>
          </div>
          <div class="hc-aid-section">
            <div class="hc-sub-head"><span>霍尔老师 · 术式与实战考核</span></div>
            <div class="hc-care-actions is-wrap">
              <button type="button" class="hc-btn" data-aid="learn_radiant" ${s.player.flags.spell_radiant_ward ? 'disabled' : ''}>${s.player.flags.spell_radiant_ward ? '已学会：光耀护幕' : '请教光耀护幕（40m）'}</button>
              <button type="button" class="hc-btn" data-aid="learn_pulse" ${s.player.flags.spell_dispel_pulse || s.player.flags.spell_dispels_pulse ? 'disabled' : ''}>${s.player.flags.spell_dispel_pulse || s.player.flags.spell_dispels_pulse ? '已学会：驱雾震荡' : '请教驱雾震荡（50m）'}</button>
              <button type="button" class="hc-btn" data-aid="learn_silent" ${s.player.flags.passive_silent_step ? 'disabled' : ''}>${s.player.flags.passive_silent_step ? '已学会：静默步' : '请教静默步技巧（40m）'}</button>
              <button type="button" class="hc-btn" data-aid="learn_salvage" ${s.player.flags.passive_field_salvage ? 'disabled' : ''}>${s.player.flags.passive_field_salvage ? '已学会：快速拆拣' : '请教快速拆拣（40m）'}</button>
              <button type="button" class="hc-btn is-safe" data-aid="horl_trial" ${s.npcDynamic.hallTrialPassed ? '' : ''}>实战演练考核（无惩罚）</button>
            </div>
          </div>
          <div class="hc-aid-section">
            <div class="hc-sub-head"><span>薇拉老师 · 委托与净化</span></div>
            ${veraOrder && !veraOrder.completed ? `
              <p class="hc-note-muted">当前委托：交付 ${escapeHtml(engine.reg.t(engine.reg.items.get(veraOrder.requireItemId).nameKey))} ×${veraOrder.requireCount}（持有 ${s.inventory[veraOrder.requireItemId] ?? 0}），报酬：${escapeHtml(veraOrder.rewardDesc)}</p>
              <button type="button" class="hc-btn is-safe" data-aid="vera_order" ${(s.inventory[veraOrder.requireItemId] ?? 0) >= veraOrder.requireCount ? '' : 'disabled'}>交付委托</button>
            ` : `<p class="hc-note-muted">${s.player.flags.vera_first_order_done ? '薇拉老师暂时没有新的委托。' : '去大厅找薇拉老师接第一单药材委托（或者到宿舍外围采新鲜净化草）后，在此或大厅交付。'}</p>`}
            <div class="hc-care-actions">
              <button type="button" class="hc-btn is-safe" data-aid="vera_purge" ${veraStageOk && emReady ? '' : 'disabled'}>${!veraStageOk ? '急救净化处理（需薇拉对你的态度达到朋友之上）' : emReady ? '急救净化处理（污染 -28）' : '急救净化处理冷却中'}</button>
            </div>
          </div>
          <div class="hc-aid-section">
            <div class="hc-sub-head"><span>随身小物件回礼</span></div>
            <div class="hc-care-actions is-wrap">
              ${(['lina', 'vera', 'horl'] as const).map((npc) => {
                const item = ['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].find((t) => (s.inventory[t] ?? 0) > 0);
                const npcName = engine.reg.npcs.tryGet(npc)?.name ?? npc;
                return `<button type="button" class="hc-btn" data-aid="gift_npc" data-npc="${npc}" ${item ? '' : 'disabled'}>${item ? `把小物件送给${npcName}` : `没有可送的小物件`}</button>`;
              }).join('')}
              <button type="button" class="hc-btn" data-aid="open_parcel" ${(s.inventory.parcel_old ?? 0) > 0 ? '' : 'disabled'}>拆开旧快递包裹（剩 ${s.inventory.parcel_old ?? 0}）</button>
            </div>
          </div>
        `;
        body.querySelector('[data-close]')?.addEventListener('click', close);
        body.querySelectorAll<HTMLButtonElement>('[data-aid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const a = btn.dataset.aid!;
            if (a === 'donate_rations') donateToHallTable(engine, 'rations', 1);
            else if (a === 'donate_water') donateToHallTable(engine, (s.inventory.clean_water ?? 0) > 0 ? 'clean_water' : 'moss_water', 1);
            else if (a === 'learn_radiant') horlTeach(engine, 'radiant_ward');
            else if (a === 'learn_pulse') horlTeach(engine, 'dispel_pulse');
            else if (a === 'learn_silent') horlTeach(engine, 'silent_step');
            else if (a === 'learn_salvage') horlTeach(engine, 'field_salvage');
            else if (a === 'horl_trial') {
              close();
              startHorlTrial(engine);
              return;
            } else if (a === 'vera_order') completeVeraOrder(engine);
            else if (a === 'vera_purge') veraEmergencyPurge(engine);
            else if (a === 'gift_npc') {
              const item = ['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'].find((t) => (engine.store.getState().inventory[t] ?? 0) > 0)!;
              giftTrinketToNpc(engine, btn.dataset.npc!, item);
            } else if (a === 'open_parcel') openOldParcel(engine);
            render();
          });
        });
      };
      render();
    });
  }
}
