import type { Condition, Effect, EventChoice } from '../../core/types';

const has = (hasFlag: string): Condition => ({ hasFlag });
const quest = (questId: string): Condition => ({ questStatus: { questId, equals: 'completed' } });
const scene = (key: string): Effect => ({ type: 'emitLog', key: `romance.${key}`, clearBefore: true });
const locations: Record<string, string[]> = {
  noah: ['dorm_hub', 'dorm_hall', 'region_study_room', 'qinghe_town'],
  lina: ['dorm_hall', 'dorm_304', 'region_campus_shop'],
};

export function relationshipChoices(nodeId: string): EventChoice[] {
  const choices: EventChoice[] = [];
  if (nodeId === 'dorm_hall') choices.push({
    id: 'romance_lina_notes_start', labelKey: 'romance.lina.notes_start', npcId: 'lina', echoLog: false,
    condition: { all: [has('campus_restored'), { npcAtLocation: 'lina', locationId: nodeId }, { not: has('lina_notes_started') }] },
    effects: [scene('lina.notes_request')],
    afterTextEffects: [{ type: 'setFlag', key: 'lina_notes_started', value: true }, { type: 'acceptQuest', questId: 'npc_lina_notes' }],
  });
  if (nodeId === 'region_study_room') choices.push({
    id: 'romance_lina_notes_finish', labelKey: 'romance.lina.notes_finish', npcId: 'lina', echoLog: false,
    condition: { questStatus: { questId: 'npc_lina_notes', equals: 'active' } },
    effects: [{ type: 'advanceTime', minutes: 30 }, scene('lina.notes_found')],
    afterTextEffects: [{ type: 'completeQuest', questId: 'npc_lina_notes' }, { type: 'modifyNpcAttitude', npcId: 'lina', delta: 8 }],
  });
  for (const [npcId, nodes] of Object.entries(locations)) {
    if (!nodes.includes(nodeId)) continue;
    const present: Condition[] = [{ npcAtLocation: npcId, locationId: nodeId }, { npcStatus: npcId, equals: 'normal' }];
    const done: Condition = npcId === 'noah'
      ? { any: [quest('npc_visit_noah'), quest('npc_noah_notes')] } : quest('npc_lina_notes');
    choices.push({
      id: `romance_${npcId}_accept`, labelKey: `romance.${npcId}.confess`, npcId, echoLog: false, advancesStory: true,
      warningKey: 'romance.warning.commit', warningInline: true,
      condition: { all: [...present, ...(npcId === 'noah' ? [has('homecoming_arrived')] : []), done,
        { npcAttitude: npcId, op: 'gte', value: 60 }, { canBeginPartnership: npcId }] },
      effects: [scene(`${npcId}.confession`)], afterTextEffects: [{ type: 'beginPartnership', npcId }],
    }, {
      id: `romance_${npcId}_expose`, labelKey: 'romance.action.expose', npcId, echoLog: false,
      warningKey: 'romance.warning.expose', warningInline: true, condition: { all: [...present, { partner: npcId, exposed: false }] },
      effects: [{ type: 'exposePartnership', npcId }],
    }, {
      id: `romance_${npcId}_rest`, labelKey: 'romance.action.rest', npcId, echoLog: false,
      condition: { all: [...present, { partner: npcId }, { dayLimitReady: `partner_rest_${npcId}` }] },
      effects: [{ type: 'advanceTime', minutes: 15 }, scene('rest'), { type: 'modifyStat', target: 'aether', delta: 8 },
        { type: 'setFlag', key: `partner_rest_${npcId}`, value: '__day__' }],
    });
  }
  return choices;
}
