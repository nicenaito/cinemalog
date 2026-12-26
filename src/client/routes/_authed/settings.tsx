import { startRegistration } from "@simplewebauthn/browser";
import { displayNameSchema } from "@shared/schemas";
import type { Passkey } from "@shared/types";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Cloud, KeyRound, Loader2, Pencil, Plus, Smartphone, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

function SettingsPage() {
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">設定</h1>
      <ProfileCard />
      <PasskeysCard />
      <DeleteAccountCard />
    </section>
  );
}

function ProfileCard() {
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
    <Card className="bg-card/80">
      <CardHeader>
        <CardTitle>プロフィール</CardTitle>
        <CardDescription>タイムラインに表示される名前です。</CardDescription>
      </CardHeader>
      <CardContent>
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
          <Button type="submit" disabled={update.isPending || displayName.trim() === me?.displayName}>
            {update.isPending && <Loader2 className="animate-spin" />}
            保存
          </Button>
        </form>
        {error && (
          <p className="text-destructive mt-2 text-sm" role="alert">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function PasskeysCard() {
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
    <Card className="bg-card/80">
      <CardHeader>
        <CardTitle>パスキー</CardTitle>
        <CardDescription>
          別の端末からもログインできるよう、2 つ以上登録しておくと安心です。パスキーをすべて失うとログインできなくなります。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {passkeys.isPending ? (
          <Loader2 className="text-muted-foreground animate-spin" />
        ) : items.length === 0 ? null : (
          <ul className="divide-y rounded-lg border">
            {items.map((passkey) => (
              <PasskeyRow key={passkey.id} passkey={passkey} canDelete={items.length > 1} />
            ))}
          </ul>
        )}
        <Button variant="outline" onClick={() => add.mutate()} disabled={add.isPending}>
          {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          パスキーを追加
        </Button>
      </CardContent>
    </Card>
  );
}

function DeleteAccountCard() {
  const id = useId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const remove = useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: "/login", replace: true });
      toast.success("退会しました");
    },
  });
  const canSubmit = confirmation.trim() === "退会" && !remove.isPending;

  function handleOpenChange(nextOpen: boolean) {
    if (remove.isPending) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setConfirmation("");
      remove.reset();
    }
  }

  return (
    <Card className="bg-card/80">
      <CardHeader>
        <CardTitle>退会</CardTitle>
        <CardDescription>アカウントと自分の投稿を削除します。</CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog open={open} onOpenChange={handleOpenChange}>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">退会する</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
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
                if (canSubmit) remove.mutate();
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
      </CardContent>
    </Card>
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
    <li className="flex items-center gap-3 p-3">
      <Icon className="text-muted-foreground size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{passkey.name}</p>
        <p className="text-muted-foreground text-xs">
          {formatDate(passkey.createdAt)} に登録
          {passkey.lastUsedAt && `・最終使用 ${formatRelative(passkey.lastUsedAt)}`}
          {passkey.backedUp && "・同期済み"}
        </p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label={`${passkey.name} の名前を変更`} onClick={() => setRenameOpen(true)}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${passkey.name} を削除`}
        disabled={!canDelete}
        title={canDelete ? undefined : "最後のパスキーは削除できません"}
        onClick={() => setDeleteOpen(true)}
      >
        <Trash2 />
      </Button>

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
              このパスキーではログインできなくなります。端末側に残ったパスキーは、端末の設定から削除してください。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-white" onClick={() => remove.mutate()}>
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
