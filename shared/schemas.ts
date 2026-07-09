import { z } from "zod";

export const movieUrlSchema = z
  .string()
  .max(2048)
  .url()
  .transform((value) => new URL(value))
  .refine((url) => url.protocol === "https:", { message: "https のURLを入力してください" })
  .refine((url) => url.hostname === "eiga.com" || url.hostname.endsWith(".eiga.com"), {
    message: "映画.comのURLを入力してください"
  })
  .refine((url) => url.port === "" && !url.username && !url.password, {
    message: "映画.comのURLを入力してください"
  })
  .transform((url) => {
    url.hash = "";
    url.search = "";
    return url.toString();
  });

export const ratingSchema = z.number().int().min(1).max(5).nullable().optional();

export const createCheckinSchema = z.object({
  groupId: z.string().uuid(),
  theaterName: z.string().trim().min(1).max(120),
  movieUrl: movieUrlSchema,
  reviewText: z.string().trim().max(2000).default(""),
  rating: ratingSchema,
  watchedAt: z.string().datetime().nullable().optional()
});

export const timelineQuerySchema = z.object({
  groupId: z.string().uuid(),
  cursor: z
    .string()
    .regex(/^\d{1,16}_[0-9a-fA-F-]{36}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(1000)
});

// RGI_Emoji は複合絵文字（ZWJ結合・肌色修飾・国旗）を1つの絵文字として扱い、
// \p{Emoji} と違い数字や '#' を誤って許可しない。'v' フラグは TS target の
// 制約を受けないよう RegExp コンストラクタで生成する。
const rgiEmojiPattern = new RegExp("^(\\p{RGI_Emoji}|:[a-z0-9_+\\-]{1,30}:)$", "v");

export const reactionSchema = z.object({
  emoji: z.string().min(1).max(32).regex(rgiEmojiPattern, { message: "絵文字を1つ指定してください" })
});

export const updateGroupSchema = z.object({
  webhookUrl: z.string().url().startsWith("https://discord.com/api/webhooks/").max(512).nullable(),
  notifyChannelId: z.string().trim().max(64).nullable()
});

export type CreateCheckinInput = z.infer<typeof createCheckinSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
