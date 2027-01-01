import { z } from 'zod';

/** 当前生效的状态效果（Buff / Debuff） */
export interface ActiveBuff {
  id: string;
  /** 获得/刷新时的游戏内时间（分钟） */
  appliedAt: number;
  /** 可选：若有时长限制则为到期游戏内时间；魔石灯庇护由燃料驱动不设 expiresAt */
  expiresAt?: number;
  /** 可选：叠加层数（如额外消耗） */
  stacks?: number;
}

export const ActiveBuffSchema = z.object({
  id: z.string().min(1),
  appliedAt: z.number(),
  expiresAt: z.number().optional(),
  stacks: z.number().int().positive().optional(),
});

export const BuffsStateSchema = z.array(ActiveBuffSchema);

/** Buff 静态定义：名称 / 描述复用 i18n，并绑定对应图鉴词条（保证每个 Buff 都有词条） */
export interface BuffDef {
  id: string;
  nameKey: string;
  descKey: string;
  /** 对应图鉴词条 id（type:slug），获得 Buff 时自动解锁 */
  glossaryId: string;
  /** 燃料来源：dormLamp 由 dormLampFuelHours 驱动，其余由 ActiveBuff.expiresAt 驱动 */
  fuel?: 'dormLamp';
}

export const BuffDefSchema = z.object({
  id: z.string().min(1),
  nameKey: z.string().min(1),
  descKey: z.string().min(1),
  glossaryId: z.string().min(3),
  fuel: z.enum(['dormLamp']).optional(),
});

export const LAMP_SHELTER_BUFF_ID = 'lamp_shelter';
/** 宿舍楼总魔石灯初始续航（小时） */
export const INITIAL_DORM_LAMP_FUEL_HOURS = 72;

/** 处于魔石灯庇护覆盖下的节点（宿舍房间、宿舍楼大厅） */
export const LAMP_SHELTER_NODE_IDS = new Set(['dorm_hub', 'dorm_hall', 'dorm_304']);

export function isInLampShelterLocation(locationId: string): boolean {
  if (LAMP_SHELTER_NODE_IDS.has(locationId) || locationId === 'exile_drain_room') return true;
  return ['region_water_room', 'region_corridor_dorm', 'region_keeper_room', 'region_boiler_room', 'region_study_room'].includes(locationId);
}
