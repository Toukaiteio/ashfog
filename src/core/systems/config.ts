/**
 * 随身整备 / 轻构筑 / 图鉴破译 / NPC 生态 / 双层级卡池 / 宿舍六分区 / 撤离流亡 —— 全局配置表。
 * 所有工具、配方、术式、特质、图鉴进度均绑定玩家角色（严禁宿舍固定家具）。
 */

/* ================= 1. 随身整备与配方 ================= */

export type CraftTab = 'disassemble' | 'repair' | 'alchemy';
export type PortableTool = 'sewing_kit' | 'mortar' | 'burner' | 'heater_furnace';

export interface CraftRecipeDef {
  id: string;
  tab: CraftTab;
  name: string;
  timeCostMins: number;
  /** 可选工具：满足其中任意一件即可（如暖炉或明火铜壶） */
  portableToolReq?: PortableTool | PortableTool[];
  unlockFlag?: string;
  inputs: { itemId: string; count: number }[];
  outputs: { itemId: string; count: number }[];
  repairSlot?: 'hand' | 'outerwear' | 'top' | 'bottom' | 'shoes';
  repairDurability?: number;
  desc: string;
}

/* ================= 2. 轻构筑：术式与被动技巧 ================= */

export interface ArchetypeSpellDef {
  id: string;
  name: string;
  kind: 'active' | 'passive';
  mpCost: number;
  unlockFlag?: string;
  shortTag: string;
  combatDesc: string;
  eventTag: string;
}

/* ================= 3. 主动型图鉴与残页线索 ================= */

export interface EnemyAnalysisEntry {
  enemyId: string;
  encounters: number;
  defeats: number;
  clueCount: number;
}

export interface LoreFragmentSetDef {
  setId: string;
  title: string;
  fragmentIds: string[];
  targetRegionId: string;
  unlockCardId: string;
  rewardHint: string;
}

/* ================= 4. NPC 动态生态 ================= */

export type RegionDayModifier = 'normal' | 'dense_fog' | 'high_threat' | 'rich_loot' | 'rare_trace';

export interface VeraOrder {
  id: string;
  requireItemId: string;
  requireCount: number;
  rewardDesc: string;
  rewardItems: { itemId: string; count: number }[];
  completed: boolean;
}

export interface BulletinNote {
  id: string;
  text: string;
  kind: 'barter' | 'info' | 'evac';
  costItem?: string;
  costCount?: number;
  gainItem?: string;
  gainCount?: number;
  done?: boolean;
}

export interface NpcDynamicState {
  lastRefreshDay: number;
  linaNextDemandDay?: number;
  linaDemandIds: string[];
  linaOfferIds: string[];
  veraOrder?: VeraOrder;
  veraEmergencyCooldownUntilDay: number;
  hallScoutingByRegion: Record<string, RegionDayModifier>;
  hallTrialPassed: boolean;
  bulletinNotes?: BulletinNote[];
  bulletinDay?: number;
}

/* ================= 5. 双层级事件卡池 ================= */

export type CardPool = 'common' | 'region' | 'foothold' | 'hidden' | 'story';

export interface CardChoicePreview {
  label: string;
  tone: 'neutral' | 'warn' | 'good';
}

export interface CardChoiceCondition {
  itemId?: string;
  equipSlotItemId?: { slot: string; itemId: string };
  equippedSpellId?: string;
  equippedPassiveId?: string;
  traitId?: TraitId;
  requiresNoahAwake?: boolean;
  requiresNoahComa?: boolean;
  minAttitudeStage?: string;
  npcAttitude?: { npcId: string; minStage: string };
  requiresFlag?: string;
  notFlag?: string;
  dayLimitKey?: string;
  cooldownReady?: { key: string; minutes: number };
  consumeItems?: { itemId: string; count: number }[];
  consumeMp?: number;
}

