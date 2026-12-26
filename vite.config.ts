import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // 限制测试并发，避免默认 12 核 fork 把 CPU/内存瞬间打满
    pool: 'threads',
    maxWorkers: 2,
    minWorkers: 1,
    fileParallelism: true,
    isolate: true,
    poolOptions: {
      threads: {
        singleThread: false,
        useAtomics: true,
      },
    },
    // 防止单测试卡死时无限挂起
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
