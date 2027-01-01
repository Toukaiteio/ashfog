import type { Condition, EventChoice } from '../../core/types';
import { FESTIVALS, FESTIVAL_DATE_NPCS, FESTIVAL_PUBLIC_NODES, FESTIVAL_INVITE_NODES } from '../../core/systems/festivals';

export function festivalChoices(nodeId: string): EventChoice[] {
  if (!(FESTIVAL_INVITE_NODES as readonly string[]).includes(nodeId)) return [];
  const choices: EventChoice[] = [];
  for (const festival of FESTIVALS) {
    const visible: Condition[] = [{ phase: 'world' }, { hasFlag: 'prologue_completed' }, { festivalToday: festival.id }];
    if ((FESTIVAL_PUBLIC_NODES as readonly string[]).includes(nodeId)) choices.push({
      id: `festival_${festival.id}_celebrate`, labelKey: `festival.${festival.id}.celebrate_action`,
      echoLog: false, visibleWhen: { all: visible }, showWhenLocked: true,
      condition: { festivalActivity: { festivalId: festival.id, kind: 'celebrate' } },
      effects: [{ type: 'startFestivalActivity', festivalId: festival.id, kind: 'celebrate' }],
      afterTextEffects: [{ type: 'finishFestivalActivity' }],
      badges: [{ text: '30 分钟', tone: 'neutral' }, { text: '每年一次', tone: 'neutral' }],
    });
    if (!festival.dateMinutes) continue;
    for (const npcId of FESTIVAL_DATE_NPCS) choices.push({
      id: `festival_${festival.id}_date_${npcId}`, labelKey: `festival.${festival.id}.date_${npcId}`, npcId,
      echoLog: false, visibleWhen: { all: [...visible, { npcMet: npcId }, { not: { npcRemoved: npcId } }] },
      showWhenLocked: true, condition: { festivalActivity: { festivalId: festival.id, kind: 'date', npcId } },
      effects: [{ type: 'startFestivalActivity', festivalId: festival.id, kind: 'date', npcId }],
      afterTextEffects: [{ type: 'finishFestivalActivity' }],
      badges: [{ text: `${festival.dateMinutes} 分钟`, tone: 'neutral' }, { text: '本节日限邀一人', tone: 'neutral' }],
    });
  }
  return choices;
}