export interface CardChoiceEffects {
  resultText: string;
  hp?: number;
  mp?: number;
  hunger?: number;
  thirst?: number;
  nutrition?: number;
  pollution?: number;
  noahCorruption?: number;
  timeMins?: number;
  outerwearDurability?: number;
  loot?: { itemId: string; count: number }[];
  fragmentId?: string;
  consumeItems?: { itemId: string; count: number }[];
  setFlags?: string[];
  grantTrait?: TraitId;
  progressGain?: number;
  noahAttitudeDelta?: number;
  npcAttitude?: { npcId: string; delta: number };
  injectCardIds?: string[];
  /** 行动直接引出的下一处发现，不受随机追击的规避判定影响。 */
  followUpCardId?: string;
  regrowDays?: number;
  startEncounter?: { enemyId: string; startDistance: 'far' | 'close'; enemyPoisePenalty?: number };
  clueEnemyId?: string;
  clueCount?: number;
  advanceEvacStage?: number;
  gotoNodeId?: string;
}

export interface ExploreChoiceDef {
  id: string;
  label: string;
  previewTags: CardChoicePreview[];
  condition?: CardChoiceCondition;
  effects: CardChoiceEffects;
}

export interface ExploreCardDefV2 {
  id: string;
  pool: CardPool;
  regionIds?: string[];
  kind: 'event' | 'encounter' | 'landmark' | 'anomaly';
  tags: string[];
  weight: number;
  isTail?: boolean;
  onceFlag?: string;
  /** 同一采集点共用的下次可采日期（游戏内天数）。 */
  harvestKey?: string;
  cooldownRuns?: number;
  minTimePhase?: 'day' | 'dusk' | 'night';
  condition?: {
    maxOuterwearDurability?: number;
    minPollution?: number;
    minWeightRatio?: number;
    requiresNoahAwake?: boolean;
    requiresNoahComa?: boolean;
    requiresFlag?: string;
    notFlag?: string;
  };
  title: string;
  body: string;
  choices: ExploreChoiceDef[];
}

/* ================= 6. 宿舍六分区 + 室外六区 + 流亡点 ================= */

export type TraitId = 'water_saver' | 'salvage_hand' | 'route_savvy' | 'dismantle_craft' | 'mana_focus' | 'high_watch';

export interface RegionMetaDef {
  id: string;
  nodeId: string;
  name: string;
  findings: string;
  risk: string;
  indoor: boolean;
  listedInHall?: boolean;
  requiredItemId?: string;
  landmarkCardId: string;
  landmarkName: string;
  trait?: TraitId;
  traitName?: string;
  traitDesc?: string;
  landmarkLoot: { itemId: string; count: number }[];
  landmarkFragment?: string;
  fiftySupply: { itemId: string; count: number }[];
}

