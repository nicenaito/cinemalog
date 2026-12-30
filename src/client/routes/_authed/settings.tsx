import { startRegistration } from "@simplewebauthn/browser";
import { displayNameSchema } from "@shared/schemas";
import type { Passkey } from "@shared/types";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Cloud, KeyRound, Loader2, Pencil, Plus, Smartphone, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, isUnauthenticated } from "@/api/client";
import { meQuery, passkeysQuery, queryClient } from "@/api/queries";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, formatRelative } from "@/lib/format";
import { passkeyErrorMessage } from "@/lib/webauthn";

export const Route = createFileRoute("/_authed/settings")({
  component: SettingsPage,
});

// ログイン画面では下側に登録ボタンがあるため、移動先で見せる通知は上端に出す
const onLoginPage = { position: "top-center" } as const;

function SettingsPage() {
  return (
    <section className="space-y-4">
      <h1 className="mx-2 text-2xl leading-[1.35] font-extrabold">設定</h1>
      <div className="record-box">
        <ProfileSection />
        <PasskeysSection />
        <RevokeSessionsSection />
        <DeleteAccountSection />
      </div>
    </section>
  );
}

function ProfileSection() {
  const id = useId();
  const me = useQuery(meQuery).data;
  const [displayName, setDisplayName] = useState(me?.displayName ?? "");
  const [error, setError] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: api.updateMe,
    onSuccess: (updated) => {
      queryClient.setQueryData(meQuery.queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ["checkins"] });
      void queryClient.invalidateQueries({ queryKey: ["user", updated.id] });
      toast.success("表示名を変更しました");
    },
    onError: (err) => setError(err.message),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(displayName);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? null);
      return;
    }
    setError(null);
    update.mutate({ displayName: parsed.data });
  }

  return (
    <section className="box-section" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="box-label">プロフィール</h2>
      <div className="box-body space-y-3">
        <p className="text-[0.9375rem] leading-[1.7] text-muted-foreground">タイムラインに表示される名前です。</p>
        <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={handleSubmit} noValidate>
          <div className="flex-1 space-y-2">
            <Label htmlFor={`${id}-name`}>表示名</Label>
            <Input
              id={`${id}-name`}
              maxLength={40}
              value={displayName}
              aria-invalid={error ? true : undefined}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </div>
          <Button type="submit" size="lg" disabled={update.isPending || displayName.trim() === me?.displayName}>
            {update.isPending && <Loader2 className="animate-spin" />}
            保存
          </Button>
        </form>
        {error && (
          <p className="text-destructive mt-2 text-sm" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function PasskeysSection() {
  const id = useId();
  const passkeys = useQuery(passkeysQuery);
  const add = useMutation({
    mutationFn: async () => {
      const optionsJSON = await api.addPasskeyOptions();
      const response = await startRegistration({ optionsJSON });
      await api.addPasskeyVerify(response);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });
      toast.success("パスキーを追加しました");
    },
    onError: (err) => {
      const message = passkeyErrorMessage(err);
      if (message) toast.error(message);
    },
  });
  const items = passkeys.data?.items ?? [];

  return (
    <section className="box-section" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="box-label">パスキー</h2>
      <div className="box-body space-y-3">
        <p className="text-[0.9375rem] leading-[1.7] text-muted-foreground">別の端末からもログインできるよう、2 つ以上登録しておくと安心です。パスキーをすべて失うとログインできなくなります。</p>
        {passkeys.isPending ? (
          <Loader2 className="text-muted-foreground animate-spin" />
        ) : items.length === 0 ? null : (
          <ul className="divide-y border-y">
            {items.map((passkey) => (
              <PasskeyRow key={passkey.id} passkey={passkey} canDelete={items.length > 1} />
            ))}
          </ul>
        )}
        <Button variant="outline" onClick={() => add.mutate()} disabled={add.isPending}>
          {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          パスキーを追加
        </Button>
      </div>
    </section>
  );
}

function RevokeSessionsSection() {
  const id = useId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const submitting = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const revoke = useMutation({
    mutationFn: api.revokeAllSessions,
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: "/login", replace: true });
      toast.success("すべての端末からログアウトしました", onLoginPage);
    },
    onError: async (error) => {
      if (!isUnauthenticated(error)) return;
      queryClient.clear();
      await navigate({ to: "/login", replace: true });
      toast.error("ログインが切れていました。ログインし直して、もう一度実行してください", onLoginPage);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  function handleOpenChange(nextOpen: boolean) {
    if (submitting.current) return;
    setOpen(nextOpen);
    if (!nextOpen) revoke.reset();
  }

  function handleRevoke() {
    if (submitting.current) return;
    submitting.current = true;
    dialog.current?.focus();
    revoke.mutate();
  }

  return (
    <section className="box-section" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="box-label">ログアウト</h2>
      <div className="box-body space-y-3">
        <p className="text-[0.9375rem] leading-[1.7] text-muted-foreground">
          端末をなくしたときや、ログアウトし忘れた端末があるときに使います。この端末やアプリもふくめて、すべてログアウトします。
        </p>
        <div className="space-y-2 text-[0.9375rem] leading-[1.7] text-muted-foreground">
          <p>端末をなくしたときは、次の順で進めてください。パスキーが残っていると、もう一度ログインできることがあります。</p>
          <ol className="list-decimal space-y-1 ps-6">
            <li>手元で使えるパスキーがあるか確認します。なければ、上の「パスキーを追加」で登録します。</li>
            <li>なくした端末のパスキーと、見覚えのないパスキーを削除します。</li>
            <li>下のボタンで、すべての端末からログアウトします。</li>
          </ol>
          <p>パスキーが「同期済み」の場合は、ほかの端末と共有されています。端末を探す機能などで、なくした端末のロックや消去もしてください。</p>
        </div>
        <AlertDialog open={open} onOpenChange={handleOpenChange}>
          <AlertDialogTrigger asChild>
            <Button variant="outline">すべての端末からログアウト</Button>
          </AlertDialogTrigger>
          <AlertDialogContent
            ref={dialog}
            onKeyDown={(event) => {
              if (submitting.current && event.key === "Tab") event.preventDefault();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>すべての端末からログアウトしますか？</AlertDialogTitle>
              <AlertDialogDescription>
                この端末もログアウトします。投稿などは消えません。続けて使うには、パスキーでもう一度ログインします。手元で使えるパスキーがないときは、キャンセルして先に追加してください。
              </AlertDialogDescription>
            </AlertDialogHeader>
            {revoke.error && <p className="text-destructive text-sm" role="alert">{revoke.error.message}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={revoke.isPending}>キャンセル</AlertDialogCancel>
              <Button type="button" variant="default" disabled={revoke.isPending} onClick={handleRevoke}>
                {revoke.isPending && <Loader2 className="animate-spin" aria-hidden />}
                ログアウトする
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}

function DeleteAccountSection() {
  const id = useId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const submitting = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const remove = useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: "/login", replace: true });
      toast.success("退会しました", onLoginPage);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const canSubmit = confirmation.trim() === "退会" && !remove.isPending;

  function handleOpenChange(nextOpen: boolean) {
    if (submitting.current) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setConfirmation("");
      remove.reset();
    }
  }

  return (
    <section className="box-section" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="box-label">退会</h2>
      <div className="box-body space-y-3">
        <p className="text-[0.9375rem] leading-[1.7] text-muted-foreground">アカウントと自分の投稿を削除します。</p>
        <AlertDialog open={open} onOpenChange={handleOpenChange}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="border-destructive text-destructive">退会する</Button>
          </AlertDialogTrigger>
          <AlertDialogContent
            ref={dialog}
            onKeyDown={(event) => {
              if (submitting.current && event.key === "Tab") event.preventDefault();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>退会しますか？</AlertDialogTitle>
              <AlertDialogDescription>
                自分の投稿、その投稿に付いた他の人のリアクション、自分が付けたリアクションが削除されます。
                この操作は取り消せません。端末に残ったパスキーは、端末の設定から削除してください。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!canSubmit || submitting.current) return;
                submitting.current = true;
                dialog.current?.focus();
                remove.mutate();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor={id}>確認のため「退会」と入力してください</Label>
                <Input id={id} autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={remove.isPending} />
              </div>
              {remove.error && <p className="text-destructive text-sm" role="alert">{remove.error.message}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel type="button" disabled={remove.isPending}>キャンセル</AlertDialogCancel>
                <Button type="submit" variant="destructive" disabled={!canSubmit}>
                  {remove.isPending && <Loader2 className="animate-spin" />}
                  退会する
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}

function PasskeyRow({ passkey, canDelete }: { passkey: Passkey; canDelete: boolean }) {
  const id = useId();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState(passkey.name);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });

  const rename = useMutation({
    mutationFn: () => api.renamePasskey(passkey.id, name.trim()),
    onSuccess: () => {
      setRenameOpen(false);
      void invalidate();
    },
    onError: (err) => toast.error(err.message),
  });
  const remove = useMutation({
    mutationFn: () => api.deletePasskey(passkey.id),
    onSuccess: () => {
      void invalidate();
      toast.success("パスキーを削除しました");
    },
    onError: (err) => toast.error(err.message),
  });
  const Icon = passkey.backedUp ? Cloud : passkey.deviceType === "singleDevice" ? KeyRound : Smartphone;

  return (
    <li className="flex flex-wrap items-center justify-end gap-2 px-1 py-2 sm:px-3">
      <div className="flex min-w-[min(100%,9rem)] flex-1 items-center gap-2">
        <Icon className="text-muted-foreground size-5 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{passkey.name}</p>
          <p className="text-xs wrap-anywhere text-muted-foreground">
            {formatDate(passkey.createdAt)} に登録
            {passkey.lastUsedAt && `・最終使用 ${formatRelative(passkey.lastUsedAt)}`}
            {passkey.backedUp && "・同期済み"}
          </p>
        </div>
      </div>
      <div className="flex max-w-full flex-wrap justify-end gap-2">
        <Button variant="ghost" size="icon-lg" aria-label={`${passkey.name} の名前を変更`} onClick={() => setRenameOpen(true)}>
          <Pencil />
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={`${passkey.name} を削除`}
          disabled={!canDelete}
          title={canDelete ? undefined : "最後のパスキーは削除できません"}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2 />
        </Button>
      </div>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) rename.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>パスキーの名前を変更</DialogTitle>
              <DialogDescription>どの端末のパスキーか分かる名前にしておくと便利です。</DialogDescription>
            </DialogHeader>
            <div className="my-4 space-y-2">
              <Label htmlFor={`${id}-name`}>名前</Label>
              <Input id={`${id}-name`} maxLength={40} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={rename.isPending || !name.trim()}>
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>「{passkey.name}」を削除しますか?</AlertDialogTitle>
            <AlertDialogDescription>
              このパスキーではログインできなくなります。すでにログインしている端末は、ログアウトされません。端末側に残ったパスキーは、端末の設定から削除してください。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
