import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { buildBarterView } from '../src/ui/featureModals';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 9 });
  return { engine, reg };
}

describe('以物易物 2 列货架卡片视图', () => {
  it('顶部汇总条覆盖全部消耗材料并随库存变化；卡片为 2 列货架结构', () => {
    const { engine } = makeEngine();
    let view = buildBarterView(engine);
    expect(view.summaryText).toContain('持有材料：');
    expect(view.summaryText).toContain('魔石碎屑 0');
    expect(view.summaryText).toContain('旧校园杂物 0');
    expect(view.summaryText).toContain('干粮 0');

    // 4 档交易各一张卡片，含礼盒限量卡
    expect(view.cardsHtml.split('<article class="barter-card').length - 1).toBe(4);
    expect(view.cardsHtml).toContain('data-rarity="unique"');

    // 商品名为主角：目标物品名 + 右对齐数量，无旧式「A ×1 换 B ×1」句式
    expect(view.cardsHtml).toContain('barter-gain-name">油纸包干粮');
    expect(view.cardsHtml).toContain('barter-gain-count">×2');
    expect(view.cardsHtml).not.toContain('换');

    // 代价行：材料名 持有/需求，不足时持有数字带暗锈红色标记
    expect(view.cardsHtml).toContain('barter-cost is-short');
    expect(view.cardsHtml).toContain('<span class="barter-cost-have">0</span>/1');
    // 不足按钮禁用且文案为「不足」
    expect(view.cardsHtml).toContain('>不足</button>');
    expect(view.cardsHtml).not.toContain('>交换</button>');

    // 礼盒限量卡带 [限 1 次] 标签与无主包裹备注（备注中的 NPC 名自动高亮）
    expect(view.cardsHtml).toContain('barter-limit-tag">[限 1 次]');
    expect(view.cardsHtml).toContain('barter-card-note');
    expect(view.cardsHtml).toContain('data-entity-id="npc:lina"');
    expect(view.cardsHtml).toContain('灾变前在快递点顺手带回的无主包裹');
    expect(view.cardsHtml).toContain('<span class="barter-cost-have">0</span>/2');

    // 持有足够时按钮变「交换」且代价行高亮为够换色
    engine.store.mutate((s) => {
      s.inventory.stone_shard = 2;
    });
    view = buildBarterView(engine);
    expect(view.summaryText).toContain('魔石碎屑 2');
    expect(view.cardsHtml).toContain('>交换</button>');
    expect(view.cardsHtml).toContain('barter-cost is-enough');

    // 换完之后：礼盒卡整卡降透明 + 按钮变「已换」禁用 + 限购标签变 [已换完]
    engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'stone_for_dress_box' });
    view = buildBarterView(engine);
    expect(view.cardsHtml).toContain('barter-card is-sold-out');
    expect(view.cardsHtml).toContain('barter-limit-tag">[已换完]');
    expect(view.cardsHtml).toContain('>已换</button>');
    expect(engine.store.getState().player.flags.barter_dress_box_done).toBe(true);
  });

  it('文案 key 齐全且无「好感」类禁用措辞', () => {
    const reg = createContentRegistry('zh-CN');
    expect(reg.t('equipment.ui.barter_btn_ok')).toBe('交换');
    expect(reg.t('equipment.ui.barter_btn_short')).toBe('不足');
    expect(reg.t('equipment.ui.barter_btn_done')).toBe('已换');
    expect(reg.t('equipment.ui.barter_limit_once')).toBe('限 1 次');
    expect(reg.t('equipment.ui.barter_holdings')).toBe('持有材料：');
  });
});
