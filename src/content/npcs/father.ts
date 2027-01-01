import type { NpcDefinition } from '../../core/npc/types';
import { FATHER_SCHEDULE } from '../homecoming/schedules';
export default { id: 'father', name: '爸爸', gender: 'male', romanceable: false, noAttitude: true, descriptionKey: 'ai_homecoming.npc.father.desc', schedule: FATHER_SCHEDULE } satisfies NpcDefinition;