export const REGIONS_META: RegionMetaDef[] = [
  {
    id: 'water_room',
    nodeId: 'region_water_room',
    name: '公共水房与洗衣间',
    findings: '清水、麻布',
    risk: '地面湿滑',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'wm_valve',
    landmarkName: '暗漏的检修水阀',
    trait: 'water_saver',
    traitName: '节水习惯',
    traitDesc: '日常饮水与擦拭照护消耗降低（照护免水，饮水收益提升）。',
    landmarkLoot: [{ itemId: 'clean_water', count: 2 }, { itemId: 'coarse_soap', count: 1 }, { itemId: 'clean_linen', count: 2 }],
    fiftySupply: [{ itemId: 'clean_water', count: 1 }, { itemId: 'clean_linen', count: 1 }],
  },
  {
    id: 'corridor_dorm',
    nodeId: 'region_corridor_dorm',
    name: '公共走廊与空寝室',
    findings: '布料、干粮',
    risk: '转角视野受阻',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'cr_room307',
    landmarkName: '307 寝室',
    trait: 'salvage_hand',
    traitName: '翻找熟手',
    traitDesc: '拾荒事件更易额外翻出轻质材料。',
    landmarkLoot: [{ itemId: 'spare_coat', count: 1 }, { itemId: 'mat_tape', count: 2 }, { itemId: 'scrap_cloth', count: 3 }, { itemId: 'rations', count: 2 }],
    fiftySupply: [{ itemId: 'scrap_cloth', count: 2 }, { itemId: 'rations', count: 1 }],
  },
  {
    id: 'keeper_room',
    nodeId: 'region_keeper_room',
    name: '宿管值班室与信件房',
    findings: '信件、旧包裹',
    risk: '柜锁容易发出响动',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'kp_safe_box',
    landmarkName: '值班室暗格',
    trait: 'route_savvy',
    traitName: '熟知动线',
    traitDesc: '室内外转移与撤离的额外时间消耗降低。',
    landmarkLoot: [{ itemId: 'dorm_spare_key', count: 1 }, { itemId: 'parcel_old', count: 1 }, { itemId: 'stone_shard', count: 2 }],
    landmarkFragment: 'frag_patrol_1',
    fiftySupply: [{ itemId: 'parcel_old', count: 1 }],
  },
  {
    id: 'boiler_room',
    nodeId: 'region_boiler_room',
    name: '地下储藏室与供暖炉房',
    findings: '金属、旧灯芯',
    risk: '炉房光线昏暗',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'bl_sewer_map',
    landmarkName: '地下排水渠道草图',
    trait: 'dismantle_craft',
    traitName: '拆解巧手',
    traitDesc: '随身拆解耗时缩短 40%，部分拆解额外产出一件轻材料。',
    landmarkLoot: [{ itemId: 'heater_furnace', count: 1 }, { itemId: 'mat_metal', count: 2 }, { itemId: 'mat_copper', count: 2 }],
    fiftySupply: [{ itemId: 'mat_metal', count: 1 }, { itemId: 'scrap_lampcore', count: 1 }],
  },
  {
    id: 'study_room',
    nodeId: 'region_study_room',
    name: '公共自习室与旧书角',
    findings: '纸张、魔石碎屑',
    risk: '书架间过道狭窄',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'sr_notes',
    landmarkName: '积灰的推演笔记',
    trait: 'mana_focus',
    traitName: '魔力收束',
    traitDesc: '战斗与事件中主动术式基础消耗降低 2 点魔力。',
    landmarkLoot: [{ itemId: 'observation_notes', count: 1 }, { itemId: 'mat_paper', count: 3 }],
    landmarkFragment: 'frag_tower_2',
    fiftySupply: [{ itemId: 'mat_paper', count: 2 }, { itemId: 'stone_shard', count: 1 }],
  },
  {
    id: 'rooftop',
    nodeId: 'region_rooftop',
    name: '楼顶天台与蓄水池',
    findings: '清水、魔石碎屑',
    risk: '风大，水池边湿滑',
    indoor: true,
    listedInHall: true,
    landmarkCardId: 'rt_fog_map',
    landmarkName: '校园周边雾潮草图',
    requiredItemId: 'dorm_spare_key',
    trait: 'high_watch',
    traitName: '高处观望',
    traitDesc: '可以看清几处室外地点的危险，远处观测所需的时间减半。',
    landmarkLoot: [{ itemId: 'clean_water', count: 2 }, { itemId: 'stone_shard', count: 2 }, { itemId: 'mat_copper', count: 2 }],
    landmarkFragment: 'frag_tower_3',
    fiftySupply: [{ itemId: 'stone_shard', count: 1 }, { itemId: 'clean_water', count: 1 }],
  },
  {
    id: 'dorm_outskirts',
    nodeId: 'dorm_outskirts',
    name: '宿舍楼外围',
    findings: '净化草、魔石碎屑',
    risk: '后墙有野犬出没',
    indoor: false,
    landmarkCardId: 'os_lamp_pile',
    landmarkName: '杂物堆里的旧提灯',
    landmarkLoot: [{ itemId: 'scrap_lampcore', count: 2 }, { itemId: 'stone_shard', count: 2 }, { itemId: 'mat_metal', count: 1 }],
    landmarkFragment: 'frag_patrol_2',
    fiftySupply: [{ itemId: 'herb', count: 1 }, { itemId: 'stone_shard', count: 1 }],
  },
  {
    id: 'campus_shop',
    nodeId: 'campus_shop',
    name: '校园小卖部',
    findings: '牛奶、干粮',
    risk: '货架间有抓挠声',
    indoor: false,
    landmarkCardId: 'shop_back_medkit',
    landmarkName: '暗仓门缝里的急救木箱',
    landmarkLoot: [{ itemId: 'distilled_water', count: 2 }, { itemId: 'milk', count: 1 }, { itemId: 'rations', count: 2 }, { itemId: 'bandage', count: 1 }],
    landmarkFragment: 'frag_parcel_2',
    fiftySupply: [{ itemId: 'milk', count: 1 }, { itemId: 'rations', count: 1 }],
  },
  {
    id: 'teaching_corridor',
    nodeId: 'teaching_corridor',
    name: '教学楼走廊',
    findings: '晶体、魔石碎屑',
    risk: '魔石灯忽明忽暗',
    indoor: false,
    landmarkCardId: 'teach_fog_cluster',
    landmarkName: '浓雾凝结的异常晶簇',
    landmarkLoot: [{ itemId: 'pure_crystal', count: 2 }, { itemId: 'stone_shard', count: 3 }, { itemId: 'mat_copper', count: 1 }],
    landmarkFragment: 'frag_tower_1',
    fiftySupply: [{ itemId: 'pure_crystal', count: 1 }],
  },
  {
    id: 'shed_yard',
    nodeId: 'region_shed_yard',
    name: '后勤棚屋与杂物院',
    findings: '油布、金属',
    risk: '堆叠的杂物容易滑落',
    indoor: false,
    landmarkCardId: 'sy_cart',
    landmarkName: '旧木制手推车与油布棚',
    landmarkLoot: [{ itemId: 'waxed_cloth', count: 2 }, { itemId: 'mat_tape', count: 3 }, { itemId: 'mat_metal', count: 3 }, { itemId: 'resin_glue', count: 1 }],
    fiftySupply: [{ itemId: 'waxed_cloth', count: 1 }, { itemId: 'mat_metal', count: 1 }],
  },
  {
    id: 'clinic_wing',
    nodeId: 'region_clinic_wing',
    name: '校医室侧翼',
    findings: '药草、绷带',
    risk: '地上有碎玻璃',
    indoor: false,
    landmarkCardId: 'cw_cabinet',
    landmarkName: '校医室配药木柜',
    landmarkLoot: [{ itemId: 'distilled_water', count: 3 }, { itemId: 'bandage', count: 3 }, { itemId: 'herb', count: 3 }, { itemId: 'mint_pack', count: 1 }],
    landmarkFragment: 'frag_parcel_1',
    fiftySupply: [{ itemId: 'distilled_water', count: 1 }, { itemId: 'bandage', count: 1 }],
  },
  {
    id: 'bleachers',
    nodeId: 'region_bleachers',
    name: '操场看台与旧器材库',
    findings: '绳线、油布',
    risk: '野犬活动频繁',
    indoor: false,
    landmarkCardId: 'bl_whistle',
    landmarkName: '器材库深处的铜哨箱',
    landmarkLoot: [{ itemId: 'brass_whistle', count: 1 }, { itemId: 'mat_tape', count: 3 }, { itemId: 'waxed_cloth', count: 2 }, { itemId: 'wooden_stick', count: 1 }],
    fiftySupply: [{ itemId: 'mat_tape', count: 2 }],
  },
  {
    id: 'back_lot',
    nodeId: 'region_back_lot',
    name: '校园后的空地',
    findings: '脚印、杂草',
    risk: '距离宿舍较远，雾气浓重',
    indoor: false,
    landmarkCardId: '',
    landmarkName: '背风的墙根',
    landmarkLoot: [],
    fiftySupply: [],
  },
  {
    id: 'drain_stone_room',
    nodeId: 'exile_drain_room',
    name: '旧排水石室 · 临时死角',
    findings: '清水、干粮',
    risk: '排水渠边潮湿',
    indoor: true,
    landmarkCardId: 'ex_drain_cache',
    landmarkName: '排水渠拐角的旧补给龛',
    landmarkLoot: [{ itemId: 'rations', count: 2 }, { itemId: 'clean_water', count: 2 }, { itemId: 'stone_shard', count: 2 }],
    fiftySupply: [{ itemId: 'clean_water', count: 1 }, { itemId: 'rations', count: 1 }],
  },
];

