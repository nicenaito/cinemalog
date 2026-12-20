import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { displayNameSchema } from "@shared/schemas";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Fingerprint, KeyRound, Loader2, TriangleAlert } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { api } from "@/api/client";
import { authConfigQuery, meQuery, queryClient } from "@/api/queries";
import { Logo } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { passkeyErrorMessage } from "@/lib/webauthn";
import { cn } from "@/lib/utils";

/**
 * 同一オリジンのパスだけを戻り先として受け付ける(オープンリダイレクト対策)。
 * ルート定義は初期バンドルに入るため、zod を使わずに検証する。
 */
function validateSearch(search: Record<string, unknown>): { redirect?: string } {
  const value = search.redirect;
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
    ? { redirect: value }
    : {};
}

export const Route = createFileRoute("/login")({
  validateSearch,
  beforeLoad: async ({ context, search }) => {
    const me = await context.queryClient.ensureQueryData(meQuery).catch(() => null);
    if (me) throw redirect({ href: search.redirect ?? "/" });
  },
  component: LoginPage,
});

type Mode = "login" | "register";

function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const supported = typeof window !== "undefined" && browserSupportsWebAuthn();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="mb-8 flex flex-col items-center gap-3 text-center">
        <Logo />
        <p className="text-muted-foreground text-balance">
          観た映画と映画館を記録して、
          <wbr />
          みんなと感想を分かち合おう。
        </p>
      </div>

      <div className="bg-card/80 w-full max-w-sm rounded-2xl border p-6 shadow-xl backdrop-blur-sm">
        <div className="bg-muted mb-6 grid grid-cols-2 gap-1 rounded-lg p-1" role="tablist">
          {(["login", "register"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "rounded-md py-1.5 text-sm font-medium transition-colors",
                mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value === "login" ? "ログイン" : "新規登録"}
            </button>
          ))}
        </div>

        {!supported ? (
          <p className="text-destructive flex gap-2 text-sm">
            <TriangleAlert className="size-4 shrink-0" />
            このブラウザはパスキーに対応していません。最新の Safari・Chrome・Edge・Firefox をお使いください。
          </p>
        ) : mode === "login" ? (
          <LoginPanel />
        ) : (
          <RegisterPanel />
        )}
      </div>
      <p className="text-muted-foreground mt-6 max-w-sm text-center text-xs leading-relaxed">
        パスキーは、パスワードの代わりに端末の指紋・顔認証・画面ロックでログインする仕組みです。
      </p>
    </main>
  );
}

function useAfterSignIn() {
  const navigate = useNavigate();
  const { redirect: redirectTo } = Route.useSearch();
  return async (me: Awaited<ReturnType<typeof api.me>>) => {
    queryClient.setQueryData(meQuery.queryKey, me);
    await navigate({ href: redirectTo ?? "/" });
  };
}

function LoginPanel() {
  const afterSignIn = useAfterSignIn();
  const [error, setError] = useState<string | null>(null);
  const login = useMutation({
    mutationFn: async () => {
      const optionsJSON = await api.loginOptions();
      const response = await startAuthentication({ optionsJSON });
      return api.loginVerify(response);
    },
    onMutate: () => setError(null),
    onSuccess: afterSignIn,
    onError: (err) => setError(passkeyErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <Button size="lg" className="w-full" disabled={login.isPending} onClick={() => login.mutate()}>
        {login.isPending ? <Loader2 className="animate-spin" /> : <Fingerprint />}
        パスキーでログイン
      </Button>
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function RegisterPanel() {
  const id = useId();
  const afterSignIn = useAfterSignIn();
  const config = useQuery(authConfigQuery).data;
  const [displayName, setDisplayName] = useState("");
  const [registrationCode, setRegistrationCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const register = useMutation({
    mutationFn: async () => {
      const optionsJSON = await api.registerOptions({
        displayName,
        registrationCode: registrationCode || undefined,
      });
      const response = await startRegistration({ optionsJSON });
      return api.registerVerify(response);
    },
    onMutate: () => setError(null),
    onSuccess: afterSignIn,
    onError: (err) => setError(passkeyErrorMessage(err)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(displayName);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "表示名を確認してください");
      return;
    }
    register.mutate();
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>表示名</Label>
        <Input
          id={`${id}-name`}
          autoComplete="nickname"
          maxLength={40}
          placeholder="タイムラインに表示される名前"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </div>
      {config?.registrationCodeRequired && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-code`}>招待コード</Label>
          <Input
            id={`${id}-code`}
            autoComplete="off"
            value={registrationCode}
            onChange={(event) => setRegistrationCode(event.target.value)}
          />
        </div>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={register.isPending}>
        {register.isPending ? <Loader2 className="animate-spin" /> : <KeyRound />}
        パスキーを作成して登録
      </Button>
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
