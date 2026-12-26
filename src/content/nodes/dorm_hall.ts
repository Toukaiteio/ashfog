import type { EventNode, Effect } from '../../core/types';

const P = 'explore.node.dorm_hall';
const N = 'npc.hall';

const backToRoom: Effect = { type: 'gotoNode', nodeId: 'dorm_hub' };

const node: EventNode = {
  id: 'dorm_hall',
  titleKey: `${P}.title`,
  phase: 'world',
  bodyLogStyle: 'narrative',
  onEnterEffects: [
    { type: 'setNpcMet', npcId: 'horl', met: true },
    { type: 'setNpcMet', npcId: 'vera', met: true },
    { type: 'setNpcMet', npcId: 'lina', met: true },
    { type: 'unlockGlossary', entryId: 'npc:horl' },
    { type: 'unlockGlossary', entryId: 'npc:vera' },
    { type: 'unlockGlossary', entryId: 'npc:lina' },
    { type: 'updateRegionIntel', regionId: 'dorm_hall', intelLevel: 'visited' },
  ],
  world: {
    locationKey: `${P}.title`,
    env: [
      { labelKey: 'buff.lamp_shelter.name', keyKey: 'world.env.key.fog', valueKey: 'buff.lamp_shelter.name', icon: 'lamp', tone: 'safe' },
    ],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_room', targetNodeId: 'dorm_hub', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.campus_shop', targetNodeId: 'campus_shop', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.teaching_corridor', targetNodeId: 'teaching_corridor', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.shed_yard', targetNodeId: 'region_shed_yard', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.clinic_wing', targetNodeId: 'region_clinic_wing', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.bleachers', targetNodeId: 'region_bleachers', statusKey: 'world.exitStatus.open' },
    ],
  },
  textKeys: [`${P}.p1`],
  choices: [
    // ================= 霍尔老师 =================
    {
      id: 'horl_ask_fog_lamp',
      labelKey: `${N}.horl.ask`,
      npcId: 'horl',
      condition: { not: { hasFlag: 'horl_asked_fog_lamp' } },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_horl_ask_1', 'npc.story.hall_horl_ask_2'] },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_ask` },
        { type: 'setFlag', key: 'horl_asked_fog_lamp', value: true },
        { type: 'unlockGlossary', entryId: 'term:ash_erosion' },
        { type: 'unlockGlossary', entryId: 'term:lamp_shelter' },
        { type: 'unlockAchievement', id: 'ach_listen_teacher' },
        { type: 'modifyNpcAffection', npcId: 'horl', delta: 2 },
      ],
    },
    {
      id: 'horl_fuel_lamp',
      labelKey: `${N}.horl.fuel`,
      npcId: 'horl',
      condition: { hasItem: 'stone_shard', count: 1 },
      badges: [{ text: '魔石碎屑 -1 · 续航 +12h', tone: 'arcane' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'stone_shard', count: 1 },
        { type: 'modifyLampFuel', hours: 12 },
        { type: 'modifyNpcAffection', npcId: 'horl', delta: 3 },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_fuel` },
      ],
    },
    {
      id: 'horl_learn_bolt',
      labelKey: `${N}.horl.learn_bolt`,
      npcId: 'horl',
      condition: { all: [{ not: { knowsSpell: 'glimmer_bolt' } }, { stat: 'aether', op: 'gte', value: 5 }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 60 },
        { type: 'modifyStat', target: 'aether', delta: -5 },
        { type: 'learnSpell', spellId: 'glimmer_bolt' },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_learn_bolt` },
      ],
    },
    {
      id: 'horl_learn_scout',
      labelKey: `${N}.horl.learn_scout`,
      npcId: 'horl',
      condition: { all: [{ not: { knowsSpell: 'glimmer_scout' } }, { stat: 'aether', op: 'gte', value: 5 }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 60 },
        { type: 'modifyStat', target: 'aether', delta: -5 },
        { type: 'learnSpell', spellId: 'glimmer_scout' },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_learn_scout` },
      ],
    },

    // ================= 薇拉老师 =================
    {
      id: 'vera_check_noah',
      labelKey: `${N}.vera.check`,
      npcId: 'vera',
      npcIds: ['noah'],
      condition: {
        all: [
          { npcStatus: 'noah', equals: 'coma' },
          { not: { hasFlag: 'vera_checked_noah' } },
          { not: { hasFlag: 'noah_permanently_removed' } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_vera_check_1', 'npc.story.hall_vera_check_2'] },
        { type: 'setFlag', key: 'vera_checked_noah', value: true },
        { type: 'acceptQuest', questId: 'side_vera_cure' },
        {
          type: 'updateRegionIntel',
          regionId: 'dorm_outskirts',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_outskirts_note',
        },
      ],
    },
    {
      id: 'vera_deliver_cure',
      labelKey: `${N}.vera.deliver`,
      npcId: 'vera',
      npcIds: ['noah'],
      condition: {
        all: [
          { hasItem: 'herb', count: 1 },
          { hasItem: 'distilled_water', count: 1 },
          { hasItem: 'pure_crystal', count: 1 },
          { hasFlag: 'vera_checked_noah' },
          { npcStatus: 'noah', equals: 'coma' },
          { not: { hasFlag: 'noah_permanently_removed' } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'herb', count: 1 },
        { type: 'removeItem', itemId: 'distilled_water', count: 1 },
        { type: 'removeItem', itemId: 'pure_crystal', count: 1 },
        { type: 'advanceTime', minutes: 30 },
        { type: 'modifyNoahCorruption', delta: -40 },
        { type: 'completeQuest', questId: 'side_vera_cure' },
        { type: 'setFlag', key: 'vera_first_order_done', value: true },
        { type: 'setFlag', key: 'vera_recipe_unlocked', value: true },
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_vera_deliver_1', 'npc.story.hall_vera_deliver_2'] },
      ],
    },
    {
      id: 'vera_basic_heal',
      labelKey: `${N}.vera.heal`,
      npcId: 'vera',
      condition: {
        all: [
          { stat: 'hp', op: 'lt', value: 100 },
          { cooldownReady: { key: 'vera_last_heal_at', minutes: 720 } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'modifyStat', target: 'hp', delta: 25 },
        { type: 'setFlag', key: 'vera_last_heal_at', value: '__time__' },
        { type: 'emitLog', style: 'narrative', key: `${N}.vera.log_heal` },
      ],
    },

    // ================= 莉娜 =================
    {
      id: 'lina_ask_campus',
      labelKey: `${N}.lina.ask`,
      npcId: 'lina',
      condition: { not: { hasFlag: 'lina_asked_campus' } },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', key: 'npc.story.hall_lina_ask' },
        { type: 'setFlag', key: 'lina_asked_campus', value: true },
        { type: 'setNpcMet', npcId: 'lina', met: true },
        { type: 'modifyNpcAffection', npcId: 'lina', delta: 2 },
        {
          type: 'updateRegionIntel',
          regionId: 'dorm_outskirts',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_outskirts_note',
        },
        {
          type: 'updateRegionIntel',
          regionId: 'campus_shop',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_shop_note',
        },
        {
          type: 'updateRegionIntel',
          regionId: 'teaching_corridor',
          intelLevel: 'rumored',
          rumoredFog: 'high',
          noteKey: 'explore.intel.rumored_corridor_note',
        },
      ],
    },
    {
      id: 'lina_open_barter',
      labelKey: `${N}.lina.barter`,
      npcId: 'lina',
      openPanel: 'barter',
      echoLog: false,
      hideEffectBadges: true,
      effects: [], // 由 UI 打开极简交换列表弹窗
    },

    {
      id: 'hall_ask_noah_estranged',
      labelKey: `${P}.c_ask_noah_estranged`,
      npcId: 'noah',
      npcIds: ['horl', 'lina'],
      condition: {
        all: [
          { hasFlag: 'noah_permanently_removed' },
          { questStatus: { questId: 'side_find_noah_estranged', equals: 'active' } },
          { not: { hasFlag: 'noah_estranged_search_failed' } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.ask_noah_1`, `${P}.ask_noah_2`, `${P}.ask_noah_3`, `${P}.ask_noah_4`] },
        { type: 'failQuest', questId: 'side_find_noah_estranged' },
        { type: 'setFlag', key: 'noah_estranged_search_failed', value: true },
      ],
    },
    {
      id: 'hall_back_to_room',
      labelKey: 'buff.actions.return_room',
      echoLog: false,
      hideEffectBadges: true,
      effects: [backToRoom],
    },
  ],
};

export default node;
