import type { Condition, EventNode } from '../../core/types';
import { AILIN_READY_TO_WAKE_FLAG } from '../../core/systems/ailinCare';
import { AILIN_PREVIEW_STAGE } from '../../core/systems/ailinPreview';

const P = 'dorm.dorm_hub';
const noahCanCook: Condition = {
  all: [
    { hasFlag: 'noah_awake' },
    { npcStatus: 'noah', equals: 'normal' },
    { not: { npcRemoved: 'noah' } },
    { npcAttitude: 'noah', op: 'gte', value: 60 },
  ],
};

/**
 * 序章结束后的常驻自由探索宿舍节点（宿舍房间）。
 * 正文随诺亚状态（昏迷 / 已苏醒 / 失联或永久离场）自动切换环境描述。
 */
const node: EventNode = {
  id: 'dorm_hub',
  titleKey: `${P}.title`,
  phase: 'world',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: `${P}.title`,
    env: [
      { labelKey: 'world.env.fog_high', keyKey: 'world.env.key.fog', valueKey: 'world.env.val.fog_high', icon: 'cloud-fog', tone: 'danger' },
    ],
    intel: [
      {
        labelKey: 'world.intel.safety_mid',
        keyKey: 'world.intel.key.safety',
        valueKey: 'world.intel.val.mid',
        cardLabelKey: 'world.intel.card.safety',
        cardValueKey: 'world.intel.val.mid',
        tone: 'safe',
      },
    ],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      {
        labelKey: 'world.exit.dorm_hall',
        targetNodeId: 'dorm_hall',
        statusKey: 'world.exitStatus.open',
      },
      {
        labelKey: 'explore.map.dorm_outskirts',
        targetNodeId: 'dorm_outskirts',
        statusKey: 'world.exitStatus.open',
      },
      {
        labelKey: 'explore.map.campus_shop',
        targetNodeId: 'campus_shop',
        statusKey: 'world.exitStatus.open',
      },
      {
        labelKey: 'explore.map.teaching_corridor',
        targetNodeId: 'teaching_corridor',
        statusKey: 'world.exitStatus.open',
      },
      { labelKey: 'expansion.map.shed_yard', targetNodeId: 'region_shed_yard', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.clinic_wing', targetNodeId: 'region_clinic_wing', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.bleachers', targetNodeId: 'region_bleachers', statusKey: 'world.exitStatus.open' },
    ],
  },
  textKeys: [`${P}.env_alone`],
  textVariants: [
    { condition: { npcStatus: 'noah', equals: 'coma' }, textKeys: [`${P}.env_coma`] },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { npcAttitude: 'noah', op: 'lt', value: 40 },
        ],
      },
      textKeys: [`${P}.env_awake`, `${P}.greet_low`],
    },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { npcAttitude: 'noah', op: 'gte', value: 40 },
          { npcAttitude: 'noah', op: 'lte', value: 60 },
        ],
      },
      textKeys: [`${P}.env_awake`, `${P}.greet_friend`],
    },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { npcAttitude: 'noah', op: 'gt', value: 60 },
          { npcAttitude: 'noah', op: 'lt', value: 70 },
        ],
      },
      textKeys: [`${P}.env_awake`, `${P}.greet_above`],
    },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { npcAttitude: 'noah', op: 'gte', value: 70 },
          { npcAttitude: 'noah', op: 'lt', value: 95 },
        ],
      },
      textKeys: [`${P}.env_awake`, `${P}.greet_like`],
    },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { npcAttitude: 'noah', op: 'gte', value: 95 },
        ],
      },
      textKeys: [`${P}.env_awake`, `${P}.greet_adore`],
    },
    {
      condition: {
        all: [
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { not: { npcAtLocation: 'noah', locationId: 'dorm_hub' } },
        ],
      },
      textKeys: [`${P}.env_awake_out`],
    },
    {
      condition: { any: [{ npcStatus: 'noah', equals: 'missing' }, { hasFlag: 'noah_permanently_removed' }, { npcRemoved: 'noah' }] },
      textKeys: [`${P}.env_alone`],
    },
  ],
  choices: [
    {
      id: 'hub_care_noah',
      labelKey: `${P}.c_care`,
      npcId: 'noah',
      condition: { all: [{ npcStatus: 'noah', equals: 'coma' }, { not: { hasFlag: 'noah_care_sugar_done' } }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 30 },
        { type: 'modifyNoahCorruption', delta: -6 },
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 5 },
        { type: 'setFlag', key: 'noah_care_sugar_done', value: true },
        { type: 'setFlag', key: 'noah_coma_cared', value: true },
        { type: 'unlockAchievement', id: 'ach_heartbeat_skip' },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [
            `${P}.care_1`,
            `${P}.care_2`,
            `${P}.care_3`,
            `${P}.care_4`,
            `${P}.care_5`,
            `${P}.care_6`,
            `${P}.care_7`,
            `${P}.care_8`,
            `${P}.care_9`,
            `${P}.care_10`,
          ],
        },
      ],
    },
    {
      id: 'hub_care_wipe',
      labelKey: `${P}.c_care_wipe`,
      npcId: 'noah',
      condition: {
        all: [
          { npcStatus: 'noah', equals: 'coma' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          {
            any: [
              { hasItem: 'clean_water', count: 1 },
              { hasItem: 'moss_water', count: 1 },
            ],
          },
        ],
      },
      badges: [{ text: '消耗 清洁饮水/清水 ×1 · 诺亚污染 -10', tone: 'safe' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyNoahCorruption', delta: -10 },
        { type: 'modifyNpcAttitude', npcId: 'noah', delta: 1, source: 'care_wipe' },
        { type: 'emitLog', style: 'narrative', key: 'expansion.care.wipe_ok' },
      ],
      conditionalEffects: [
        {
          condition: { hasItem: 'clean_water', count: 1 },
          effects: [{ type: 'removeItem', itemId: 'clean_water', count: 1 }],
        },
        {
          condition: {
            all: [
              { not: { hasItem: 'clean_water', count: 1 } },
              { hasItem: 'moss_water', count: 1 },
            ],
          },
          effects: [{ type: 'removeItem', itemId: 'moss_water', count: 1 }],
        },
      ],
    },
    {
      id: 'hub_care_feed_warm',
      labelKey: `${P}.c_care_feed_warm`,
      npcId: 'noah',
      condition: {
        all: [
          { npcStatus: 'noah', equals: 'coma' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { hasItem: 'warm_milk', count: 1 },
        ],
      },
      badges: [{ text: '消耗 温热牛奶 ×1 · 诺亚污染 -8', tone: 'safe' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'warm_milk', count: 1 },
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyNoahCorruption', delta: -8 },
        { type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'care_warm' },
        { type: 'emitLog', style: 'narrative', key: 'expansion.care.feed_ok' },
      ],
    },
    {
      id: 'hub_explain_bracelet_to_noah',
      labelKey: 'npc.ailin_care.c_explain_bracelet',
      npcId: 'noah',
      condition: { hasFlag: 'noah_asked_bracelet_pending' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'noah_asked_bracelet_pending', value: false },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: ['npc.ailin_care.explain_bracelet_1', 'npc.ailin_care.explain_bracelet_2'],
        },
      ],
    },
    {
      id: 'hub_visit_ailin',
      labelKey: 'ailin_wake.visit',
      mapAction: { nodeId: 'dorm_304', labelKey: 'ailin_wake.map_visit' },
      npcIds: ['lina', 'ailin'],
      advancesStory: true,
      condition: {
        all: [
          { hasFlag: 'lina_ailin_stage', equals: 'completed' },
          { hasFlag: AILIN_READY_TO_WAKE_FLAG },
          { npcStatus: 'ailin', equals: 'coma' },
          { not: { npcRemoved: 'ailin' } },
          { not: { npcRemoved: 'lina' } },
          { hasFlag: AILIN_PREVIEW_STAGE, equals: false },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: AILIN_PREVIEW_STAGE, value: 'visiting' },
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          conditionalKeys: [
            { key: 'ailin_wake.knock' },
            { key: 'ailin_wake.ask' },
            { key: 'ailin_wake.reply' },
            { key: 'ailin_wake.meal_noah', condition: noahCanCook },
            { key: 'ailin_wake.meal_self', condition: { not: noahCanCook } },
            { key: 'ailin_wake.rustle' },
            { key: 'ailin_wake.awake' },
            { key: 'ailin_wake.hug' },
            { key: 'ailin_wake.respond' },
            { key: 'ailin_wake.lina' },
            { key: 'ailin_wake.glance' },
          ],
        },
      ],
    },
    {
      id: 'hub_return_from_304',
      labelKey: 'ailin_wake.leave',
      mapAction: { nodeId: 'dorm_hub', labelKey: 'ailin_wake.map_leave' },
      condition: { hasFlag: AILIN_PREVIEW_STAGE, equals: 'visiting' },
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['ailin_wake.goodbye', 'ailin_wake.thanks', 'ailin_wake.close'] },
      ],
      afterTextEffects: [
        { type: 'setFlag', key: AILIN_PREVIEW_STAGE, value: 'returned' },
        { type: 'setNpcStatus', npcId: 'ailin', status: 'normal' },
        { type: 'setFlag', key: AILIN_READY_TO_WAKE_FLAG, value: false },
        { type: 'setFlag', key: 'noah_helping_ailin', value: false },
      ],
    },
    {
      id: 'hub_ask_ailin_fog',
      labelKey: 'ai_ailin.ask_where',
      npcId: 'ailin',
      condition: { hasFlag: AILIN_PREVIEW_STAGE, equals: 'guests' },
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [
            'ai_ailin.account.route', 'ai_ailin.account.lamp', 'ai_ailin.account.gesture',
            'ai_ailin.account.fog', 'ai_ailin.account.noah', 'ai_ailin.account.speech',
            'ai_ailin.account.recall', 'ai_ailin.account.blast', 'ai_ailin.account.timing',
          ],
        },
      ],
      afterTextEffects: [{ type: 'setFlag', key: AILIN_PREVIEW_STAGE, value: 'heard' }],
    },
    {
      id: 'hub_help_ailin_self',
      labelKey: 'npc.ailin_care.c_help_self',
      mapAction: {
        nodeId: 'dorm_304',
        labelKey: 'ailin_wake.map_care',
        condition: { hasFlag: AILIN_PREVIEW_STAGE, equals: false },
      },
      npcId: 'lina',
      condition: {
        all: [
          { hasFlag: 'lina_ailin_stage', equals: 'completed' },
          { npcStatus: 'ailin', equals: 'coma' },
          { dayLimitReady: 'ailin_care_self_day' },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'setFlag', key: 'ailin_care_self_day', value: '__day__' },
        { type: 'incrementFlag', key: 'ailin_care_progress', delta: 1 },
        { type: 'modifyNpcAttitude', npcId: 'lina', delta: 3, source: 'help_ailin_self' },
      ],
    },
    {
      id: 'hub_delegate_noah_ailin',
      labelKey: 'npc.ailin_care.c_delegate_noah',
      npcId: 'noah',
      condition: {
        all: [
          { hasFlag: 'lina_ailin_stage', equals: 'completed' },
          { npcStatus: 'ailin', equals: 'coma' },
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { not: { hasFlag: 'noah_helping_ailin' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          conditionalKeys: [
            { key: 'npc.ailin_care.delegate_low', condition: { npcAttitude: 'noah', op: 'lt', value: 60 } },
            { key: 'npc.ailin_care.delegate_high', condition: { npcAttitude: 'noah', op: 'gte', value: 60 } },
          ],
        },
        { type: 'setFlag', key: 'noah_helping_ailin', value: true },
        { type: 'setNpcCompanion', npcId: 'noah', isCompanion: false },
      ],
    },
    {
      id: 'hub_recall_noah_ailin',
      labelKey: 'npc.ailin_care.c_recall_noah',
      npcId: 'noah',
      condition: {
        all: [
          { hasFlag: 'noah_helping_ailin' },
          { npcStatus: 'ailin', equals: 'coma' },
          { hasFlag: 'noah_awake' },
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'noah_helping_ailin', value: false },
        { type: 'emitLog', style: 'narrative', key: 'npc.ailin_care.recall' },
      ],
    },
    {
      id: 'hub_open_storage',
      labelKey: 'buff.actions.open_storage',
      openPanel: 'storage',
      echoLog: false,
      hideEffectBadges: true,
      // 由 UI 特判打开储物箱弹窗，无界面指令调用时不产生副作用
      effects: [],
    },
    {
      id: 'hub_go_hall',
      labelKey: 'buff.actions.go_hall',
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_hall' }],
    },
    {
      id: 'hub_give_gift',
      labelKey: `${P}.c_gift`,
      npcId: 'noah',
      condition: {
        all: [
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
        ],
      },
      openPanel: 'gift',
      echoLog: false,
      hideEffectBadges: true,
      effects: [],
    },
    {
      id: 'hub_deep_talk',
      labelKey: 'attitude.deep_talk.choice',
      npcId: 'noah',
      condition: {
        all: [
          { npcStatus: 'noah', equals: 'normal' },
          { not: { hasFlag: 'noah_permanently_removed' } },
          { not: { npcRemoved: 'noah' } },
          { npcAtLocation: 'noah', locationId: 'dorm_hub' },
          { tidePhase: 'night' },
          { dayLimitReady: 'noah_deep_talk_day' },
          {
            any: [
              { hasItem: 'energy_can', count: 1 },
              { hasItem: 'milk', count: 1 },
            ],
          },
        ],
      },
      badges: [{ text: '消耗 油纸包干粮/草莓牛奶 ×1', tone: 'neutral' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 60 },
        { type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'night_deep_talk' },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: ['attitude.deep_talk.log_1', 'attitude.deep_talk.log_2'],
        },
        {
          type: 'attitudeCounter',
          npcId: 'noah',
          counter: 'noahDeepTalkCount',
          delta: 1,
          capId: 'cap_friend_60',
          unlockLogKeys: ['attitude.deep_talk.unlock_1', 'attitude.deep_talk.unlock_2'],
          unlockLogStyle: 'narrative',
        },
        { type: 'setFlag', key: 'noah_deep_talk_day', value: '__day__' },
      ],
      conditionalEffects: [
        {
          condition: { hasItem: 'energy_can', count: 1 },
          effects: [{ type: 'removeItem', itemId: 'energy_can', count: 1 }],
        },
        {
          condition: {
            all: [
              { not: { hasItem: 'energy_can', count: 1 } },
              { hasItem: 'milk', count: 1 },
            ],
          },
          effects: [{ type: 'removeItem', itemId: 'milk', count: 1 }],
        },
      ],
    },
    {
      id: 'hub_search_luggage',
      labelKey: `${P}.c_luggage`,
      condition: { not: { hasFlag: 'dorm_luggage_searched' } },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'addItem', itemId: 'rations', count: 1 },
        { type: 'addItem', itemId: 'moss_water', count: 1 },
        { type: 'setFlag', key: 'dorm_luggage_searched', value: true },
      ],
      conditionalEffects: [
        {
          condition: { not: { hasFlag: 'noah_permanently_removed' } },
          effects: [
            { type: 'addItem', itemId: 'noah_shampoo', count: 1 },
            { type: 'emitLog', style: 'narrative', key: `${P}.log_luggage_normal` },
          ],
        },
        {
          condition: { hasFlag: 'noah_permanently_removed' },
          effects: [{ type: 'emitLog', style: 'narrative', key: `${P}.log_luggage_alone` }],
        },
      ],
    },
    {
      id: 'hub_sleep_vigil_lit',
      labelKey: `${P}.c_sleep_lit`,
      advancesStory: true,
      condition: { hasItem: 'stone_shard', count: 1 },
      badges: [{ text: '消耗 魔石碎屑 ×1 · 恢复 100%', tone: 'arcane' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'stone_shard', count: 1 },
        { type: 'sleepUntilMorning', vigilMode: 'lit' },
        { type: 'modifyStat', target: 'hp', delta: 100 },
        { type: 'modifyStat', target: 'aether', delta: 100 },
        { type: 'emitLog', style: 'narrative', key: `${P}.log_sleep_lit` },
      ],
    },
    {
      id: 'hub_sleep_vigil_dim',
      labelKey: `${P}.c_sleep_dim`,
      advancesStory: true,
      condition: { hasItem: 'mat_dust', count: 1 },
      badges: [{ text: '消耗 魔石粉 ×1 · 恢复 80%', tone: 'neutral' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'mat_dust', count: 1 },
        { type: 'sleepUntilMorning', vigilMode: 'dim' },
        { type: 'modifyStat', target: 'hp', delta: 80 },
        { type: 'modifyStat', target: 'aether', delta: 80 },
        { type: 'emitLog', style: 'narrative', key: `${P}.log_sleep_dim` },
      ],
    },
    {
      id: 'hub_sleep_until_morning',
      labelKey: `${P}.c_sleep_morning`,
      advancesStory: true,
      badges: [{ text: '无消耗 · 恢复 55%', tone: 'neutral' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'sleepUntilMorning', vigilMode: 'dark' },
        { type: 'modifyStat', target: 'hp', delta: 55 },
        { type: 'modifyStat', target: 'aether', delta: 55 },
        { type: 'emitLog', style: 'narrative', key: 'equipment.sleep.morning_log' },
      ],
    },
    {
      id: 'hub_rest',
      labelKey: `${P}.c_rest`,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 60 },
        { type: 'modifyStat', target: 'hp', delta: 10 },
        { type: 'modifyStat', target: 'aether', delta: 10 },
        { type: 'modifyStat', target: 'hunger', delta: -4 },
        { type: 'modifyStat', target: 'thirst', delta: -4 },
        { type: 'emitLog', style: 'narrative', key: `${P}.log_rest` },
      ],
    },
  ],
};

export default node;
