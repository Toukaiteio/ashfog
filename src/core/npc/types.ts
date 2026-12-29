import type { AttitudeCapId, AttitudeStageId } from '../relationship/AttitudeSystem';
import type { Condition } from '../types';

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

export interface NpcScheduleSlot {
  /** 时段起始（24小时制 'HH:mm'，含） */
  start: string;
  /** 时段结束（24小时制 'HH:mm'，不含；支持跨夜） */
  end: string;
  /** 该时段所在区域/节点 id */
  locationId: string;
  /** 可选：该时段简短活动描述（供区域描述动态参考） */
  activity?: string;
}

export interface NpcScheduleRule {
  /** 规则标识（便于调试与测试） */
  id?: string;
  /** 生效条件（复用通用 Condition；不填则无条件命中） */
  when?: Condition;
  /** 该优先级生效时覆盖的时段表；命中首个匹配时段即生效 */
  slots: NpcScheduleSlot[];
}

export interface NpcSchedule {
  /** 睡眠时间（24小时制 'HH:mm'） */
  sleepTime: string;
  /** 起床时间（24小时制 'HH:mm'） */
  wakeTime: string;
  /** 优先级条件日程（从上到下判定，首个命中的规则及其时段生效） */
  priorities?: NpcScheduleRule[];
  /** 常规活动时间表（各时段所在区域，兜底） */
  slots: NpcScheduleSlot[];
}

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
  initialAffection?: number;
  /** 为 true 时该 NPC 不参与好感/态度系统，不展示态度计量条。 */
  noAttitude?: boolean;
  /** 作息与活动时间表（睡眠时间、起床时间、各时段所在区域） */
  schedule?: NpcSchedule;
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
