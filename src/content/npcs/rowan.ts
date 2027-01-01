import type { NpcDefinition } from '../../core/npc/types';
import { ROWAN_SCHEDULE } from '../homecoming/schedules';
export default { id: 'rowan', name: '罗文', gender: 'male', romanceable: false, noAttitude: true, descriptionKey: 'ai_homecoming.npc.rowan.desc', schedule: ROWAN_SCHEDULE } satisfies NpcDefinition;
