import type { LocaleTree } from '../../../core/i18n';

/**
 * Buff / 魔石灯续航 / 状态标签文案（命名空间 buff.*）。
 */
const messages = {
  lamp_shelter: {
    name: "魔石灯庇护",
    active: "魔石灯庇护 · 剩余 {hours}h",
    depleted: "魔石灯庇护 · 已失效",
    desc: "魔石灯能把灰雾挡在外面。修好沿路的设施，连回宿舍，就能在灯下休整。分灯使用各自的魔石，不消耗宿舍总灯的储备。",
  },
  extra_consumption: {
    name: "额外消耗",
    desc: "队伍中每有 1 名昏迷队友叠加 1 层：第 1 层污染增长 +50%、食物/水分/营养消耗 +10%、污染影响 +40%；每增加 1 层额外叠加污染增长 +50%、消耗 +2%、污染影响 +40%。",
  },
  magic_support: {
    name: "魔法支援",
    desc: "诺亚（苏醒）处于队伍中时生效（上限 1 层）：魔力消耗 -25%；每天第一次离开宿舍楼时有 4 项独立 25% 概率触发：食物与营养 +5、水分与营养 +5、魔力 +5、污染 -2。",
  },
  maid_noah: {
    name: "女仆诺亚",
    desc: "诺亚穿着女仆装且处于队伍中时生效（上限 1 层，与魔法支援同时生效）：食物/水分/营养消耗 -25%、魔力消耗 -15%；每天第一次离开宿舍楼时必定回复魔力 5 点并减少污染 2 点。",
  },
  status: {
    remaining_hours: "剩余 {hours}h",
    remaining_hours_minutes: "剩余 {hours}h {minutes}m",
    remaining_minutes_only: "剩余 {minutes}m",
    expires_label: "剩余时间：{value}",
    permanent: "持续时间：本次庇护持续生效",
    view_codex: "查看对应词条",
    status_label: "状态",
  },
  noah_corruption_label: "污染 {value} / {max}",
  actions: {
    care_noah: "照看昏迷的诺亚",
    open_storage: "打开储物箱",
    go_hall: "前往宿舍楼大厅",
    return_room: "回到自己的宿舍房间",
    inspect: "查看 / 闻一下",
  },
  storage: {
    title: "宿舍储物箱",
    bag: "随身背包",
    chest: "储物箱",
    deposit_all: "全部存入",
    withdraw_all: "全部取出",
    empty: "空的",
    to_chest: "存入",
    to_bag: "取出",
    close: "关闭",
  },
} satisfies LocaleTree;

export default messages;
