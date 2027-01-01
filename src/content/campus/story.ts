import type { Condition, Effect, EventChoice, NodeTextVariant } from '../../core/types';
import { AILIN_PREVIEW_STAGE } from '../../core/systems/ailinPreview';
import { has, missing } from './actions';

const heard: Condition = { hasFlag: AILIN_PREVIEW_STAGE, equals: 'heard' };
const withNoah: Condition = { all: [has('noah_awake'), { npcStatus: 'noah', equals: 'normal' }, { isCompanion: 'noah' }, { not: { npcRemoved: 'noah' } }] };
const hallIdle: Condition = { not: { any: [
  ...['horl_intro_open', 'vera_intro_open', 'lina_intro_open', 'lina_goods_open', 'lina_ailin_flow'].map(has),
  { hasFlag: 'horl_intro_stage', equals: 'referred' },
] } };
const learn = (key: string): Effect => ({ type: 'setFlag', key, value: true });
const grant = (itemId: string): Effect => ({ type: 'addItem', itemId, count: 1 });
type Line = string | [string, Condition];

function scene(...lines: Line[]): Effect {
  return {
    type: 'emitLog', style: 'narrative', clearBefore: true,
    conditionalKeys: lines.map(line => typeof line === 'string'
      ? { key: `ai_campus.${line}` }
      : { key: `ai_campus.${line[0]}`, condition: line[1] }),
  };
}

interface Step {
  requires: Condition[];
  minutes: number;
  once?: string;
  mana?: number;
  spellId?: string;
  practice?: EventChoice['practice'];
  dialogue?: Effect;
  effects?: Effect[];
  npcId?: string;
  materials?: Record<string, number>;
}

/** 只给实作提交成功或对话读完的选项记进度。普通手工生产不再重复播放第一次的对白。 */
function step(id: string, def: Step): EventChoice {
  const checks = [...def.requires];
  const effects: Effect[] = [];
  if (def.once) checks.push(missing(def.once));
  if (def.spellId) checks.push({ knowsSpell: def.spellId });
  for (const [itemId, count] of Object.entries(def.materials ?? {})) {
    checks.push({ hasItem: itemId, count });
    effects.push({ type: 'removeItem', itemId, count });
  }
  effects.push({ type: 'advanceTime', minutes: def.minutes });
  if (def.dialogue) effects.push(def.dialogue);
  const done = [...(def.effects ?? [])];
  if (def.spellId) done.push({ type: 'practiceSpell', spellId: def.spellId });
  if (def.once) done.push(learn(def.once));
  const afterText = !!def.dialogue;
  if (!afterText) effects.push(...done);
  return {
    id: `grid_${id}`, labelKey: `campus.action.${id}`, npcId: def.npcId,
    advancesStory: Boolean(def.once), echoLog: false,
    practice: def.practice, manaCost: def.mana, spellId: def.spellId, showWhenLocked: !!def.materials,
    condition: { all: checks }, effects, afterTextEffects: afterText ? done : undefined,
  };
}

const restored = (key: string): NodeTextVariant => ({ condition: has('campus_restored'), textKeys: [`ai_campus.${key}`] });

export const campusRevisits: Record<string, NodeTextVariant[]> = {
  dorm_hall: [restored('hall_restored'), {
    condition: { all: [has('water_valve_fixed'), has('outskirts_wall_fixed')] }, textKeys: ['ai_campus.hall_open'],
  }],
  central_plaza: [restored('plaza_restored')],
  magic_tower: [restored('tower_restored')],
  region_back_lot: [restored('yard_clear')],
};

