import { extractJson } from "./extract-json";
import {
  mockStream,
  type MockBehavior,
  type MockState,
  type TransientError,
} from "./anthropic-mock";

export interface GenerateInput {
  /** Drives the mock streaming client (see anthropic-mock.ts). */
  behavior: MockBehavior;
  /** Hands the finished draft to the next pipeline stage. May reject. */
  advanceToNextStage: () => Promise<void>;
  /** Returns true once the draft passes review. Scripted by callers/tests. */
  reviewPasses: (attempt: number) => boolean;
}

export interface GenerateResult {
  status: "ok" | "error";
  attempts: number;
}

const MAX_REVISIONS = 3;
const MAX_MODEL_ATTEMPTS = 3;

function isRetriableModelError(error: unknown): boolean {
  if (error instanceof SyntaxError) {
    return true;
  }

  if (error instanceof Error && error.message === "No fenced JSON block found") {
    return true;
  }

  const transient = error as TransientError;
  return transient?.status === 429;
}

/**
 * Runs one content-generation pass: stream a draft, extract it, revise until it
 * passes review, then hand off to the next stage.
 *
 * This is a faithful (stripped-down) reproduction of the real pipeline — and it
 * ships with three real bugs from that pipeline. Your job is to fix them so the
 * test suite passes. See the README for the symptoms. (Do not edit the tests.)
 */
export async function generate(input: GenerateInput): Promise<GenerateResult> {
  const state: MockState = { calls: 0 };

  // The model call can fail transiently (rate limits) or return a truncated
  // stream. Retry a few times before surfacing an error.
  for (
    let modelAttempt = 1;
    modelAttempt <= MAX_MODEL_ATTEMPTS;
    modelAttempt += 1
  ) {
    try {
      const text = await mockStream(input.behavior, state);
      extractJson(text);
      break;
    } catch (error) {
      const outOfAttempts = modelAttempt === MAX_MODEL_ATTEMPTS;
      if (!isRetriableModelError(error) || outOfAttempts) {
        return { status: "error", attempts: 0 };
      }
    }
  }

  // Revise until the draft passes review, with a hard cap.
  let attempt = 0;
  let reviewPassed = input.reviewPasses(attempt);

  while (!reviewPassed && attempt < MAX_REVISIONS) {
    attempt += 1;
    reviewPassed = input.reviewPasses(attempt);
  }

  if (!reviewPassed) {
    return { status: "error", attempts: attempt };
  }

  // Hand-off failures must surface so stalled runs are visible.
  try {
    await input.advanceToNextStage();
  } catch {
    return { status: "error", attempts: attempt };
  }

  return { status: "ok", attempts: attempt };
}

export { MAX_REVISIONS };