import type { Command } from './types';

type CommandHandler<C extends Command = Command> = (command: C) => unknown;

/**
 * 命令总线：UI 层唯一允许触达游戏状态流转的入口。
 * UI 只 dispatch(Command)，由注册的处理器（GameEngine）在状态机内执行。
 */
export class CommandBus {
  private handlers = new Map<Command['type'], CommandHandler>();

  register<K extends Command['type']>(
    type: K,
    handler: (command: Extract<Command, { type: K }>) => unknown,
  ): void {
    if (this.handlers.has(type)) throw new Error(`[CommandBus] 重复注册命令: ${type}`);
    this.handlers.set(type, handler as CommandHandler);
  }

  dispatch(command: Command): unknown {
    const handler = this.handlers.get(command.type);
    if (!handler) throw new Error(`[CommandBus] 未注册的命令: ${command.type}`);
    return handler(command);
  }
}
