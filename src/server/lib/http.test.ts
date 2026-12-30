import { DrizzleQueryError } from "drizzle-orm/errors";
import { expect, it } from "vitest";
import { describeError } from "./http";

it("Drizzle のクエリエラーは原因を記録し、SQL と値を省く", () => {
  const cause = new Error("D1_ERROR: database unavailable");
  const error = new DrizzleQueryError("INSERT INTO example VALUES (?)", ["テスト用バインド値"], cause);
  expect(describeError(error)).toBe("DrizzleQueryError: D1_ERROR: database unavailable");
  expect(describeError(cause)).toBe("Error: D1_ERROR: database unavailable");
});