export function regionMetaById(regionId: string): RegionMetaDef | undefined {
  return REGIONS_META.find((r) => r.id === regionId);
}

export function regionMetaByNodeId(nodeId: string): RegionMetaDef | undefined {
  return REGIONS_META.find((r) => r.nodeId === nodeId);
}

export const EXPLORE_REGION_IDS: ReadonlySet<string> = new Set(REGIONS_META.map((r) => r.id));

/* ================= 7. 配方表（材质全部合规：无电、无现代工业包装） ================= */

export const CRAFT_RECIPES: CraftRecipeDef[] = [
  // —— 拆解 ——
  {
    id: 'disassemble_scrap_cloth',
    tab: 'disassemble',
    name: '破旧衣物碎片',
    timeCostMins: 8,
    inputs: [{ itemId: 'scrap_cloth', count: 1 }],
    outputs: [{ itemId: 'mat_cloth', count: 2 }, { itemId: 'mat_tape', count: 1 }],
    desc: '拆出碎布和麻绳，更轻省地方。',
  },
  {
    id: 'disassemble_device',
    tab: 'disassemble',
    name: '碎裂的铁皮提灯',
    timeCostMins: 12,
    inputs: [{ itemId: 'scrap_device', count: 1 }],
    outputs: [{ itemId: 'mat_metal', count: 2 }, { itemId: 'mat_tape', count: 1 }],
    desc: '拆出铁片、铜件和麻绳。',
  },
  {
    id: 'disassemble_lampcore',
    tab: 'disassemble',
    name: '废魔导灯芯',
    timeCostMins: 10,
    inputs: [{ itemId: 'scrap_lampcore', count: 1 }],
    outputs: [{ itemId: 'mat_dust', count: 2 }, { itemId: 'mat_copper', count: 1 }],
    desc: '敲出魔石粉和铜件。',
  },
  {
    id: 'disassemble_wood',
    tab: 'disassemble',
    name: '散架的木制器具',
    timeCostMins: 12,
    inputs: [{ itemId: 'scrap_wood', count: 1 }],
    outputs: [{ itemId: 'waxed_cloth', count: 1 }, { itemId: 'resin_glue', count: 1 }, { itemId: 'mat_tape', count: 1 }],
    desc: '拆出油布、松脂胶和麻绳。',
  },
  // —— 合成与修补 ——
  {
    id: 'repair_outerwear',
    tab: 'repair',
    name: '修补外套',
    timeCostMins: 20,
    portableToolReq: 'sewing_kit',
    inputs: [{ itemId: 'mat_cloth', count: 2 }, { itemId: 'mat_tape', count: 1 }],
    outputs: [],
    repairSlot: 'outerwear',
    repairDurability: 45,
    desc: '耐久 +45。修回 25 以上时恢复一半护雾。',
  },
  {
    id: 'repair_top',
    tab: 'repair',
    name: '修补上衣',
    timeCostMins: 15,
    portableToolReq: 'sewing_kit',
    inputs: [{ itemId: 'mat_cloth', count: 2 }],
    outputs: [],
    repairSlot: 'top',
    repairDurability: 40,
    desc: '耐久 +40。',
  },
  {
    id: 'repair_bottom',
    tab: 'repair',
    name: '修补下装',
    timeCostMins: 15,
    portableToolReq: 'sewing_kit',
    inputs: [{ itemId: 'mat_cloth', count: 2 }],
    outputs: [],
    repairSlot: 'bottom',
    repairDurability: 40,
    desc: '耐久 +40。',
  },
  {
    id: 'repair_shoes',
    tab: 'repair',
    name: '修补鞋子',
    timeCostMins: 12,
    portableToolReq: 'sewing_kit',
    inputs: [{ itemId: 'mat_cloth', count: 1 }, { itemId: 'mat_tape', count: 1 }],
    outputs: [],
    repairSlot: 'shoes',
    repairDurability: 35,
    desc: '耐久 +35。',
  },
  {
    id: 'craft_reinforced_stick',
    tab: 'repair',
    name: '加固短杖',
    timeCostMins: 15,
    inputs: [{ itemId: 'wooden_stick', count: 1 }, { itemId: 'mat_metal', count: 1 }, { itemId: 'mat_tape', count: 1 }],
    outputs: [{ itemId: 'reinforced_stick', count: 1 }],
    desc: '伤害更高，保留击退效果。',
  },
  {
    id: 'craft_glimmer_staff',
    tab: 'repair',
    name: '微光导棍',
    timeCostMins: 25,
    unlockFlag: 'craft_glimmer_staff_unlocked',
    inputs: [{ itemId: 'reinforced_stick', count: 1 }, { itemId: 'mat_copper', count: 1 }, { itemId: 'mat_dust', count: 2 }],
    outputs: [{ itemId: 'glimmer_staff', count: 1 }],
    desc: '普攻附带驱散雾气效果。',
  },
  // —— 烹饪与药剂 ——
  {
    id: 'cook_warm_milk',
    tab: 'alchemy',
    name: '温热牛奶',
    timeCostMins: 8,
    portableToolReq: ['burner', 'heater_furnace'],
    inputs: [{ itemId: 'milk', count: 1 }],
    outputs: [{ itemId: 'warm_milk', count: 1 }],
    desc: '补水和营养，也能喂给昏迷的诺亚。',
  },
  {
    id: 'cook_hot_meal',
    tab: 'alchemy',
    name: '热杂粮粥',
    timeCostMins: 15,
    portableToolReq: ['burner', 'heater_furnace'],
    inputs: [{ itemId: 'rations', count: 1 }, { itemId: 'clean_water', count: 1 }],
    outputs: [{ itemId: 'hot_meal', count: 1 }],
    desc: '比干嚼粗饼更顶饿、补营养。',
  },
  {
    id: 'cook_stew',
    tab: 'alchemy',
    name: '腌肉炖菜',
    timeCostMins: 18,
    portableToolReq: ['burner', 'heater_furnace'],
    inputs: [{ itemId: 'jerky', count: 1 }, { itemId: 'clean_water', count: 1 }],
    outputs: [{ itemId: 'hot_meal', count: 1 }],
    desc: '恢复更多营养。',
  },
  {
    id: 'craft_fog_powder',
    tab: 'alchemy',
    name: '微光驱雾粉',
    timeCostMins: 10,
    portableToolReq: 'mortar',
    inputs: [{ itemId: 'mat_dust', count: 2 }, { itemId: 'herb', count: 1 }],
    outputs: [{ itemId: 'fog_powder', count: 1 }],
    desc: '战斗中撒出可清零雾气并削减破绽。',
  },
  {
    id: 'craft_mana_potion',
    tab: 'alchemy',
    name: '魔力回复剂',
    timeCostMins: 12,
    inputs: [{ itemId: 'distilled_water', count: 1 }, { itemId: 'mat_dust', count: 2 }],
    outputs: [{ itemId: 'mana_potion', count: 1 }],
    desc: '饮用后回复 30 点魔力。',
  },
  {
    id: 'craft_fog_cure',
    tab: 'alchemy',
    name: '恢复药剂',
    timeCostMins: 15,
    unlockFlag: 'vera_recipe_unlocked',
    inputs: [{ itemId: 'herb', count: 1 }, { itemId: 'distilled_water', count: 1 }],
    outputs: [{ itemId: 'fog_cure', count: 1 }],
    desc: '可以让人好受一些的药剂。',
  },
];

