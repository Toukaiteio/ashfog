import type { LocaleTree } from '../../../core/i18n';

/**
 * 成就文案（命名空间 achievement.*）。
 * 隐藏成就未解锁前不在界面展示详情。
 */
const messages = {
  entries: {
    pervert: {
      title: "变态",
      desc: "说出了不该说的话，彻底失去了诺亚的信任。",
    },
    listen_teacher: { title: "先听老师讲课" },
    barter_first: { title: "校内硬通货" },
    first_combat: { title: "第一次魔力实操" },
    heartbeat_skip: { title: "心跳漏了一拍" },
    physical_repair: { title: "物理修复大师" },
    shampoo_inspector: { title: "只是确认保质期" },
    unexpected_fit: {
      title: "意外合身",
      desc: "把那份特别的礼物送出去之后，第二天早上见到了意料之外的样子。",
    },
  },
  toast: {
    hidden_unlocked: "隐藏成就解锁 · {name}",
    unlocked: "成就解锁 · {name}",
  },
} satisfies LocaleTree;

export default messages;
