import type { CombatActionType, CombatState } from './index';
import type { CombatFeedback } from './CombatController';
import type { GameState } from '../types';

export interface CombatPresentationAction {
  kind: CombatActionType | 'support' | 'cover';
  spellId?: string;
  itemId?: string;
  supportKind?: 'mana' | 'distract';
}

export interface CombatPresentationSnapshot {
  combat: CombatState;
  stats: Record<string, number>;
  equipment: GameState['equipment'];
  inventory: Record<string, number>;
}

export interface CombatPresentationStep {
  phase: 'player' | 'enemy' | 'roundEnd';
  before: CombatPresentationSnapshot;
  after: CombatPresentationSnapshot;
  logs: string[];
  feedback: CombatFeedback[];
}

export interface CombatPresentationSequence {
  id: number;
  action: CombatPresentationAction;
  before: CombatPresentationSnapshot;
  steps: CombatPresentationStep[];
  result?: 'victory' | 'retreat' | 'defeat';
}

interface PendingStep {
  phase: CombatPresentationStep['phase'];
  before: CombatPresentationSnapshot;
  combatActive: boolean;
  logOffset: number;
  logs: string[];
  feedback: CombatFeedback[];
}

/** 仅记录显式结算边界；不订阅数值事件，不参与战斗或持久化。 */
export class CombatPresentationRecorder {
  readonly sequence: CombatPresentationSequence;
  private step: PendingStep | null = null;

  constructor(
    id: number,
    action: CombatPresentationAction,
    private readonly combat: CombatState,
    private readonly readState: () => Readonly<GameState>,
    private readonly roundLog: string[],
  ) {
    this.sequence = { id, action: { ...action }, before: this.snapshot(), steps: [] };
  }

  private snapshot(): CombatPresentationSnapshot {
    const s = this.readState();
    // combat 保留本次结算的敌人，即使已从 Store 移除；其余数据始终读取真实的最新状态。
    // 深复制包含 intent、traitKeys、log，以及装备与容器 contents 等所有可变子对象。
    return structuredClone({ combat: this.combat, stats: s.stats, equipment: s.equipment, inventory: s.inventory });
  }

  beginStep(phase: CombatPresentationStep['phase']): void {
    this.finishStep();
    this.step = {
      phase,
      before: this.snapshot(),
      combatActive: this.readState().combat !== null,
      logOffset: this.roundLog.length,
      logs: [],
      feedback: [],
    };
  }

  private collectRoundLog(): void {
    const step = this.step;
    if (!step) return;
    step.logs.push(...this.roundLog.slice(step.logOffset));
    step.logOffset = this.roundLog.length;
  }

  /** 与尚未 commit 的 roundLog 按实际写入顺序合流，避免遗漏直写 c.log 的消息。 */
  directLog(text: string): void {
    this.collectRoundLog();
    this.step?.logs.push(text);
  }

  feedback(value: CombatFeedback): void {
    this.step?.feedback.push({ ...value });
  }

  setResult(result: NonNullable<CombatPresentationSequence['result']>): void {
    this.sequence.result = result;
  }

  finishStep(): void {
    const step = this.step;
    if (!step) return;
    this.collectRoundLog();
    const after = this.snapshot();
    const combatActive = this.readState().combat !== null;
    // 清除 combat 本身也是机制变化；终结快照仍保留敌人，不用 null 代替最后一击。
    if (step.logs.length || step.combatActive !== combatActive || JSON.stringify(step.before) !== JSON.stringify(after)) {
      this.sequence.steps.push({
        phase: step.phase,
        before: step.before,
        after,
        logs: step.logs,
        feedback: step.feedback,
      });
    }
    this.step = null;
  }
}
