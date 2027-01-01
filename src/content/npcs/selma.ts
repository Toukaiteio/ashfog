import type { NpcDefinition } from '../../core/npc/types';
import { SELMA_SCHEDULE } from '../homecoming/schedules';
export default { id: 'selma', name: '瑟玛老师', gender: 'female', romanceable: false, noAttitude: true, descriptionKey: 'ai_homecoming.npc.selma.desc', schedule: SELMA_SCHEDULE } satisfies NpcDefinition;
