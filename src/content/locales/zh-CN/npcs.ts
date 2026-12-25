import type { LocaleTree } from '../../../core/i18n';

/**
 * NPC 描述、好感阶段与状态文案。
 * 本文件无需手写命名空间前缀，加载器会按路径自动加上 `npc.*`。
 */
const messages = {
  noah: {
    desc: "奥兰大学的新生，主角的室友，待人细心温和。",
  },
  relationship: {
    disliked: "讨厌",
    stranger: "陌生",
    acquaintance: "认识",
    friend: "朋友",
    close: "亲近",
    partner: "伴侣",
  },
  status: {
    normal: "正常",
    missing: "失联",
    injured: "受伤",
    dead: "死亡",
    companion: "同行",
    estranged: "已决裂",
  },
  affection: "好感 {value}",
} satisfies LocaleTree;

export default messages;
