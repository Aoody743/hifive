import { z } from 'zod';

export const activitySegmentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), value: z.string() }),
  z.object({ type: z.literal('gap'), id: z.string(), prefix: z.string(), missingLength: z.number().int().min(1).max(12) }),
]);

export const activityGenerateSchema = z.object({
  model: z.string().trim().min(1).max(128),
  courseId: z.enum(['y9-general-english', 'y10-general-english']),
  prompt: z.string().trim().min(1).max(1200),
  reasoningEffort: z.enum(['off', 'low', 'medium', 'high', 'max']).default('medium'),
});

export const activityResponseSchema = z.object({
  gapId: z.string().min(1).max(12),
  value: z.string().max(24),
});

const activityVersionSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);

export const activityResponsesSchema = z.object({
  responses: z.record(z.string().regex(/^gap-(?:[1-9]|10)$/), z.string().max(12).regex(/^[a-z]*$/i)),
  expectedVersion: activityVersionSchema,
}).strict();

export const activitySubmitSchema = z.object({
  expectedVersion: activityVersionSchema,
}).strict();

export type ActivitySegment = z.infer<typeof activitySegmentSchema>;
export type ActivityGenerateInput = z.infer<typeof activityGenerateSchema>;

export interface ActivitySummary {
  id: string;
  courseId: string;
  grade: 'Y9' | 'Y10';
  type: 'toefl.complete_the_words';
  title: string;
  topic: string;
  difficulty: string;
  createdAt: string;
}

export interface ActivityResultItem {
  gapId: string;
  response: string;
  correct: boolean;
  answer: string;
  explanation: string;
}

export interface ActivityResult {
  correct: number;
  total: number;
  items: ActivityResultItem[];
  submittedAt: string;
}

export interface ActivityAttempt {
  id: string;
  activityId: string;
  status: 'in_progress' | 'submitted';
  responses: Record<string, string>;
  version: number;
  startedAt: string;
  updatedAt: string;
  result?: ActivityResult;
}

export interface PublicActivity {
  activity: ActivitySummary;
  spec: {
    passage: ActivitySegment[];
    timeLimitSeconds: null;
  };
  latestAttempt: ActivityAttempt | null;
}
