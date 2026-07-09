import {
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import { CalendarPlus, Clapperboard, LogIn, MessageCircle, RefreshCw, Send, Settings, SmilePlus, Star } from "lucide-react";
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  addReaction,
  createCheckin,
  getCheckins,
  getComments,
  getGroups,
  getMe,
  postComment,
  previewMovie,
  removeReaction,
  syncGroups,
  updateGroup,
  type Checkin,
  type Group
} from "./api";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false
    }
  }
});

const PRESET_EMOJIS = ["👍", "❤️", "🎬", "😂", "😭", "🔥"];

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Shell />
    </QueryClientProvider>
  );
}

function Shell() {
  const me = useQuery({ queryKey: ["me"], queryFn: getMe, retry: false });
  const groups = useQuery({ queryKey: ["groups"], queryFn: getGroups, enabled: Boolean(me.data?.user) });
  const [groupId, setGroupId] = useState<string>("");
  const selectedGroup = useMemo(() => groups.data?.groups.find((group) => group.id === groupId) ?? groups.data?.groups[0], [groups.data, groupId]);

  if (me.isLoading) return <div className="screen center">Loading</div>;
  if (!me.data?.user) return <Login />;

  return (
    <main className="screen">
      <header className="topbar">
        <div className="brand">
          <Clapperboard size={22} />
          <span>Cinemalog</span>
        </div>
        <img className="avatar" src={me.data.user.image ?? "/icon.svg"} alt="" />
      </header>

      <section className="layout">
        <aside className="sidebar">
          <GroupPicker groups={groups.data?.groups ?? []} selectedId={selectedGroup?.id ?? ""} onSelect={setGroupId} />
        </aside>
        <div className="content">
          {selectedGroup ? (
            <>
              {selectedGroup.canManage && <GroupSettings group={selectedGroup} />}
              {selectedGroup.isActive ? (
                <>
                  <Composer group={selectedGroup} />
                  <Timeline group={selectedGroup} />
                </>
              ) : (
                <div className="panel empty">
                  {selectedGroup.canManage
                    ? "上の設定から Discord Webhook と通知チャンネルを登録すると利用を開始できます。"
                    : "グループ管理者が Webhook と通知チャンネルを設定すると利用できます。"}
                </div>
              )}
            </>
          ) : (
            <EmptyGroups />
          )}
        </div>
      </section>
    </main>
  );
}

function Login() {
  return (
    <main className="login">
      <div className="loginBackdrop" />
      <section className="loginPanel">
        <div className="brand large">
          <Clapperboard size={28} />
          <span>Cinemalog</span>
        </div>
        <h1>映画館チェックインを、Discord の仲間と共有する。</h1>
        <p>映画.com の作品 URL を貼って、映画館・感想・評価をグループのタイムラインへ投稿できます。</p>
        <a className="primaryButton" href="/api/auth/sign-in/discord">
          <LogIn size={18} />
          Discordでログイン
        </a>
      </section>
    </main>
  );
}

function GroupPicker({ groups, selectedId, onSelect }: { groups: Group[]; selectedId: string; onSelect: (id: string) => void }) {
  const queryClient = useQueryClient();
  const sync = useMutation({
    mutationFn: syncGroups,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["groups"] })
  });

  return (
    <div className="panel">
      <div className="panelHeader">
        <span>Groups</span>
        <button className="iconButton" onClick={() => sync.mutate()} title="Discordギルドを再同期">
          <RefreshCw size={16} className={sync.isPending ? "spin" : ""} />
        </button>
      </div>
      <div className="groupList">
        {groups.map((group) => (
          <button key={group.id} className={`groupButton ${group.id === selectedId ? "active" : ""}`} onClick={() => onSelect(group.id)}>
            {group.iconUrl ? <img src={group.iconUrl} alt="" /> : <span className="groupIcon">{group.name[0]}</span>}
            <span>{group.name}</span>
            {!group.isActive && <small>inactive</small>}
          </button>
        ))}
      </div>
      {sync.error && <p className="error padded">{sync.error.message}</p>}
    </div>
  );
}

function EmptyGroups() {
  return (
    <div className="panel empty">
      <RefreshCw size={22} />
      <p>Discordギルドを同期してください。</p>
    </div>
  );
}

