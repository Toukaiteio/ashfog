import type { NpcDefinition } from '../../core/npc/types';
import { MIRA_SCHEDULE } from '../homecoming/schedules';
export default { id: 'mira', name: '米拉', gender: 'female', romanceable: false, noAttitude: true, descriptionKey: 'ai_homecoming.npc.mira.desc', schedule: MIRA_SCHEDULE } satisfies NpcDefinition;
