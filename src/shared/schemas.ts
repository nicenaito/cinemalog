import { z } from "zod";

z.config({ jitless: true });

/** 映画.com の作品 URL。https・eiga.com 配下のみ許可し、クエリとハッシュは除去する(SSRF 対策)。 */
export const movieUrlSchema = z
  .string()
  .trim()
  .min(1, { message: "映画.com の作品ページの URL を入力してください" })
  .max(2048)
  .pipe(z.url({ message: "URL の形式が正しくありません" }))
  .transform((value) => new URL(value))
  .refine((url) => url.protocol === "https:", { message: "https の URL を入力してください" })
  .refine((url) => url.hostname === "eiga.com" || url.hostname.endsWith(".eiga.com"), {
    message: "映画.com の URL を入力してください",
  })
  .refine((url) => url.port === "" && !url.username && !url.password, {
    message: "映画.com の URL を入力してください",
  })
  .transform((url) => {
    url.hash = "";
    url.search = "";
    return url.toString();
  });

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { message: "表示名を入力してください" })
  .max(40, { message: "表示名は 40 文字以内で入力してください" });

export const ratingSchema = z.number().int().min(1).max(5).nullable();

/** YYYY-MM-DD。範囲チェック(未来日の禁止など)はサーバーで行う。 */
export const watchedOnSchema = z.iso.date({ message: "鑑賞日の形式が正しくありません" });

export const checkinInputSchema = z.object({
  theaterName: z
    .string()
    .trim()
    .min(1, { message: "映画館名を入力してください" })
    .max(120, { message: "映画館名は 120 文字以内で入力してください" }),
  movieUrl: movieUrlSchema,
  review: z.string().trim().max(2000, { message: "感想は 2000 文字以内で入力してください" }).default(""),
  rating: ratingSchema.default(null),
  watchedOn: watchedOnSchema,
});

export const checkinUpdateSchema = checkinInputSchema.omit({ movieUrl: true });

// RGI_Emoji は複合絵文字(ZWJ 結合・肌色修飾・国旗)を 1 つの絵文字として扱い、
// \p{Emoji} と違って数字や '#' を許可しない。
const rgiEmojiPattern = new RegExp("^\\p{RGI_Emoji}$", "v");

export const emojiSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(rgiEmojiPattern, { message: "絵文字を 1 つ指定してください" });

export const reactionInputSchema = z.object({ emoji: emojiSchema });

export type CheckinInput = z.input<typeof checkinInputSchema>;
export type CheckinUpdateInput = z.input<typeof checkinUpdateSchema>;
