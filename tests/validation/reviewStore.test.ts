import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyReview, hashText, loadReviews, saveReviews, summarizeReviews, MAX_COMMENT } from "@/lib/validation/reviewStore";

const mk = () => ({ seed: 1, parserVersion: "t", reviews: {} as Record<string, never> }) as unknown as ReturnType<typeof loadReviews>;

describe("review store", () => {
  it("records status and comment independently without losing the other", () => {
    const d = mk();
    applyReview(d, "f:1", "h", { status: "mismatch" });
    applyReview(d, "f:1", "h", { comment: "bench should be 185" });
    expect(d.reviews["f:1"]).toMatchObject({ status: "mismatch", comment: "bench should be 185" });
    applyReview(d, "f:1", "h", { status: "matches" });
    expect(d.reviews["f:1"]!.comment).toBe("bench should be 185");
  });

  it("rejects invalid status and oversized comments", () => {
    const d = mk();
    expect(() => applyReview(d, "f:1", "h", { status: "bogus" })).toThrow();
    expect(() => applyReview(d, "f:1", "h", { comment: "x".repeat(MAX_COMMENT + 1) })).toThrow();
    expect(() => applyReview(d, "f:1", "h", { comment: 5 })).toThrow();
  });

  it("flags a review as stale when the source text changed", () => {
    const d = mk();
    applyReview(d, "f:1", hashText("old"), { status: "matches" });
    const s = summarizeReviews(d, 1, { "f:1": hashText("new") });
    expect(s.stale).toBe(1);
    expect(s.matches).toBe(0);
    expect(s.unreviewed).toBe(1);
  });

  it("persists atomically and reloads", () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rev-")), "r.json");
    const d = mk();
    applyReview(d, "f:1", "h", { status: "unsure", comment: "ask" });
    saveReviews(f, d);
    expect(loadReviews(f, 1, "t").reviews["f:1"]).toMatchObject({ status: "unsure", comment: "ask" });
    expect(fs.existsSync(`${f}.tmp`)).toBe(false);
  });
});