/* ================= 配置表：轻构筑术式 ================= */

export const MICRO_BOLT_COST = 8;

export const ARCHETYPE_SPELLS: ArchetypeSpellDef[] = [
  {
    id: 'micro_bolt',
    name: '微光冲击',
    kind: 'active',
    mpCost: MICRO_BOLT_COST,
    shortTag: '驱雾·破绽-1',
    combatDesc: '驱散聚雾。命中雾蚀生物时削减 1 格破绽，可打断蓄力。',
    eventTag: '驱散暗雾',
  },
  {
    id: 'radiant_ward',
    name: '光耀护幕',
    kind: 'active',
    unlockFlag: 'spell_radiant_ward',
    mpCost: 7,
    shortTag: '护幕减伤',
    combatDesc: '净化 2 点污染，减轻本回合伤害与受击污染。贴身可用。',
    eventTag: '护幕穿雾',
  },
  {
    id: 'dispel_pulse',
    name: '驱雾震荡',
    kind: 'active',
    unlockFlag: 'spell_dispel_pulse',
    mpCost: 12,
    shortTag: '破绽-2·清雾',
    combatDesc: '削减 2 格破绽，打断蓄力并驱散聚雾。',
    eventTag: '震荡碎晶',
  },
  {
    id: 'silent_step',
    name: '静默步',
    kind: 'passive',
    unlockFlag: 'passive_silent_step',
    mpCost: 0,
    shortTag: '低噪',
    combatDesc: '减少追踪，普通撤退成功率由 80% 提高至 95%。',
    eventTag: '悄然绕行',
  },
  {
    id: 'field_salvage',
    name: '快速拆拣',
    kind: 'passive',
    unlockFlag: 'passive_field_salvage',
    mpCost: 0,
    shortTag: '拾荒',
    combatDesc: '缩短探索翻找、拆解与修补的耗时。',
    eventTag: '快速拆拣',
  },
];