const reagent = { herb: 1, distilled_water: 1 };
const perSite: Record<string, EventChoice[]> = {
  dorm_hall: [
    step('test', {
      requires: [hallIdle, has('horl_known'), { any: [heard, has('campus_register')] }],
      npcId: 'horl', once: 'campus_test', minutes: 15,
      dialogue: scene(['ask_witness', heard], ['ask_paper', { not: heard }], 'test_question', 'test_pair', 'test_swap', 'test_why', 'test_thread', 'test_request'),
      effects: [{ type: 'learnSpell', spellId: 'glimmer_scout' }, learn('spell_radiant_ward')],
    }),
    step('lunch', {
      requires: [hallIdle, has('canteen_stove_fixed'), has('water_valve_fixed')],
      minutes: 5, once: 'campus_lunch', dialogue: scene('lunch_queue', 'lunch_bowl'),
      effects: [{ type: 'modifyStat', target: 'hunger', delta: 12 }],
    }),
    step('drain_report', {
      requires: [hallIdle, has('vera_known'), has('found_vera_group_clue'), has('exile_dead_end_stable')],
      minutes: 5, once: 'campus_drain_report', npcId: 'vera', dialogue: scene('chalk', 'chalk_reply'), effects: [grant('bandage')],
    }),
  ],
  region_keeper_room: [
    step('register', { requires: [missing('campus_test')], once: 'campus_register', minutes: 5, dialogue: scene('register', 'register_note') }),
  ],
  region_boiler_room: [
    step('drain', {
      requires: [missing('campus_restored')], minutes: 10, once: 'exile_started',
      dialogue: scene(['drain_frost', has('campus_frost')], ['drain_map', missing('campus_frost')], 'drain_lamp'), effects: [grant('anchor_lamp')],
    }),
  ],
  region_study_room: [
    step('study', { requires: [has('study_lamp_fixed')], minutes: 20, once: 'passive_silent_step', dialogue: scene('quiet') }),
  ],
  region_shed_yard: [
    step('salvage', { requires: [has('shed_awning_fixed')], minutes: 15, once: 'passive_field_salvage', dialogue: scene('sort') }),
  ],
  teaching_corridor: [
    step('probe', {
      requires: [has('campus_test')], minutes: 12, mana: 6, spellId: 'glimmer_scout', once: 'campus_probe',
      dialogue: scene(['lamp_ailin', heard], ['lamp_book', { not: heard }], 'lamp_wire', 'lamp_switch', 'lamp_mark', ['lamp_pages', has('hidden_tower_record_done')], 'lamp_coil'),
      effects: [learn('spell_channel')],
    }),
    step('notes', {
      requires: [{ questStatus: { questId: 'npc_noah_notes', equals: 'active' } }, has('noah_awake'), { not: { npcRemoved: 'noah' } }],
      once: 'campus_notes', minutes: 8, dialogue: scene('notes', ['notes_two', withNoah], ['notes_alone', { not: withNoah }]),
      effects: [{ type: 'completeQuest', questId: 'npc_noah_notes' }],
    }),
  ],
  campus_lecture_hall: [
    step('relay', {
      requires: [has('lecture_array_fixed'), has('campus_probe'), has('spell_channel')], minutes: 15, mana: 8,
      once: 'campus_relay', spellId: 'channel', practice: 'relay', dialogue: scene('relay', 'relay_plan', 'relay_stone'),
      effects: [learn('spell_dispel_pulse')],
    }),
    step('relay_again', { requires: [has('campus_relay')], minutes: 12, mana: 6, spellId: 'channel', practice: 'relay', effects: [grant('stone_shard')] }),
  ],
  region_clinic_wing: [
    step('brew', {
      requires: [has('clinic_bench_fixed'), has('campus_probe')], materials: reagent, minutes: 15,
      once: 'campus_brew', practice: 'brew', dialogue: scene('brew', 'brew_patient'), effects: [grant('fog_cure'), { type: 'unlockRecipe', recipeId: 'craft_fog_cure' }],
    }),
    step('brew_again', { requires: [has('campus_brew')], materials: reagent, minutes: 15, practice: 'brew', effects: [grant('fog_cure')] }),
    step('brew_quick', { requires: [has('campus_brew')], materials: reagent, minutes: 10, effects: [grant('fog_cure')] }),
  ],
  region_rooftop: [
    step('roof', {
      requires: [has('campus_probe'), has('rooftop_lamp_fixed')], minutes: 12, mana: 5,
      once: 'campus_roof', spellId: 'glimmer_scout', practice: 'survey', dialogue: scene('roof', 'roof_angle'),
    }),
    step('roof_again', { requires: [has('campus_roof')], minutes: 10, practice: 'survey', effects: [{ type: 'modifyStat', target: 'aether', delta: 8 }] }),
  ],
  region_bleachers: [
    step('stand', {
      requires: [has('campus_roof'), has('bleachers_fence_fixed')], minutes: 12, mana: 5,
      once: 'campus_stand', spellId: 'glimmer_scout', practice: 'survey', dialogue: scene('stand', ['stand_noah', withNoah], ['stand_alone', { not: withNoah }], 'stand_compare'),
    }),
    step('stand_again', { requires: [has('campus_stand')], minutes: 10, practice: 'survey', effects: [grant('mat_dust')] }),
  ],
  central_plaza: [
    step('find_noah', {
      requires: [{ questStatus: { questId: 'side_find_noah', equals: 'active' } }, { npcStatus: 'noah', equals: 'missing' }, { not: { npcRemoved: 'noah' } }],
      once: 'campus_rescue', minutes: 20, dialogue: scene('search', 'search_found', 'search_back'),
      effects: [{ type: 'setNpcStatus', npcId: 'noah', status: 'coma' }, { type: 'completeQuest', questId: 'side_find_noah' }, { type: 'acceptQuest', questId: 'side_care_noah' }, { type: 'gotoNode', nodeId: 'dorm_hub' }],
    }),
    step('isolate_line', {
      requires: [has('campus_stand'), has('campus_relay')], once: 'campus_isolated', minutes: 25, mana: 10,
      dialogue: scene('plaza', 'plaza_lamps', ['plaza_witness', heard], 'plaza_switch', 'plaza_confirm'),
    }),
  ],
  magic_tower: [
    step('align', {
      requires: [has('campus_isolated'), has('spell_channel')], minutes: 20, mana: 12, spellId: 'channel', once: 'campus_aligned', practice: 'tower',
      dialogue: scene('ring', 'ring_spare', 'ring_signal'),
    }),
    step('restore', {
      requires: [has('campus_aligned')], minutes: 10, once: 'campus_restored',
      dialogue: scene('restore', 'restore_yard', 'restore_road', 'restore_plaza', ['restore_noah', withNoah], ['restore_solo', { not: withNoah }], 'restore_city', 'restore_class'),
      effects: [{ type: 'completeQuest', questId: 'main_survive_campus' }],
    }),
    step('training', { requires: [has('campus_restored')], minutes: 15, mana: 8, spellId: 'channel', practice: 'tower', effects: [grant('pure_crystal')] }),
  ],
};

const exposed = new Set(['dorm_outskirts', 'campus_shop', 'teaching_corridor', 'central_plaza', 'magic_tower', 'exile_drain_room']);

export function campusStoryChoices(nodeId: string): EventChoice[] {
  const choices = [...(perSite[nodeId] ?? [])];
  if (exposed.has(nodeId)) choices.push(step('ward', {
    requires: [has('spell_radiant_ward'), missing('campus_restored'), { not: { hasFlag: 'campus_ward_site', equals: nodeId } }],
    minutes: 1, mana: 4, spellId: 'radiant_ward', effects: [{ type: 'setFlag', key: 'campus_ward_site', value: nodeId }],
  }));
  return choices;
}