function GroupSettings({ group }: { group: Group }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(!group.isActive);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [notifyChannelId, setNotifyChannelId] = useState(group.notifyChannelId ?? "");
  const save = useMutation({
    mutationFn: () =>
      updateGroup(group.id, {
        webhookUrl: webhookUrl.trim() || null,
        notifyChannelId: notifyChannelId.trim() || null
      }),
    onSuccess: () => {
      setWebhookUrl("");
      queryClient.invalidateQueries({ queryKey: ["groups"] });
    }
  });

  return (
    <section className="panel settings">
      <div className="panelHeader">
        <span className="sectionTitle">
          <Settings size={16} />
          グループ設定
        </span>
        <button className="iconButton" onClick={() => setOpen((value) => !value)}>
          {open ? "閉じる" : "開く"}
        </button>
      </div>
      {open && (
        <div className="settingsBody">
          <label>
            Discord Webhook URL {group.hasWebhook && <small className="ok">設定済み</small>}
            <input
              value={webhookUrl}
              onChange={(event) => setWebhookUrl(event.target.value)}
              placeholder={group.hasWebhook ? "（変更する場合のみ入力）" : "https://discord.com/api/webhooks/..."}
              autoComplete="off"
            />
          </label>
          <label>
            通知チャンネルID
            <input value={notifyChannelId} onChange={(event) => setNotifyChannelId(event.target.value)} placeholder="123456789012345678" />
          </label>
          <div className="settingsFooter">
            <button
              className="primaryButton compact"
              disabled={save.isPending || (!webhookUrl.trim() && !group.hasWebhook) || !notifyChannelId.trim()}
              onClick={() => save.mutate()}
            >
              保存
            </button>
          </div>
          {save.error && <p className="error">{save.error.message}</p>}
        </div>
      )}
    </section>
  );
}

function Composer({ group }: { group: Group }) {
  const queryClient = useQueryClient();
  const [movieUrl, setMovieUrl] = useState("");
  const [theaterName, setTheaterName] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [watchedOn, setWatchedOn] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const movie = useMutation({ mutationFn: previewMovie });
  const submit = useMutation({
    mutationFn: createCheckin,
    onSuccess: () => {
      setMovieUrl("");
      setTheaterName("");
      setReviewText("");
      setWatchedOn("");
      setRating(null);
      movie.reset();
      queryClient.invalidateQueries({ queryKey: ["checkins", group.id] });
    }
  });

  return (
    <section className="composer">
      <div className="sectionTitle">
        <CalendarPlus size={18} />
        <span>Check in</span>
      </div>
      <div className="formGrid">
        <input value={movieUrl} onChange={(event) => setMovieUrl(event.target.value)} onBlur={() => movieUrl && movie.mutate(movieUrl)} placeholder="https://eiga.com/movie/..." />
        <input value={theaterName} onChange={(event) => setTheaterName(event.target.value)} placeholder="映画館名" />
      </div>
      {movie.data?.movie && (
        <div className="moviePreview">
          {movie.data.movie.imageUrl && <img src={movie.data.movie.imageUrl} alt="" />}
          <div>
            <strong>{movie.data.movie.title}</strong>
            <p>{movie.data.movie.description}</p>
          </div>
        </div>
      )}
      <textarea value={reviewText} onChange={(event) => setReviewText(event.target.value)} placeholder="感想を書く" />
      <div className="composerFooter">
        <div className="stars">
          {[1, 2, 3, 4, 5].map((value) => (
            <button key={value} className={rating && value <= rating ? "selected" : ""} onClick={() => setRating(value === rating ? null : value)} title={`${value} stars`}>
              <Star size={18} fill="currentColor" />
            </button>
          ))}
        </div>
        <input className="dateInput" type="date" value={watchedOn} onChange={(event) => setWatchedOn(event.target.value)} title="鑑賞日" />
        <button
          className="primaryButton compact"
          disabled={submit.isPending || !movieUrl.trim() || !theaterName.trim()}
          onClick={() =>
            submit.mutate({
              groupId: group.id,
              movieUrl,
              theaterName,
              reviewText,
              rating,
              watchedAt: watchedOn ? new Date(`${watchedOn}T00:00:00`).toISOString() : null
            })
          }
        >
          <Send size={16} />
          投稿
        </button>
      </div>
      {(movie.error || submit.error) && <p className="error">{(movie.error ?? submit.error)?.message}</p>}
    </section>
  );
}

