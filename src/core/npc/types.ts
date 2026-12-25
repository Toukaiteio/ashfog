export type NpcGender = 'male' | 'female' | 'other';

export type NpcRelationship = 'stranger' | 'acquaintance' | 'friend' | 'close' | 'partner' | 'disliked';

export type NpcStatus = 'normal' | 'missing' | 'injured' | 'dead' | 'estranged';

/**
 * NPC 静态定义（纯数据，注册于 src/content/npcs/*.ts）。
 * 通过 id 与运行时状态 NpcRuntimeState 关联。
 */
export interface NpcDefinition {
  id: string;
  name: string;
  gender: NpcGender;
  /** 是否可与玩家发展为“朋友之上（伴侣）”关系。通常仅异性 NPC 为 true，也支持特殊同性 NPC。 */
  romanceable: boolean;
  initialAffection: number;
  descriptionKey: string;
  tags?: string[];
}

/**
 * NPC 运行时状态（随存档序列化）。
 * affection 范围 -50 ~ 100，relationship 由好感度与 romanceable 自动推导（<= -20 为 disliked）。
 */
export interface NpcRuntimeState {
  id: string;
  met: boolean;
  affection: number;
  relationship: NpcRelationship;
  /** 当前是否同行 */
  isCompanion: boolean;
  status: NpcStatus;
  /** 永久离场：后续触发器、随机遭遇、同伴邀请与专属彩蛋掉落永久跳过该 NPC */
  permanentlyRemoved?: boolean;
  flags: Record<string, boolean | number | string>;
}
