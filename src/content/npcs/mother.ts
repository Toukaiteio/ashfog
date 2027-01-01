import type { NpcDefinition } from '../../core/npc/types';
import { MOTHER_SCHEDULE } from '../homecoming/schedules';
export default { id: 'mother', name: '妈妈', gender: 'female', romanceable: false, noAttitude: true, descriptionKey: 'ai_homecoming.npc.mother.desc', schedule: MOTHER_SCHEDULE } satisfies NpcDefinition;
