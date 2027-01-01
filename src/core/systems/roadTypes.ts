import { z } from 'zod';

export const JourneySchema = z.object({
  id: z.number().int().nonnegative(),
  targetNodeId: z.string(),
  path: z.array(z.string()).min(2),
  cursor: z.number().int().nonnegative(),
  status: z.enum(['moving', 'paused', 'encounter', 'combat']),
  reason: z.enum(['manual', 'discovery', 'interrupted']).optional(),
  enemyId: z.string().optional(),
  encounterNodeId: z.string().optional(),
  previousNodeId: z.string().optional(),
  mode: z.enum(['fast', 'safe']),
  escorted: z.boolean().default(false),
});
export type Journey = z.infer<typeof JourneySchema>;

export const RoadStateSchema = z.object({
  combat: z.object({ nodeId: z.string(), enemyId: z.string() }).optional(),
  sequence: z.number().int().nonnegative().default(0),
  hazardMinutes: z.number().nonnegative().default(0),
  rngState: z.number().int().nonnegative(),
  mode: z.enum(['fast', 'safe']).default('fast'),
  stopAtDiscoveries: z.boolean().default(true),
  sites: z.record(z.object({
    discovered: z.boolean().default(false),
    clearedUntil: z.number().default(0),
    searched: z.boolean().default(false),
  })).default({}),
});
export type RoadState = z.infer<typeof RoadStateSchema>;
export type RoadResponse = 'fight' | 'detour' | 'withdraw';

export interface RoadSiteDef {
  id: string;
  label: string;
  magic: 1 | 2 | 3;
  indoor?: boolean;
  shelterFlag?: string;
  guardian?: string;
  discovery?: string;
}
