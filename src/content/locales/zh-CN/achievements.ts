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
  },
  toast: {
    hidden_unlocked: "隐藏成就解锁 · {name}",
    unlocked: "成就解锁 · {name}",
  },
} satisfies LocaleTree;

export default messages;
