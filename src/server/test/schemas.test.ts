import { describe, expect, it } from "vitest";
import { createCheckinSchema, movieUrlSchema, reactionSchema, timelineQuerySchema } from "../../../shared/schemas";

describe("movieUrlSchema", () => {
  it("accepts eiga.com movie URLs", () => {
    expect(movieUrlSchema.parse("https://eiga.com/movie/12345/")).toBe("https://eiga.com/movie/12345/");
  });

  it("strips query and hash for cache normalization", () => {
    expect(movieUrlSchema.parse("https://eiga.com/movie/12345/?ref=top#review")).toBe("https://eiga.com/movie/12345/");
  });

  it("rejects non-eiga URLs", () => {
    expect(() => movieUrlSchema.parse("https://example.com/movie/12345")).toThrow();
  });

  it("rejects http and non-default ports", () => {
    expect(() => movieUrlSchema.parse("http://eiga.com/movie/12345/")).toThrow();
    expect(() => movieUrlSchema.parse("https://eiga.com:8443/movie/12345/")).toThrow();
  });
});

describe("createCheckinSchema", () => {
  it("validates checkin payloads", () => {
    const parsed = createCheckinSchema.parse({
      groupId: crypto.randomUUID(),
      theaterName: "TOHOシネマズ日比谷",
      movieUrl: "https://eiga.com/movie/12345/",
      reviewText: "よかった",
      rating: 4
    });
    expect(parsed.rating).toBe(4);
  });
});

describe("reactionSchema", () => {
  it("accepts single and composite emojis", () => {
    for (const emoji of ["👍", "❤️", "👍🏽", "👨‍👩‍👧", "🇯🇵", ":thumbsup:"]) {
      expect(reactionSchema.parse({ emoji }).emoji).toBe(emoji);
    }
  });

  it("rejects digits, plain text, and multiple emojis", () => {
    for (const emoji of ["1", "#", "abc", "👍👍", ""]) {
      expect(() => reactionSchema.parse({ emoji })).toThrow();
    }
  });
});

describe("timelineQuerySchema", () => {
  it("applies defaults and clamps limit", () => {
    const parsed = timelineQuerySchema.parse({ groupId: crypto.randomUUID() });
    expect(parsed.limit).toBe(20);
    expect(() => timelineQuerySchema.parse({ groupId: crypto.randomUUID(), limit: "999" })).toThrow();
    expect(() => timelineQuerySchema.parse({ groupId: crypto.randomUUID(), limit: "abc" })).toThrow();
  });

  it("validates cursor format", () => {
    const id = crypto.randomUUID();
    expect(timelineQuerySchema.parse({ groupId: id, cursor: `1719900000000_${id}` }).cursor).toBe(`1719900000000_${id}`);
    expect(() => timelineQuerySchema.parse({ groupId: id, cursor: "NaN_x" })).toThrow();
  });

  it("rejects non-uuid groupId", () => {
    expect(() => timelineQuerySchema.parse({ groupId: "abc" })).toThrow();
  });
});