function Timeline({ group }: { group: Group }) {
  const checkins = useInfiniteQuery({
    queryKey: ["checkins", group.id],
    queryFn: ({ pageParam }) => getCheckins(group.id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor
  });

  if (checkins.isLoading) return <div className="panel empty">Loading</div>;
  if (checkins.error) return <div className="panel empty">{checkins.error.message}</div>;

  const items = checkins.data?.pages.flatMap((page) => page.items) ?? [];
  if (items.length === 0) return <div className="panel empty">まだチェックインがありません。最初の1本を投稿しましょう。</div>;

  return (
    <section className="timeline">
      {items.map((item) => (
        <CheckinCard key={item.id} item={item} groupId={group.id} />
      ))}
      {checkins.hasNextPage && (
        <button className="loadMore" disabled={checkins.isFetchingNextPage} onClick={() => checkins.fetchNextPage()}>
          {checkins.isFetchingNextPage ? "読み込み中..." : "もっと見る"}
        </button>
      )}
    </section>
  );
}

function CheckinCard({ item, groupId }: { item: Checkin; groupId: string }) {
  const queryClient = useQueryClient();
  const [showComments, setShowComments] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const toggleReaction = useMutation({
    mutationFn: ({ emoji, mine }: { emoji: string; mine: boolean }) =>
      mine ? removeReaction(item.id, emoji) : addReaction(item.id, emoji),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["checkins", groupId] })
  });

  const pickerEmojis = PRESET_EMOJIS.filter((emoji) => !item.reactions.some((reaction) => reaction.emoji === emoji));

  return (
    <article className="checkin">
      {item.movie.imageUrl && <img className="poster" src={item.movie.imageUrl} alt="" />}
      <div className="checkinBody">
        <div className="meta">
          {item.userImage && <img className="miniAvatar" src={item.userImage} alt="" />}
          <span>{item.userName}</span>
          <span>{new Date(item.createdAt).toLocaleString("ja-JP")}</span>
          {item.watchedAt && <span>鑑賞日 {new Date(item.watchedAt).toLocaleDateString("ja-JP")}</span>}
        </div>
        <h2>{item.movie.title}</h2>
        <p className="theater">{item.theaterName}</p>
        <p>{item.reviewText}</p>
        <div className="stats">
          <span>{item.rating ? "★".repeat(item.rating) : "未評価"}</span>
        </div>
        <div className="reactionBar">
          {item.reactions.map((reaction) => (
            <button
              key={reaction.emoji}
              className={`reactionChip ${reaction.mine ? "mine" : ""}`}
              disabled={toggleReaction.isPending}
              onClick={() => toggleReaction.mutate({ emoji: reaction.emoji, mine: reaction.mine })}
            >
              {reaction.emoji} {reaction.count}
            </button>
          ))}
          <button className="reactionChip" onClick={() => setShowPicker((value) => !value)} title="リアクションを追加">
            <SmilePlus size={15} />
          </button>
          <button className="reactionChip" onClick={() => setShowComments((value) => !value)}>
            <MessageCircle size={15} /> {item.commentCount}
          </button>
        </div>
        {showPicker && (
          <div className="emojiPicker">
            {pickerEmojis.map((emoji) => (
              <button
                key={emoji}
                disabled={toggleReaction.isPending}
                onClick={() => {
                  toggleReaction.mutate({ emoji, mine: false });
                  setShowPicker(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
        {showComments && <Comments checkinId={item.id} groupId={groupId} />}
      </div>
    </article>
  );
}

function Comments({ checkinId, groupId }: { checkinId: string; groupId: string }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const comments = useQuery({ queryKey: ["comments", checkinId], queryFn: () => getComments(checkinId) });
  const submit = useMutation({
    mutationFn: () => postComment(checkinId, body),
    onSuccess: () => {
      setBody("");
      queryClient.invalidateQueries({ queryKey: ["comments", checkinId] });
      queryClient.invalidateQueries({ queryKey: ["checkins", groupId] });
    }
  });

  return (
    <div className="comments">
      {comments.isLoading && <p className="commentMeta">Loading</p>}
      {comments.data?.comments.map((comment) => (
        <div className="comment" key={comment.id}>
          {comment.userImage && <img className="miniAvatar" src={comment.userImage} alt="" />}
          <div>
            <span className="commentMeta">
              {comment.userName} ・ {new Date(comment.createdAt).toLocaleString("ja-JP")}
            </span>
            <p>{comment.body}</p>
          </div>
        </div>
      ))}
      <div className="commentForm">
        <input value={body} onChange={(event) => setBody(event.target.value)} placeholder="コメントを書く" maxLength={1000} />
        <button className="primaryButton compact" disabled={!body.trim() || submit.isPending} onClick={() => submit.mutate()}>
          <Send size={14} />
        </button>
      </div>
      {submit.error && <p className="error">{submit.error.message}</p>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
