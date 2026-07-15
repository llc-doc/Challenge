import { describe, it, expect, vi } from "vitest";
import { generate } from "../lib/pipeline copy";

describe("Bonus — persistent rate limits fail cleanly", () => {
  it("returns error after exhausting model retries and never hands off", async () => {
    const advanceToNextStage = vi.fn(async () => {
      /* should never be called */
    });

    const res = await generate({
      behavior: "always-429",
      advanceToNextStage,
      reviewPasses: () => true,
    });

    expect(res.status).toBe("error");
    expect(res.attempts).toBe(0);
    expect(advanceToNextStage).not.toHaveBeenCalled();
  });
});