import type { LocaleTree } from '../../../../core/i18n';

/**
 * 灰雾荒原地区剧情、选项与日志文本。
 * 本文件无需手写命名空间前缀，加载器会按路径自动加上 `wasteland.*`。
 */
const messages = {
  node: {
    world_hub: {
      title: "灰雾荒原",
      p1: "你离开了驿站的保护范围。往前走污染会增加，停下来休息可以恢复状态。",
      cond_lamp: "腰间的破旧提灯正在微微发光，雾里有东西在回应它。",
      cond_ash: "周围的灰雾对你没有排斥，你可以直接走进浓雾。",
      c_scout: "去附近探查一圈（花费 30 分钟，增加污染）",
      c_lamp_resonance: "用破旧提灯搜索魔法残片",
      c_ash_affinity: "走进浓雾深处寻找魔法残片",
      c_salt: "服用净化盐降低污染",
      c_rest: "在石碑旁休息 20 分钟",
    },
    world_ruins: {
      title: "坍塌回廊",
      p1: "半截回廊塌在碎石里，灰雾在断墙下打转。",
      p2: "墙缝里卡着不少旧器物碎片，但停留越久，污染越重。",
      c_search: "在断墙下翻找魔法残片（花费 20 分钟）",
      c_back: "返回灰雾荒原营地",
    },
    world_tower: {
      title: "失联哨塔",
      p1: "哨塔的门已经被风刮坏，但底层石室还能挡住大部分灰雾。",
      c_rest: "在石室里休息 20 分钟",
      c_back: "离开哨塔，返回荒原营地",
    },
  },
  log: {
    hub_scout_result: "你在附近的废墟里走了一圈，找到了一些旧器物，但身上的污染也增加了。",
    hub_lamp_relic: "提灯的光照亮了灰堆，你找到了一块魔法残片。",
    hub_ash_relic: "浓雾为你让开了一条路，你在里面捡到了一块魔法残片。",
    hub_salt_used: "你服下了净化盐，身体的灼痛感减轻了。",
    hub_rest_done: "你靠着石碑休息了 20 分钟，体力恢复了一些。",
    ruins_found: "你在一堆碎石里找到了一块魔法残片。",
    tower_rest: "石室里很干燥。你休息了 20 分钟，状态恢复了不少。",
  },
} satisfies LocaleTree;

export default messages;
