import { describe, expect, it } from "vitest";
import { REVIEW_MAX_LEN, validateLogInput } from "./validate-log-input";

function log(overrides: Partial<Parameters<typeof validateLogInput>[0]> = {}) {
  return { rating: 7.5, review: "", tags: [], live: false, ...overrides };
}

describe("validateLogInput", () => {
  it("accepts a valid payload", () => {
    expect(validateLogInput(log())).toBeNull();
  });

  it("accepts the full 1.0-10.0 range", () => {
    expect(validateLogInput(log({ rating: 1 }))).toBeNull();
    expect(validateLogInput(log({ rating: 10 }))).toBeNull();
  });

  it("accepts a known tag", () => {
    expect(validateLogInput(log({ tags: ["Comeback"] }))).toBeNull();
  });

  it("rejects a rating below 1", () => {
    expect(validateLogInput(log({ rating: 0 }))).not.toBeNull();
  });

  it("rejects a rating above 10", () => {
    expect(validateLogInput(log({ rating: 9999 }))).not.toBeNull();
  });

  it("rejects a non-finite rating", () => {
    expect(validateLogInput(log({ rating: NaN }))).not.toBeNull();
    expect(validateLogInput(log({ rating: Infinity }))).not.toBeNull();
  });

  it("rejects a tag outside the fixed vocabulary", () => {
    expect(
      validateLogInput(log({ tags: ["<script>alert(1)</script>"] })),
    ).not.toBeNull();
  });

  it("accepts a review at the max length", () => {
    expect(
      validateLogInput(log({ review: "a".repeat(REVIEW_MAX_LEN) })),
    ).toBeNull();
  });

  it("rejects a review over the max length", () => {
    expect(
      validateLogInput(log({ review: "a".repeat(REVIEW_MAX_LEN + 1) })),
    ).not.toBeNull();
  });

  it("rejects a non-string review", () => {
    expect(
      validateLogInput(log({ review: 12345 as unknown as string })),
    ).not.toBeNull();
  });
});