export const SPELL_UNLOCK_ALIASES: Record<string, string[]> = {
  spell_dispel_pulse: ['spell_dispel_pulse', 'spell_dispels_pulse'],
  spell_radiant_ward: ['spell_radiant_ward'],
};

type SpellKnowledge = { player: { flags: Record<string, unknown> }; learnedSpells?: string[] };
type ArchetypeSlots = { actives: string[]; passive: string };

export function canonicalSpellId(id: string): string {
  return id === 'glimmer_bolt' ? 'micro_bolt' : id;
}

export function isSpellUnlocked(s: SpellKnowledge, def: ArchetypeSpellDef): boolean {
  if (!def.unlockFlag) return true;
  const keys = SPELL_UNLOCK_ALIASES[def.unlockFlag] ?? [def.unlockFlag];
  return keys.some((k) => Boolean(s.player.flags[k])) || Boolean(s.learnedSpells?.some((id) => canonicalSpellId(id) === def.id));
}

export const DEFAULT_ACTIVE_SLOTS: string[] = ['micro_bolt', ''];
export const DEFAULT_PASSIVE_SLOT = '';

/** 读档、整备、卡牌与战斗共用。保留空位，避免把第二槽当成第一槽。 */
export function equippedArchetypes(s: SpellKnowledge & { archetypeSlots?: ArchetypeSlots }): ArchetypeSlots {
  const valid = (id: string, kind: ArchetypeSpellDef['kind']) => {
    const spell = ARCHETYPE_SPELLS.find((def) => def.id === canonicalSpellId(id) && def.kind === kind);
    return spell && isSpellUnlocked(s, spell) ? spell.id : '';
  };
  const slots = s.archetypeSlots?.actives ?? DEFAULT_ACTIVE_SLOTS;
  const first = valid(slots[0], 'active');
  const second = valid(slots[1], 'active');
  return {
    actives: [first, second === first ? '' : second],
    passive: valid(s.archetypeSlots?.passive ?? DEFAULT_PASSIVE_SLOT, 'passive'),
  };
}

