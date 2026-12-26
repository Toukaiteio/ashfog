import type { LocaleTree } from '../../../core/i18n';

/**
 * Buff / 魔石灯续航 / 状态标签文案（命名空间 buff.*）。
 */
const messages = {
  lamp_shelter: {
    name: "魔石灯庇护",
    active: "魔石灯庇护 · 剩余 {hours}h",
    depleted: "魔石灯庇护 · 已失效",
    desc: "宿舍楼的魔石灯还能挡住外面的灰雾。在这里休息时，身体和诺亚的状况会慢慢好转。",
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
