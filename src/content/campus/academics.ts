import type { EventChoice } from '../../core/types';
import { COURSES, type AcademicMode } from '../../core/systems/academics';

export function academicChoices(nodeId: string): EventChoice[] {
  const result: EventChoice[] = [];
  if (nodeId === 'campus_lecture_hall') result.push({
    id: 'academy_enroll', labelKey: 'academy.enroll', echoLog: false,
    condition: { all: [{ hasFlag: 'campus_restored' }, { not: { hasFlag: 'academy_enrolled' } }] },
    effects: [{ type: 'emitLog', keys: ['academy.notice_1', 'academy.notice_2'], clearBefore: true }],
    afterTextEffects: [{ type: 'setFlag', key: 'academy_enrolled', value: true }, { type: 'acceptQuest', questId: 'side_university_studies' }],
  });
  for (const c of COURSES) {
    const modes: AcademicMode[] = nodeId === 'region_study_room' ? ['study'] : nodeId === c.nodeId ? ['lesson', 'exam'] : [];
    for (const mode of modes) result.push({
      id: `academy_${c.id}_${mode}`, labelKey: `academy.${c.id}.${mode}_action`, echoLog: false,
      npcId: mode === 'study' ? undefined : c.teacher,
      condition: { all: [{ hasFlag: 'academy_enrolled' }, { academicSession: { courseId: c.id, mode } }] },
      visibleWhen: { hasFlag: 'academy_enrolled' },
      showWhenLocked: true, effects: [{ type: 'academicSession', courseId: c.id, mode }],
    });
  }
  if (nodeId === 'campus_lecture_hall') result.push({
    id: 'academy_graduate', labelKey: 'academy.graduate', echoLog: false,
    condition: { all: [...COURSES.map(c => ({ hasFlag: `course_${c.id}_passed` })), { not: { hasFlag: 'academy_completed' } }] },
    effects: [{ type: 'emitLog', key: 'academy.finished', clearBefore: true }],
    afterTextEffects: [{ type: 'setFlag', key: 'academy_completed', value: true }, { type: 'completeQuest', questId: 'side_university_studies' }],
  });
  return result;
}
