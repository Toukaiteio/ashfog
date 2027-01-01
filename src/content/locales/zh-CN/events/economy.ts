import type { LocaleTree } from '../../../../core/i18n';

const messages = {
  unit: '克朗',
  balance: '魔导卡余额 {balance} 克朗',
  open: '看看柜台上的商品',
  buy: '购买',
  price: '{price} 克朗',
  owned: '持有 {count}',
  purchased: '买到了{name}，花费 {price} 克朗。',
  bread: { name: '麦面包', desc: '朴素的麦面包，外皮稍硬，掰开仍有淡淡麦香。', eat: '我掰下一块面包，慢慢嚼着咽了下去。' },
  shop: { canteen: '食堂窗口', campus: '校园商店', poplar: '白杨镇集市' },
  reason: { closed: '柜台暂未营业', funds: '余额不足，需要 {price} 克朗', space: '随身空间不足或数量已达上限' },
} satisfies LocaleTree;

export default messages;
