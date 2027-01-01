import type { LocaleTree } from '../../../core/i18n';

/**
 * 属性名称、说明，以及状态与特质文案。
 * 本文件无需手写命名空间前缀，加载器会按路径自动加上 `stat.*`。
 */
const messages = {
  hp: {
    name: "生命",
    short: "生命",
    desc: "生命值。生命归零即死亡。",
  },
  aether: {
    name: "魔力",
    short: "魔力",
    desc: "使用提灯和魔法物品消耗的能量，可以通过休息或魔法石补充。",
  },
  corruption: {
    name: "污染",
    short: "污染",
    desc: "污染代表身体内残留的灰雾侵蚀。雾中停留和赶路会积累，护具减少新暴露，灯下与药物帮助恢复。达到40/65/85时，作业耗时和施法消耗分别增加10%/20%/35%。",
    stage: { stable: '稳定', mild: '轻度', impaired: '不适', severe: '严重', critical: '危急' },
    detail: {
      open: '查看污染详情', environment: '当前环境', trend: '污染变化', equipment: '装备修正', ward: '护幕保护',
      recover: '每小时恢复 {value}', exposure: '每小时污染 +{value}', no_change: '暂不累积',
    },
  },
  load: {
    name: "负重",
    short: "负重",
    desc: "背包物品的总重量。负重过高会降低在灰雾中的移动速度。",
  },
  hunger: {
    name: "饱食",
    short: "饱食",
    desc: "饱食代表肚子饱不饱。饱食过低会损失生命，需要及时吃点东西。",
  },
  thirst: {
    name: "水分",
    short: "水分",
    desc: "水分代表身体里的水够不够。水分过低会损失生命，需要及时喝水。",
  },
  nutrition: {
    name: "营养",
    short: "营养",
    desc: "营养代表吃得是否均衡。营养过低会影响身体恢复，需要搭配不同食物。",
  },
  luck: {
    name: "幸运",
    short: "幸运",
    desc: "隐藏属性：影响随机事件、掉落与检定判定。",
  },
  tag: {
    cracked_lamp: {
      name: "破旧提灯",
      desc: "可以照出灰雾里的隐藏物品，但每次推进时间都会额外消耗 3 点魔力。",
      leak: "破旧提灯的裂缝漏出了光，额外消耗了 3 点魔力。",
    },
    mild_corrosion: {
      name: "轻度污染",
      desc: "更容易在灰雾中发现物品，但污染增长速度更快。",
    },
  },
} satisfies LocaleTree;

export default messages;
