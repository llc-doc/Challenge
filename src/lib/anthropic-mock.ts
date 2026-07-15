import full from "../fixtures/deck.full.json";
import truncated from "../fixtures/deck.truncated.json";

/**
 * A deterministic stand-in for the streaming Anthropic client used by the real
 * ClickedOn content pipeline. It never hits the network: behaviour is driven
 * entirely by `behavior` + a per-run call counter, so tests are reproducible.
 *
 * - "ok"                  -> returns the full fenced-JSON response.
 * - "truncate-once"       -> the FIRST call returns a response cut off mid-JSON
 *                            (as if the stream dropped); later calls return full.
 * - "transient-429-twice" -> the first TWO calls throw a 429; the third succeeds.
 * - "always-429"          -> every call throws a 429.
 */
export type MockBehavior =
  | "ok"
  | "truncate-once"
  | "transient-429-twice"
  | "always-429";

export interface MockState {
  calls: number;
}

export interface TransientError extends Error {
  status?: number;
}

export async function mockStream(
  behavior: MockBehavior,
  state: MockState,
): Promise<string> {
  state.calls += 1;

  if (behavior === "always-429") {
    const err: TransientError = new Error("Rate limited (429)");
    err.status = 429;
    throw err;
  }

  if (behavior === "transient-429-twice" && state.calls <= 2) {
    const err: TransientError = new Error("Rate limited (429)");
    err.status = 429;
    throw err;
  }

  if (behavior === "truncate-once" && state.calls === 1) {
    return (truncated as { text: string }).text;
  }

  return (full as { text: string }).text;
}