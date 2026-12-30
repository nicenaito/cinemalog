import { expect, it } from "vitest";
import generatedSpec from "../../../docs/api/openapi.json";
import { getV1OpenApiDocument } from "./app";

function expectCompatibleShape(value: unknown, path = "#") {
  if (value === null || typeof value !== "object") return;

  if ("enum" in value) {
    expect(value, path).toMatchObject({ type: "string" });
    expect(path).toMatch(/^#\/components\/schemas\/[^/]+$/);
    expect(Array.isArray(value.enum), path).toBe(true);
    expect((value.enum as unknown[]).every((item) => typeof item === "string"), path).toBe(true);
  }
  if ("allOf" in value) {
    expect(value, path).toEqual({
      allOf: [{ $ref: expect.stringMatching(/^#\/components\/schemas\/[^/]+$/) }],
      nullable: true,
    });
  }
  for (const [key, child] of Object.entries(value)) expectCompatibleShape(child, `${path}/${key}`);
}

it("生成した OpenAPI 文書がリポジトリの JSON と一致する", () => {
  expect(JSON.parse(JSON.stringify(getV1OpenApiDocument()))).toEqual(generatedSpec);
});

it("nullable は使用箇所に置き、名前付き文字列 enum と許可された allOf のみを使う", () => {
  for (const [name, component] of Object.entries(generatedSpec.components.schemas)) {
    expect(component, name).not.toHaveProperty("nullable");
  }
  expectCompatibleShape(generatedSpec);

  const { PasskeyDeviceType, Passkey, Movie, Checkin, CheckinPage } = generatedSpec.components.schemas;
  expect(PasskeyDeviceType).toEqual({ type: "string", enum: ["singleDevice", "multiDevice"] });
  expect(Passkey.properties.deviceType).toEqual({ $ref: "#/components/schemas/PasskeyDeviceType" });
  for (const field of [Passkey.properties.lastUsedAt, Movie.properties.imageUrl, Movie.properties.description,
    Checkin.properties.rating, CheckinPage.properties.nextCursor]) {
    expect(field).toHaveProperty("nullable", true);
  }
});

it("映画 URL と絵文字の制約はパターンを使わずに記述する", () => {
  const { paths, components } = generatedSpec;
  const movieUrlFields = [
    paths["/movies/preview"].post.requestBody.content["application/json"].schema.properties.url,
    paths["/checkins"].post.requestBody.content["application/json"].schema.properties.movieUrl,
  ];
  for (const schema of movieUrlFields) {
    expect(schema).toMatchObject({ type: "string", maxLength: 2048, description: expect.stringContaining("eiga.com") });
    expect(schema).not.toHaveProperty("pattern");
  }

  const emojiFields = [
    components.schemas.ReactionSummary.properties.emoji,
    paths["/checkins/{id}/reactions"].post.requestBody.content["application/json"].schema.properties.emoji,
    paths["/checkins/{id}/reactions/{emoji}"].delete.parameters.find(({ name }) => name === "emoji")?.schema,
  ];
  for (const schema of emojiFields) {
    expect(schema).toMatchObject({ type: "string", minLength: 1, maxLength: 32, description: expect.stringContaining("RGI 絵文字") });
    expect(schema).not.toHaveProperty("pattern");
  }
});

it("24 の操作と認証境界を記述する", () => {
  const { paths, openapi, info, servers } = generatedSpec;
  expect(openapi).toBe("3.0.3");
  expect(info).toEqual({ title: "Cinehako Mobile API", version: "1.0.0" });
  expect(servers).toEqual([{ url: "/api/v1" }]);
  const publicOperations = new Set([
    "GET /auth/config", "POST /auth/register/options", "POST /auth/register/verify",
    "POST /auth/login/options", "POST /auth/login/verify",
  ]);
  const operations = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({ key: `${method.toUpperCase()} ${path}`, operation })),
  );
  expect(operations).toHaveLength(24);
  expect(new Set(operations.map(({ operation }) => operation.operationId)).size).toBe(24);
  for (const { key, operation } of operations) {
    if (publicOperations.has(key)) {
      expect(operation, key).not.toHaveProperty("security");
    } else {
      expect(operation, key).toHaveProperty("security", [{ bearerAuth: [] }]);
      expect(operation, key).toHaveProperty('responses.401.headers.WWW-Authenticate');
    }
  }
  expect(paths).not.toHaveProperty("/openapi.json");
});

it("ログインオプションの任意ボディと verify の必須チャレンジ ID を記述する", () => {
  const { paths, components } = generatedSpec;
  expect(paths["/auth/login/options"].post.requestBody).toEqual({
    required: false, content: { "application/json": { schema: { type: "object" } } },
  });
  for (const path of ["/auth/register/verify", "/auth/login/verify", "/me/passkeys/verify"] as const) {
    const { requestBody } = paths[path].post;
    expect(requestBody.required).toBe(true);
    expect(requestBody.content["application/json"].schema.required).toContain("challengeId");
  }
  const { RegistrationResponseJSON, AuthenticationResponseJSON } = components.schemas;
  expect(RegistrationResponseJSON.properties.response.required).toContain("attestationObject");
  expect(AuthenticationResponseJSON.properties.response.required).toContain("signature");
  expect(paths["/me/passkeys/verify"].post.responses["201"].content["application/json"].schema).toEqual({
    $ref: "#/components/schemas/Passkey",
  });
});

it("退会・全端末ログアウトと対象の書き込み操作のレート制限を記述する", () => {
  const { paths } = generatedSpec;
  const deleteMe = paths["/me"].delete;
  expect(deleteMe.operationId).toBe("deleteMe");
  expect(deleteMe.security).toEqual([{ bearerAuth: [] }]);
  expect(deleteMe).not.toHaveProperty("requestBody");
  expect(Object.keys(deleteMe.responses)).toEqual(["204", "401", "429"]);
  expect(deleteMe.responses["204"]).not.toHaveProperty("content");
  expect(deleteMe.responses["401"]).toHaveProperty("headers.WWW-Authenticate");

  const revokeAllSessions = paths["/me/sessions"].delete;
  expect(revokeAllSessions.operationId).toBe("revokeAllSessions");
  expect(revokeAllSessions).not.toHaveProperty("requestBody");
  expect(Object.keys(revokeAllSessions.responses)).toEqual(["204", "401", "429"]);
  expect(revokeAllSessions.responses["204"]).not.toHaveProperty("content");

  for (const operation of [
    deleteMe,
    revokeAllSessions,
    paths["/me"].patch,
    paths["/me/passkeys/options"].post,
    paths["/me/passkeys/verify"].post,
    paths["/me/passkeys/{id}"].patch,
    paths["/me/passkeys/{id}"].delete,
    paths["/checkins/{id}"].delete,
    paths["/checkins/{id}/reactions/{emoji}"].delete,
  ]) {
    expect(operation.responses["429"], operation.operationId).toMatchObject({ description: "rate_limited" });
  }
});
