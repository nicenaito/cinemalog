import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { displayNameSchema } from "@shared/schemas";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Fingerprint, KeyRound, Loader2, TriangleAlert } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { authConfigQuery, meQuery, queryClient } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeRedirect } from "@/lib/safe-redirect";
import { passkeyErrorMessage } from "@/lib/webauthn";

function validateSearch(search: Record<string, unknown>): { redirect?: string } {
  // 元の検索パラメータにマージされるため、不正値も明示的に上書きする。
  return { redirect: safeRedirect(search.redirect, window.location.origin) };
}

export const Route = createFileRoute("/login")({
  validateSearch,
  beforeLoad: async ({ context, search }) => {
    const me = await context.queryClient.ensureQueryData(meQuery).catch(() => null);
    if (me) throw redirect({ href: safeRedirect(search.redirect, window.location.origin) ?? "/" });
  },
  // 上端に出した通知が、ログイン後のヘッダーに重ならないように閉じる
  onLeave: () => {
    toast.dismiss();
  },
  component: LoginPage,
});

type Mode = "login" | "register";

function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const config = useQuery(authConfigQuery).data;
  const supported = typeof window !== "undefined" && browserSupportsWebAuthn();
  const nameInput = useRef<HTMLInputElement>(null);
  const registerButton = useRef<HTMLButtonElement>(null);
  const hasSwitched = useRef(false);

  useLayoutEffect(() => {
    if (!hasSwitched.current) return;
    (mode === "register" ? nameInput.current : registerButton.current)?.focus();
  }, [mode]);

  function switchMode(next: Mode) {
    hasSwitched.current = true;
    setMode(next);
  }

  return (
    <main className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-[clamp(12px,4dvh,56px)] bg-lid pt-[clamp(12px,4dvh,48px)] pb-6 text-lid-foreground lg:pb-12">
        <div aria-hidden className="flex h-[clamp(96px,24dvh,220px)] items-center">
          <div className="relative flex h-[84%] w-[72%] max-w-md items-center border-y-[clamp(8px,2dvh,16px)] border-r-[clamp(8px,2dvh,16px)] border-lid-foreground">
            <div className="h-[72%] w-4/5 bg-lamp" />
          </div>
        </div>
        <div className="space-y-3 px-6 lg:px-12">
          <p className="text-2xl font-extrabold">シネハコ</p>
          <h1 className="text-[1.75rem] leading-[1.4] font-extrabold sm:text-[2.125rem]">
            観た映画を、<br />仲間とひとつの<br />ハコに。
          </h1>
          <p className="text-[0.9375rem] leading-[1.7]">
            映画館で観た一本を、<br className="sm:hidden" /><wbr />感想といっしょに残せます。
          </p>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-center bg-card px-6 py-5 text-card-foreground sm:py-8">
        <div className="w-full max-w-sm space-y-3">
          {mode === "login" ? (
            <>
              {supported ? (
                <div className="space-y-2">
                  <LoginPanel />
                  <Button ref={registerButton} size="lg" variant="outline" className="w-full" onClick={() => switchMode("register")}>
                    {config?.registrationCodeRequired ? "招待コードで新規登録" : "新規登録"}
                  </Button>
                </div>
              ) : (
                <p className="flex gap-2 text-sm text-destructive">
                  <TriangleAlert aria-hidden className="size-4 shrink-0" />
                  このブラウザはパスキーに対応していません。最新の Safari・Chrome・Edge・Firefox をお使いください。
                </p>
              )}
              <p className="text-[0.8125rem] leading-[1.7] text-muted-foreground">
                パスキーは、パスワードの代わりに端末の指紋・顔認証・画面ロックでログインする仕組みです。
              </p>
            </>
          ) : (
            <>
              <RegisterPanel registrationCodeRequired={config?.registrationCodeRequired} nameRef={nameInput} />
              <Button size="lg" variant="ghost" className="w-full" onClick={() => switchMode("login")}>
                ログインに戻る
              </Button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function useAfterSignIn() {
  const navigate = useNavigate();
  const { redirect: redirectTo } = Route.useSearch();
  return async (me: Awaited<ReturnType<typeof api.me>>) => {
    queryClient.setQueryData(meQuery.queryKey, me);
    await navigate({ href: safeRedirect(redirectTo, window.location.origin) ?? "/" });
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

function RegisterPanel({ registrationCodeRequired, nameRef }: {
  registrationCodeRequired?: boolean;
  nameRef: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const afterSignIn = useAfterSignIn();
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
          ref={nameRef}
          id={`${id}-name`}
          autoComplete="nickname"
          maxLength={40}
          placeholder="タイムラインに表示される名前"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </div>
      {registrationCodeRequired && (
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
