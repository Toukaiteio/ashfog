import type { EventChoice } from '../../core/types';
import { encounterChoicePrefix, encounterKey } from '../../core/systems/regionalEncounters';
import { REGIONAL_ENCOUNTERS } from './definitions';

/** 固定注册到原地点，读档待结算对白仍可从 choiceId 找回结尾效果。 */
export function regionalEncounterChoices(nodeId: string): EventChoice[] {
  return REGIONAL_ENCOUNTERS.filter(e => e.nodes.includes(nodeId)).flatMap(def => {
    const prefix = encounterChoicePrefix(def.id);
    return [{ id: `${prefix}open`, labelKey: encounterKey(def.id, 'action'), echoLog: false,
      condition: { regionalEncounter: { id: def.id, stage: 'offered' } },
      effects: [{ type: 'regionalEncounter', id: def.id, action: 'open' }],
      afterTextEffects: [{ type: 'regionalEncounter', id: def.id, action: 'ready' }],
    } as EventChoice, ...def.options.map((option): EventChoice => ({
      id: `${prefix}${option.id}`, labelKey: encounterKey(def.id, `${option.id}.label`), echoLog: false,
      condition: { regionalEncounter: { id: def.id, stage: 'choice', optionId: option.id } }, showWhenLocked: true,
      visibleWhen: { regionalEncounter: { id: def.id, stage: 'choice' } },
      effects: [{ type: 'regionalEncounter', id: def.id, action: 'resolve', optionId: option.id }],
      afterTextEffects: [{ type: 'regionalEncounter', id: def.id, action: 'finish' }],
    }))];
  });
}