/* ================= 配置表：残页线索组 ================= */

export const LORE_FRAGMENT_SETS: LoreFragmentSetDef[] = [
  {
    setId: 'set_tower_night',
    title: '开学典礼上的异常读数',
    fragmentIds: ['frag_tower_1', 'frag_tower_2', 'frag_tower_3'],
    targetRegionId: 'teaching_corridor',
    unlockCardId: 'hidden_tower_record',
    rewardHint: '记录着聚能环失控前的异常读数。',
  },
  {
    setId: 'set_parcel_route',
    title: '校门驿站包裹去向',
    fragmentIds: ['frag_parcel_1', 'frag_parcel_2'],
    targetRegionId: 'campus_shop',
    unlockCardId: 'hidden_sorting_corner',
    rewardHint: '驿站包裹单上的地址被人用炭笔圈了一遍又一遍。',
  },
  {
    setId: 'set_night_patrol',
    title: '宿管夜巡值班本',
    fragmentIds: ['frag_patrol_1', 'frag_patrol_2'],
    targetRegionId: 'dorm_outskirts',
    unlockCardId: 'hidden_guard_stash',
    rewardHint: '夜巡值班员在值班室暗格里留过后手。',
  },
];

/** 可捡到的极轻生活小物件（触发简短对话） */
export const SOUVENIR_ITEMS = ['souvenir_bookmark', 'souvenir_mint', 'souvenir_badge'] as const;

/* ================= 配置表：莉娜市集与霍尔预警 ================= */

export const LINA_DEMAND_POOL: string[] = ['mat_cloth', 'mat_tape', 'mat_dust', 'mat_metal', 'stone_shard', 'herb', 'clean_water'];
export const LINA_OFFER_POOL: string[] = ['mat_tape', 'mat_cloth', 'stone_shard', 'scrap_cloth', 'parcel_old', 'mat_metal'];

export const HORL_MODIFIER_LABEL: Record<RegionDayModifier, string> = {
  normal: '雾情平稳',
  dense_fog: '浓雾中易发现线索',
  high_threat: '兽群活跃的倾向',
  rich_loot: '物资散落的倾向',
  rare_trace: '异常痕迹频现',
};
