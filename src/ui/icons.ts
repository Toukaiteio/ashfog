/**
 * 全局唯一图标注册表（定稿几何线稿 SVG）。
 * 所有定稿图标严格使用统一 viewBox="0 0 24 24"、fill="none"、stroke="currentColor"、
 * stroke-width="1.5"、stroke-linecap="square"、stroke-linejoin="miter"，不含 defs/渐变/滤镜/Emoji。
 */

export const ICONS = {
  // 饱食 / 餐碗
  food: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M3 10h18a9 9 0 0 1-18 0zM7 21h10M8 3v3m4-4v4m4-3v3"/></svg>`,
  // 水分 / 水滴
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12zM8 15a4 4 0 0 0 4 4"/></svg>`,
  // 营养 / 叶片
  leaf: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M5 19C1 10 8 3 21 3c0 13-7 20-16 16zM3 21 16 8"/></svg>`,
  // 伴侣 / 爱心
  heart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M12 20 3.8 12a5.2 5.2 0 0 1 7.4-7.3l.8.8.8-.8a5.2 5.2 0 0 1 7.4 7.3L12 20z"/></svg>`,
  // 魔石灯 / Buff
  lamp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M9 4h6M10 4v2h4V4M7 8h10l-1.5 10h-7L7 8zM8 21h8M12 11v4"/></svg>`,
  // 校医应急箱
  medkit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="7" width="18" height="13"/><path d="M9 7V4h6v3M12 10.5v6M9 13.5h6"/></svg>`,
  // 传单 / 线索便条
  note: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M5 3h10l4 4v14H5V3zM15 3v4h4M8 11h8M8 15h5"/></svg>`,
  // 自动贩卖机
  vending: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="5" y="2" width="14" height="20"/><rect x="8" y="5" width="8" height="8"/><path d="M8 16h5M16 16h1M8 19h8"/></svg>`,
  // 危险动静 / 雾蚀野犬
  beast: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M12 3L2 20h20L12 3zM12 10v4M12 17h.01"/></svg>`,
  // 锁定 / 需前置条件
  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="5" y="11" width="14" height="10"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  // 已清空
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 12l5 5L20 6"/></svg>`,
  // 剧情推进（小尺寸 45° 非重叠碎裂小正方形向右箭头，与按钮右侧定稿装饰同构）
  choice_next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="1.9" y="5.9" width="2.2" height="2.2" transform="rotate(45 3 7)" fill="currentColor" fill-opacity="0.45" stroke="none"/><rect x="1.9" y="15.9" width="2.2" height="2.2" transform="rotate(45 3 17)" fill="currentColor" fill-opacity="0.45" stroke="none"/><rect x="6.4" y="10.4" width="3.2" height="3.2" transform="rotate(45 8 12)" fill="currentColor" fill-opacity="0.6" stroke="none"/><rect x="10.9" y="4.9" width="4.2" height="4.2" transform="rotate(45 13 7)" fill="currentColor" fill-opacity="0.82" stroke="none"/><rect x="10.9" y="14.9" width="4.2" height="4.2" transform="rotate(45 13 17)" fill="currentColor" fill-opacity="0.72" stroke="none"/><rect x="15.7" y="9.7" width="4.6" height="4.6" transform="rotate(45 18 12)" fill="currentColor" stroke="none"/></svg>`,
  // 重大剧情影响
  choice_skull: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M7 21v-3.5C4.2 16.6 2.5 14.3 2.5 11a9.5 8.5 0 0 1 19 0c0 3.3-1.7 5.6-4.5 6.5V21zM10.3 18.5V21m3.4-2.5V21"/><g fill="currentColor" stroke="none"><circle cx="8" cy="11.5" r="2.3"/><circle cx="16" cy="11.5" r="2.3"/><path d="M12 13.5l-1.6 3h3.2z"/></g></svg>`,
  // 意图：攻击/扑咬
  intent_attack: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M19 5L5 19M14 5h5v5M5 14v5h5"/></svg>`,
  // 意图：蓄力重击
  intent_charge: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M13 3L4 14h7l-1 7 9-11h-7l1-7z"/></svg>`,
  // 意图：逼近/位移
  intent_move: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  // 距离：拉开 / 贴身通用标尺
  distance_icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/></svg>`,
  // 随身整备 / 工具
  craft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M14.5 6.5a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.1-5.1a4 4 0 0 0 5.2-5.4l-2.5 2.5-3-3 2.5-2.5z"/></svg>`,
  // 图鉴 / 展开书页
  codex: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3V5zM12 7v14"/></svg>`,
  // 保存 / 软盘
  save: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 4h13l3 3v13H4V4zM8 4v5h7V4M8 20v-6h8v6"/></svg>`,
  // 存档 / 归档抽屉
  saves: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="4" width="18" height="5"/><path d="M5 9v11h14V9M9 13h6"/></svg>`,
  // 时间 / 昼夜时钟
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>`,
  // 设置 / 齿轮
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg>`,
  // 标题 / 返回主界面
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M3 11l9-8 9 8M5.5 9.5V20h13V9.5M9.5 20v-5.5h5V20"/></svg>`,
  // 音效开启
  sound_on: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 9v6h4l5 4V5L8 9H4zM16 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10"/></svg>`,
  // 音效静音
  sound_off: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6"/></svg>`,
  // 装备栏位：手持
  slot_hand: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M18 4l2 2-11 11-4 1 1-4L17 3zM14 7l3 3"/></svg>`,
  // 装备栏位：背包
  slot_backpack: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M9 6V4h6v2"/><rect x="5" y="6" width="14" height="15"/><path d="M5 12h14M9 12v3h6v-3"/></svg>`,
  // 装备栏位：外套
  slot_outerwear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M8 4l-4 3v6h3v7h10v-7h3V7l-4-3-2 3h-4L8 4zM12 7v13"/></svg>`,
  // 装备栏位：上装
  slot_top: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M8 4h8l4 4-3 3-1-1v10H8V10l-1 1-3-3 4-4zM10 4a2 2 0 0 0 4 0"/></svg>`,
  // 装备栏位：下装
  slot_bottom: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M6 4h12v16h-4.5l-1.5-9-1.5 9H6V4zM6 8h12"/></svg>`,
  // 装备栏位：鞋履
  slot_shoes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><path d="M5 8v9h15v-3l-5-2-2-4H5zM5 14h15"/></svg>`,
  // 装备栏位：配饰
  slot_accessory: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><circle cx="12" cy="14" r="5"/><path d="M9 4l3 5 3-5"/></svg>`,
  // 特殊礼盒
  gift_box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="8" width="18" height="4"/><rect x="5" y="12" width="14" height="9"/><path d="M12 8v13M12 8c0-2.5-3-4-4-2s1.5 2 4 2zm0 0c0-2.5 3-4 4-2s-1.5 2-4 2z"/></svg>`,
  // 队伍 / 编队
  party: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-2.5A3.5 3.5 0 0 1 7 13h4a3.5 3.5 0 0 1 3.5 3.5V19"/><circle cx="17" cy="9" r="2.2"/><path d="M16 14h2a2.5 2.5 0 0 1 2.5 2.5V19"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;

export const ICON_ALIASES: Record<string, IconName> = {
  lamp: 'lamp',
  'cloud-fog': 'beast',
  cloud: 'lamp',
  flame: 'lamp',
  sparkle: 'lamp',
  lightning: 'lamp',
  heartbeat: 'medkit',
  bandage: 'medkit',
  pill: 'medkit',
  note: 'note',
  'book-open': 'codex',
  list: 'craft',
  package: 'note',
  archive: 'saves',
  users: 'party',
  party: 'party',
  scissors: 'note',
  scissors2: 'note',
  vending: 'vending',
  drop: 'water',
  bread: 'vending',
  'bowl-food': 'food',
  beer: 'vending',
  mug: 'vending',
  beast: 'beast',
  biohazard: 'beast',
  lock: 'lock',
  shield: 'lock',
  check: 'check',
  'arrow-right': 'choice_next',
  scales: 'check',
  leaf: 'leaf',
  wind: 'lamp',
  skull: 'beast',
  tent: 'lamp',
  clock: 'clock',
  'floppy-disk': 'save',
  'gear-six': 'settings',
  house: 'home',
  binoculars: 'lamp',
  'map-trifold': 'note',
  diamond: 'lamp',
  ticket: 'note',
  backpack: 'medkit',
  sound_on: 'sound_on',
  sound_off: 'sound_off',
} as const;

export function resolveIconName(name: string): IconName {
  if (name in ICONS) return name as IconName;
  return ICON_ALIASES[name] ?? 'lamp';
}

export function iconHtml(name: string): string {
  return ICONS[resolveIconName(name)];
}

export function iconMarkup(icon: IconName): string {
  return ICONS[icon];
}

/** 剧情推进按钮右侧装饰：基于 45° 斜交网格切分为大小不一且互不重叠的碎裂小正方形，由左向右递进（裁切在按钮内，随 currentColor 自动反色） */
export const CHOICE_NEXT_SHARDS_SVG = `<svg viewBox="0 0 120 46" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false"><rect x="52.2" y="1.2" width="7.6" height="7.6" transform="rotate(45 56 5)" fill="currentColor" fill-opacity="0.08"/><rect x="60.4" y="9.4" width="9.2" height="9.2" transform="rotate(45 65 14)" fill="currentColor" fill-opacity="0.11"/><rect x="70.6" y="19.6" width="6.8" height="6.8" transform="rotate(45 74 23)" fill="currentColor" fill-opacity="0.13"/><rect x="60.8" y="27.8" width="8.4" height="8.4" transform="rotate(45 65 32)" fill="currentColor" fill-opacity="0.10"/><rect x="52.8" y="37.8" width="6.4" height="6.4" transform="rotate(45 56 41)" fill="currentColor" fill-opacity="0.07"/><rect x="44.9" y="11.9" width="4.2" height="4.2" transform="rotate(45 47 14)" fill="currentColor" fill-opacity="0.08"/><rect x="54.0" y="21.0" width="4.0" height="4.0" transform="rotate(45 56 23)" fill="currentColor" fill-opacity="0.09"/><rect x="44.7" y="29.7" width="4.6" height="4.6" transform="rotate(45 47 32)" fill="currentColor" fill-opacity="0.07"/><rect x="68.7" y="-0.3" width="10.6" height="10.6" transform="rotate(45 74 5)" fill="currentColor" fill-opacity="0.15"/><rect x="78.9" y="9.9" width="8.2" height="8.2" transform="rotate(45 83 14)" fill="currentColor" fill-opacity="0.18"/><rect x="77.5" y="26.5" width="11.0" height="11.0" transform="rotate(45 83 32)" fill="currentColor" fill-opacity="0.16"/><rect x="69.3" y="36.3" width="9.4" height="9.4" transform="rotate(45 74 41)" fill="currentColor" fill-opacity="0.13"/><rect x="78.2" y="-8.8" width="9.6" height="9.6" transform="rotate(45 83 -4)" fill="currentColor" fill-opacity="0.12"/><rect x="78.6" y="45.6" width="8.8" height="8.8" transform="rotate(45 83 50)" fill="currentColor" fill-opacity="0.11"/><rect x="86.3" y="-0.7" width="11.4" height="11.4" transform="rotate(45 92 5)" fill="currentColor" fill-opacity="0.22"/><rect x="86.4" y="17.4" width="11.2" height="11.2" transform="rotate(45 92 23)" fill="currentColor" fill-opacity="0.26"/><rect x="88.0" y="37.0" width="8.0" height="8.0" transform="rotate(45 92 41)" fill="currentColor" fill-opacity="0.20"/><rect x="96.1" y="9.1" width="9.8" height="9.8" transform="rotate(45 101 14)" fill="currentColor" fill-opacity="0.27"/><rect x="97.3" y="28.3" width="7.4" height="7.4" transform="rotate(45 101 32)" fill="currentColor" fill-opacity="0.23"/><rect x="95.8" y="-9.2" width="10.4" height="10.4" transform="rotate(45 101 -4)" fill="currentColor" fill-opacity="0.19"/><rect x="95.6" y="44.6" width="10.8" height="10.8" transform="rotate(45 101 50)" fill="currentColor" fill-opacity="0.18"/><rect x="105.7" y="0.7" width="8.6" height="8.6" transform="rotate(45 110 5)" fill="currentColor" fill-opacity="0.30"/><rect x="104.3" y="17.3" width="11.4" height="11.4" transform="rotate(45 110 23)" fill="currentColor" fill-opacity="0.35"/><rect x="104.5" y="35.5" width="11.0" height="11.0" transform="rotate(45 110 41)" fill="currentColor" fill-opacity="0.28"/><rect x="113.4" y="8.4" width="11.2" height="11.2" transform="rotate(45 119 14)" fill="currentColor" fill-opacity="0.34"/><rect x="114.9" y="27.9" width="8.2" height="8.2" transform="rotate(45 119 32)" fill="currentColor" fill-opacity="0.29"/><rect x="114.1" y="-8.9" width="9.8" height="9.8" transform="rotate(45 119 -4)" fill="currentColor" fill-opacity="0.24"/><rect x="114.4" y="45.4" width="9.2" height="9.2" transform="rotate(45 119 50)" fill="currentColor" fill-opacity="0.22"/></svg>`;

/** 提示条右侧装饰：紧凑版 45° 非重叠碎裂小正方形，随 --codex-toast-accent 着色 */
export const TOAST_SHARDS_SVG = `<svg viewBox="0 0 80 56" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false"><rect x="25.8" y="7.8" width="4.4" height="4.4" transform="rotate(45 28 10)" fill="currentColor" fill-opacity="0.08"/><rect x="26.0" y="44.0" width="4.0" height="4.0" transform="rotate(45 28 46)" fill="currentColor" fill-opacity="0.07"/><rect x="33.9" y="15.9" width="6.2" height="6.2" transform="rotate(45 37 19)" fill="currentColor" fill-opacity="0.12"/><rect x="34.2" y="34.2" width="5.6" height="5.6" transform="rotate(45 37 37)" fill="currentColor" fill-opacity="0.10"/><rect x="42.3" y="6.3" width="7.4" height="7.4" transform="rotate(45 46 10)" fill="currentColor" fill-opacity="0.15"/><rect x="41.8" y="23.8" width="8.4" height="8.4" transform="rotate(45 46 28)" fill="currentColor" fill-opacity="0.18"/><rect x="42.6" y="42.6" width="6.8" height="6.8" transform="rotate(45 46 46)" fill="currentColor" fill-opacity="0.13"/><rect x="51.1" y="-2.9" width="7.8" height="7.8" transform="rotate(45 55 1)" fill="currentColor" fill-opacity="0.16"/><rect x="50.4" y="14.4" width="9.2" height="9.2" transform="rotate(45 55 19)" fill="currentColor" fill-opacity="0.22"/><rect x="51.0" y="33.0" width="8.0" height="8.0" transform="rotate(45 55 37)" fill="currentColor" fill-opacity="0.19"/><rect x="51.4" y="51.4" width="7.2" height="7.2" transform="rotate(45 55 55)" fill="currentColor" fill-opacity="0.14"/><rect x="59.6" y="5.6" width="8.8" height="8.8" transform="rotate(45 64 10)" fill="currentColor" fill-opacity="0.24"/><rect x="58.9" y="22.9" width="10.2" height="10.2" transform="rotate(45 64 28)" fill="currentColor" fill-opacity="0.28"/><rect x="59.5" y="41.5" width="9.0" height="9.0" transform="rotate(45 64 46)" fill="currentColor" fill-opacity="0.22"/><rect x="68.3" y="-3.7" width="9.4" height="9.4" transform="rotate(45 73 1)" fill="currentColor" fill-opacity="0.25"/><rect x="68.8" y="14.8" width="8.4" height="8.4" transform="rotate(45 73 19)" fill="currentColor" fill-opacity="0.29"/><rect x="68.1" y="32.1" width="9.8" height="9.8" transform="rotate(45 73 37)" fill="currentColor" fill-opacity="0.26"/><rect x="68.9" y="50.9" width="8.2" height="8.2" transform="rotate(45 73 55)" fill="currentColor" fill-opacity="0.20"/></svg>`;
