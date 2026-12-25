import { describe, expect, it } from "vitest";
import { initials } from "./Avatar";

describe("initials", () => {
  it("returns a placeholder for an empty name", () => {
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
  });

  it("takes one letter from each of the first two words", () => {
    expect(initials("Jane Doe")).toBe("JD");
  });

  it("takes the first two letters of a single-word name", () => {
    expect(initials("Jane")).toBe("JA");
  });

  it("ignores extra words beyond the first two", () => {
    expect(initials("Jane Q Doe")).toBe("JQ");
  });

  it("handles an astral-plane character (surrogate pair) as a whole unit", () => {
    // U+1F600 GRINNING FACE is a surrogate pair in UTF-16 -- plain
    // string indexing would split it and produce a broken glyph.
    expect(initials("😀 Smith")).toBe("😀S");
    expect(initials("😀")).toBe("😀");
  });
});
