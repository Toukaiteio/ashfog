import type { AttitudeCapId, AttitudeStageId } from '../relationship/AttitudeSystem';

export type NpcGender = 'male' | 'female' | 'other';

/** 旧存档兼容保留旧关系值；新系统统一写入态度阶段 id */
export type NpcRelationship =
  | 'friend'
  | 'above_friend'
  | 'like'
  | 'adore'
  | 'stranger'
  | 'acquaintance'
  | 'close'
  | 'partner'
  | 'disliked';

export type NpcStatus = 'normal' | 'missing' | 'injured' | 'dead' | 'estranged' | 'coma';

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
 * 态度系统：attitude 为 0~100 的内部小数，unlockedCaps 记录单向上限锁；
 * affection / relationship 为兼容旧接口的镜像字段（affection = floor(attitude)，relationship = 阶段 id）。
 */
export interface NpcRuntimeState {
  id: string;
  met: boolean;
  /** 单向态度值（0~100，内部保留小数） */
  attitude: number;
  /** 当前态度阶段（friend / above_friend / like / adore） */
  attitudeStage: AttitudeStageId;
  /** 各上限锁解锁状态（cap_friend_60 / cap_like_95 / 预留 cap_above_70） */
  unlockedCaps: Partial<Record<AttitudeCapId, boolean>> & Record<string, boolean>;
  /** 兼容旧接口：态度展示整数（floor(attitude)） */
  affection: number;
  /** 与 attitudeStage 同步的阶段 id（兼容旧字段名） */
  relationship: NpcRelationship;
  /** 当前是否同行 */
  isCompanion: boolean;
  status: NpcStatus;
  /** 永久离场：后续触发器、随机遭遇、同伴邀请与专属彩蛋掉落永久跳过该 NPC */
  permanentlyRemoved?: boolean;
  flags: Record<string, boolean | number | string>;
}
