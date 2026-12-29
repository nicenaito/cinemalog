import { describe, expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect";

const origin = "https://example.test";

describe("safeRedirect", () => {
  it.each([
    "https://elsewhere.test/",
    "https://example.test/",
    "http://elsewhere.test/",
    "//elsewhere.test/",
    "/\\elsewhere.test/",
    "/\t/elsewhere.test/",
    "/\n/elsewhere.test/",
    "/\r/elsewhere.test/",
    "/users/\tx",
    "/users/x\u0000",
    "/a/..//elsewhere.test/",
    "javascript:void(0)",
    "",
    "users/x",
    undefined,
    null,
    1,
    ["/"],
    { redirect: "/" },
  ].map((value) => [value]))("rejects %j", (value) => {
    expect(safeRedirect(value, origin)).toBeUndefined();
  });

  it.each(["/", "/users/x?view=list", "/checkins/1#a"])("accepts %s", (value) => {
    expect(safeRedirect(value, origin)).toBe(value);
  });

  it("rejects an invalid origin", () => {
    expect(safeRedirect("/", "invalid origin")).toBeUndefined();
  });
});
