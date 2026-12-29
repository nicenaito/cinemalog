import { checkinInputSchema, checkinUpdateSchema } from "@shared/schemas";
import type { Movie } from "@shared/types";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/api/client";
import { todayJst } from "@/lib/format";
import { Poster } from "./Poster";
import { StarInput } from "./StarRating";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

export type CheckinFormValues = {
  movieUrl: string;
  theaterName: string;
  watchedOn: string;
  rating: number | null;
  review: string;
};

type Props = {
  mode: "create" | "edit";
  initial?: Partial<CheckinFormValues>;
  /** 編集時に表示する作品(URL は変更できない) */
  movie?: Movie;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: CheckinFormValues) => void;
  onCancel?: () => void;
};

type Errors = Partial<Record<keyof CheckinFormValues, string>>;

const REVIEW_MAX = 2000;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-destructive text-sm" role="alert">
      {message}
    </p>
  );
}

function MoviePreviewCard({ movie }: { movie: Movie }) {
  return (
    <div className="record-box">
      <p className="box-label">作品</p>
      <div className="flex items-start gap-3 p-3.5">
        <Poster src={movie.imageUrl} title={movie.title} className="w-16" decorative />
        <div className="min-w-0 space-y-1">
          <p className="leading-snug font-extrabold wrap-break-word">{movie.title}</p>
          {movie.description && (
            <p className="line-clamp-3 text-[0.8125rem] leading-[1.7] wrap-break-word text-muted-foreground">{movie.description}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function CheckinForm({ mode, initial, movie, submitLabel, pending, onSubmit, onCancel }: Props) {
  const id = useId();
  const [values, setValues] = useState<CheckinFormValues>({
    movieUrl: initial?.movieUrl ?? "",
    theaterName: initial?.theaterName ?? "",
    watchedOn: initial?.watchedOn ?? todayJst(),
    rating: initial?.rating ?? null,
    review: initial?.review ?? "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const lastPreviewUrl = useRef<string | null>(null);

  const preview = useMutation({ mutationFn: api.previewMovie });

  const set = <K extends keyof CheckinFormValues>(key: K, value: CheckinFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  /** URL 欄から離れたとき(または貼り付けたとき)に作品情報を取得してプレビューする。 */
  function loadPreview(raw: string) {
    const parsed = checkinInputSchema.shape.movieUrl.safeParse(raw);
    if (!raw.trim()) return;
    if (!parsed.success) {
      setErrors((current) => ({ ...current, movieUrl: parsed.error.issues[0]?.message }));
      return;
    }
    if (lastPreviewUrl.current === parsed.data) return;
    lastPreviewUrl.current = parsed.data;
    preview.mutate(parsed.data, {
      onError: (error) => setErrors((current) => ({ ...current, movieUrl: error.message })),
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const schema = mode === "create" ? checkinInputSchema : checkinUpdateSchema;
    const parsed = schema.safeParse(values);
    const nextErrors: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CheckinFormValues;
        nextErrors[key] ??= issue.message;
      }
    }
    if (values.watchedOn > todayJst()) nextErrors.watchedOn = "鑑賞日は今日以前の日付を指定してください";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    onSubmit(values);
  }

  const shownMovie = mode === "edit" ? movie : preview.data;
  const field = (name: keyof CheckinFormValues) => ({
    id: `${id}-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
  });

  return (
    <form onSubmit={handleSubmit} className="record-box box-body space-y-6 px-[min(0.875rem,5.625vw)] sm:px-5" noValidate>
      {mode === "create" ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-movieUrl`}>映画.com の作品ページ URL <span className="text-xs text-muted-foreground">必須</span></Label>
          <Input
            {...field("movieUrl")}
            aria-required
            aria-describedby={[`${id}-movieUrl-help`, errors.movieUrl && `${id}-movieUrl-error`].filter(Boolean).join(" ")}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://eiga.com/movie/..."
            value={values.movieUrl}
            onChange={(event) => set("movieUrl", event.target.value)}
            onBlur={(event) => loadPreview(event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              setTimeout(() => loadPreview(text), 0);
            }}
          />
          <p id={`${id}-movieUrl-help`} className="text-[0.8125rem] text-muted-foreground">
            映画.com で作品ページを開き、URL を貼り付けます
          </p>
          <div role="status" className="empty:m-0">
            {preview.isPending && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" /> 作品情報を取得しています…
              </p>
            )}
          </div>
          <FieldError id={`${id}-movieUrl-error`} message={errors.movieUrl} />
          {shownMovie && <MoviePreviewCard movie={shownMovie} />}
        </div>
      ) : null}
      {mode === "edit" && shownMovie && <MoviePreviewCard movie={shownMovie} />}

      <div className="space-y-2">
        <Label htmlFor={`${id}-theaterName`}>映画館 <span className="text-xs text-muted-foreground">必須</span></Label>
        <Input
          {...field("theaterName")}
          aria-required
          placeholder="例: TOHOシネマズ 新宿"
          autoComplete="off"
          value={values.theaterName}
          onChange={(event) => set("theaterName", event.target.value)}
        />
        <FieldError id={`${id}-theaterName-error`} message={errors.theaterName} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-watchedOn`}>鑑賞日 <span className="text-xs text-muted-foreground">必須</span></Label>
        <Input
          {...field("watchedOn")}
          aria-required
          type="date"
          max={todayJst()}
          className="w-auto max-w-full px-[min(0.75rem,3.75vw)] text-[length:min(1rem,8.75vw)] sm:text-sm"
          value={values.watchedOn}
          onChange={(event) => set("watchedOn", event.target.value)}
        />
        <FieldError id={`${id}-watchedOn-error`} message={errors.watchedOn} />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span id={`${id}-rating-label`}>評価</span>
          <span className="text-xs text-muted-foreground">任意</span>
        </div>
        <StarInput labelledBy={`${id}-rating-label`} value={values.rating} onChange={(rating) => set("rating", rating)} />
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={`${id}-review`}>感想 <span className="text-xs text-muted-foreground">任意</span></Label>
          <span className={values.review.length > REVIEW_MAX ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
            {values.review.length} / {REVIEW_MAX}
          </span>
        </div>
        <Textarea
          {...field("review")}
          rows={6}
          placeholder="どうでしたか?"
          value={values.review}
          onChange={(event) => set("review", event.target.value)}
        />
        <FieldError id={`${id}-review-error`} message={errors.review} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="ghost" size="lg" className="hidden sm:inline-flex" onClick={onCancel}>
            キャンセル
          </Button>
        )}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="lg" className="sm:hidden" onClick={onCancel}>
            キャンセル
          </Button>
        )}
      </div>
    </form>
  );
}
