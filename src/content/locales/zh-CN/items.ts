import type { LocaleTree } from '../../../core/i18n';

/**
 * 道具名称、分类、详细说明与使用反馈。
 * 本文件无需手写命名空间前缀，加载器会按路径自动加上 `item.*`。
 */
const messages = {
  ember_stone: {
    name: "魔法石",
    desc: "储存着魔力的晶石。除了给魔石灯和结界充能外，紧急时也能拿来应急。",
  },
  moss_water: {
    name: "清水",
    desc: "装在简易水壶里的干净饮用水，能补充水分，缓解口渴。",
  },
  rations: {
    name: "干粮",
    desc: "耐放的便携口粮，口感偏硬，但很顶饿，适合带在路上应急。",
  },
  saltbane: {
    name: "净化盐",
    desc: "含有微量银粉的药盐，服下后可以降低污染值。",
  },
  relic_shard: {
    name: "魔法残片",
    desc: "魔法崩坏后留下的器物碎片，内部残留着少量不稳定的魔力。",
  },
  oran_ticket: {
    name: "奥兰市车票",
    desc: "印着细密魔力纹路的薄卡片，检票上车后就会失效。",
  },
  warm_bread: {
    name: "温热的面包",
    desc: "诺亚提前买好的松软面包，还带着余温。趁热吃掉能垫垫肚子，也能补点营养。",
  },
  noah_shampoo: {
    name: "诺亚用过的洗发水",
    desc: "在宿舍洗漱台边找到的草本洗发水，瓶身还剩大半，闻起来有股很淡的清香。",
  },
  kind: {
    fuel: "燃料",
    water: "饮品",
    food: "食物",
    medicine: "药剂",
    material: "材料",
    ticket: "车票",
    toiletry: "洗护用品",
    herb: "草药",
    junk: "杂物",
    drink: "饮品",
    fuel_extra: "魔石材料",
    tool: "工具",
    equipment: "装备",
  },
  log: {
    ember_use: "你砸碎了一块魔法石用来取暖，周围的灰雾退开了一些，污染 -4。",
    water_use: "你喝了一份清水，水分 +20，魔力 +8。",
    food_use: "你吃下一份干粮，体力恢复了，生命 +10。",
    salt_use: "你服下一份净化盐，污染 -12。",
  },
} satisfies LocaleTree;

export default messages;
