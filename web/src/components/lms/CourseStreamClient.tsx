"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  Pin,
  Radio,
  RefreshCw,
  Send,
  Trash2,
  Video,
} from "lucide-react";
import { generateRoomSecret, meetingLink, rememberMeetingSecrets } from "@/crypto/keys";

export type StreamPostItem = {
  id: string;
  kind: string;
  title: string | null;
  bodyMd: string;
  pinned: boolean;
  allowComments: boolean;
  publishedAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  comments: Array<{
    id: string;
    bodyMd: string;
    createdAt: string;
    authorId: string;
    authorName: string;
    authorRole: string;
  }>;
};

type UpcomingAssignment = {
  id: string;
  title: string;
  dueAt: string | null;
  maxPoints: number;
};

type LiveSessionItem = {
  id: string;
  roomCode: string;
  title: string;
  status: string;
  createdAt: string;
};

export function CourseStreamClient({
  courseId,
  courseCode,
  joinCode,
  canManage,
  currentUserId,
  initialPosts,
  upcomingAssignments,
  activeLiveSession,
}: {
  courseId: string;
  courseCode: string;
  joinCode: string | null;
  canManage: boolean;
  currentUserId: string;
  initialPosts: StreamPostItem[];
  upcomingAssignments: UpcomingAssignment[];
  activeLiveSession: LiveSessionItem | null;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState<StreamPostItem[]>(initialPosts);
  const [code, setCode] = useState(joinCode);
  const [copied, setCopied] = useState<string | null>(null);

  // Composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<"announcement" | "discussion">(
    canManage ? "announcement" : "discussion",
  );
  const [title, setTitle] = useState("");
  const [bodyMd, setBodyMd] = useState("");
  const [pinned, setPinned] = useState(false);
  const [posting, setPosting] = useState(false);

  // Comments
  const [commentText, setCommentText] = useState<Record<string, string>>({});
  const [sendingComment, setSendingComment] = useState<string | null>(null);

  // Live class
  const [liveSession, setLiveSession] = useState<LiveSessionItem | null>(activeLiveSession);
  const [liveBusy, setLiveBusy] = useState(false);
  const [startedUrls, setStartedUrls] = useState<{
    hostUrl: string;
    studentUrl: string;
  } | null>(null);

  async function refreshPosts() {
    const res = await fetch(`/api/courses/${courseId}/stream`);
    const data = await res.json();
    if (res.ok && data.posts) setPosts(data.posts);
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!bodyMd.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: canManage ? kind : "discussion",
          title: title.trim() || null,
          bodyMd,
          pinned: canManage ? pinned : false,
        }),
      });
      if (res.ok) {
        setTitle("");
        setBodyMd("");
        setPinned(false);
        setComposerOpen(false);
        await refreshPosts();
      }
    } finally {
      setPosting(false);
    }
  }

  async function handleTogglePin(post: StreamPostItem) {
    await fetch(`/api/courses/${courseId}/stream`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId: post.id, pinned: !post.pinned }),
    });
    await refreshPosts();
  }

  async function handleDeletePost(postId: string) {
    await fetch(`/api/courses/${courseId}/stream?postId=${encodeURIComponent(postId)}`, {
      method: "DELETE",
    });
    await refreshPosts();
  }

  async function handleAddComment(e: React.FormEvent, postId: string) {
    e.preventDefault();
    const text = (commentText[postId] ?? "").trim();
    if (!text) return;
    setSendingComment(postId);
    try {
      const res = await fetch(`/api/courses/${courseId}/stream/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bodyMd: text }),
      });
      if (res.ok) {
        setCommentText((prev) => ({ ...prev, [postId]: "" }));
        await refreshPosts();
      }
    } finally {
      setSendingComment(null);
    }
  }

  async function handleRegenerateCode() {
    const res = await fetch(`/api/courses/${courseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateJoinCode: true }),
    });
    const data = await res.json();
    if (res.ok && data.course?.joinCode) {
      setCode(data.course.joinCode);
      router.refresh();
    }
  }

  async function handleStartLive() {
    setLiveBusy(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/live`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ waitingRoom: true }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        const secret = generateRoomSecret();
        rememberMeetingSecrets(data.room, { secret, hostKey: data.hostKey });
        const studentUrl = meetingLink(data.room, secret);
        const hostUrl = meetingLink(data.room, secret, data.hostKey);
        setLiveSession(data.liveSession);
        setStartedUrls({ hostUrl, studentUrl });
        router.refresh();
      }
    } finally {
      setLiveBusy(false);
    }
  }

  async function handlePostLiveLinkToStream() {
    if (!startedUrls) return;
    await fetch(`/api/courses/${courseId}/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "announcement",
        title: `${courseCode} Live E2EE Class Started`,
        bodyMd: `Join our live encrypted lecture here:\n${startedUrls.studentUrl}`,
        pinned: true,
      }),
    });
    await refreshPosts();
  }

  async function handleEndLive() {
    if (!liveSession) return;
    setLiveBusy(true);
    try {
      await fetch(`/api/courses/${courseId}/live`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: liveSession.id }),
      });
      setLiveSession(null);
      setStartedUrls(null);
      router.refresh();
    } finally {
      setLiveBusy(false);
    }
  }

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      {/* Left Sidebar (Google Classroom style) */}
      <aside className="space-y-4 lg:col-span-1">
        {canManage && code && (
          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Class Code
              </span>
              <button
                type="button"
                onClick={handleRegenerateCode}
                title="Reset class code"
                className="rounded p-1 text-muted hover:bg-tile hover:text-ink"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <code className="font-mono text-2xl font-bold tracking-wider text-brand">
                {code}
              </code>
              <button
                type="button"
                onClick={() => copy(code, "code")}
                className="rounded-lg border border-line px-2 py-1 text-xs text-muted hover:text-ink"
              >
                {copied === "code" ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* Live E2EE Class Box */}
        <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Video className="h-3.5 w-3.5 text-brand" />
              Live E2EE Class
            </span>
            {liveSession && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600/15 px-2 py-0.5 text-[10px] font-bold text-red-500">
                <Radio className="h-2.5 w-2.5 animate-pulse" />
                LIVE
              </span>
            )}
          </div>

          {canManage ? (
            liveSession ? (
              <div className="space-y-2">
                <div className="text-xs text-muted">
                  Room <code className="font-mono font-semibold text-ink">{liveSession.roomCode}</code> is active.
                </div>
                {startedUrls ? (
                  <>
                    <a
                      href={startedUrls.hostUrl}
                      className="block w-full rounded-xl bg-brand px-3 py-2 text-center text-xs font-semibold text-on-brand hover:opacity-90"
                    >
                      Enter Live Class (Host)
                    </a>
                    <button
                      type="button"
                      onClick={() => copy(startedUrls.studentUrl, "invite")}
                      className="w-full rounded-xl border border-line px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                    >
                      {copied === "invite" ? "Copied Invite Link!" : "Copy Student E2EE Link"}
                    </button>
                    <button
                      type="button"
                      onClick={handlePostLiveLinkToStream}
                      className="w-full rounded-xl border border-brand/40 bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink hover:opacity-90"
                    >
                      Post Join Link to Stream
                    </button>
                  </>
                ) : (
                  <Link
                    href={`/m/${liveSession.roomCode}`}
                    className="block w-full rounded-xl bg-brand px-3 py-2 text-center text-xs font-semibold text-on-brand hover:opacity-90"
                  >
                    Open Room
                  </Link>
                )}
                <button
                  type="button"
                  disabled={liveBusy}
                  onClick={handleEndLive}
                  className="w-full rounded-xl border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10"
                >
                  End Live Class
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={liveBusy}
                onClick={handleStartLive}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2.5 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
              >
                {liveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                <span>Start Live E2EE Class</span>
              </button>
            )
          ) : liveSession ? (
            <div className="space-y-2">
              <p className="text-xs text-muted">
                Your professor started a live class ({liveSession.roomCode}). Use the join link posted in the stream or enter the room code.
              </p>
              <Link
                href={`/m/${liveSession.roomCode}`}
                className="block w-full rounded-xl bg-brand px-3 py-2 text-center text-xs font-semibold text-on-brand hover:opacity-90"
              >
                Join Room {liveSession.roomCode}
              </Link>
            </div>
          ) : (
            <p className="text-xs text-muted">No live class in session right now.</p>
          )}
        </div>

        {/* Upcoming Deadlines */}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
            <CalendarClock className="h-3.5 w-3.5 text-brand" />
            <span>Upcoming</span>
          </h3>
          {upcomingAssignments.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Woohoo, no work due soon!</p>
          ) : (
            <div className="mt-3 space-y-2">
              {upcomingAssignments.map((a) => (
                <Link
                  key={a.id}
                  href={`/courses/${courseId}/classwork`}
                  className="block rounded-lg bg-tile/70 px-3 py-2 text-xs hover:bg-tile"
                >
                  <div className="font-medium text-ink">{a.title}</div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {a.dueAt ? `Due ${new Date(a.dueAt).toLocaleDateString()}` : `${a.maxPoints} pts`}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Main Stream Feed */}
      <div className="space-y-4 lg:col-span-3">
        {/* Composer */}
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
          {!composerOpen ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex w-full items-center gap-3 rounded-xl bg-tile/70 px-4 py-3 text-left text-sm text-muted transition-colors hover:bg-tile hover:text-ink"
            >
              <MessageSquare className="h-4 w-4 text-brand" />
              <span>
                {canManage
                  ? "Announce something to your class..."
                  : "Share a question or discussion with your class..."}
              </span>
            </button>
          ) : (
            <form onSubmit={handleCreatePost} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {canManage ? (
                  <div className="flex items-center gap-2">
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value as "announcement" | "discussion")}
                      className="rounded-lg border border-line bg-tile px-2.5 py-1 text-xs font-medium text-ink"
                    >
                      <option value="announcement">Announcement</option>
                      <option value="discussion">Discussion</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={pinned}
                        onChange={(e) => setPinned(e.target.checked)}
                      />
                      Pin to top
                    </label>
                  </div>
                ) : (
                  <span className="text-xs font-semibold text-muted">Class Discussion</span>
                )}
              </div>

              <input
                type="text"
                placeholder="Title (optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
              <textarea
                required
                rows={3}
                placeholder="Write your message..."
                value={bodyMd}
                onChange={(e) => setBodyMd(e.target.value)}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-tile"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={posting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                >
                  {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Post</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Posts */}
        {posts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
            No announcements or discussions in this course stream yet.
          </div>
        ) : (
          posts.map((p) => (
            <article
              key={p.id}
              className={`rounded-2xl border bg-surface p-5 ${
                p.pinned ? "border-brand/50" : "border-line"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                    {p.authorName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{p.authorName}</span>
                      <span className="rounded bg-tile px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted">
                        {p.kind}
                      </span>
                      {p.pinned && (
                        <span className="inline-flex items-center gap-1 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-ink">
                          <Pin className="h-2.5 w-2.5" /> Pinned
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted">
                      {new Date(p.publishedAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                {(canManage || p.authorId === currentUserId) && (
                  <div className="flex items-center gap-1">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleTogglePin(p)}
                        title={p.pinned ? "Unpin" : "Pin"}
                        className={`rounded p-1.5 text-muted hover:bg-tile ${
                          p.pinned ? "text-brand" : ""
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeletePost(p.id)}
                      title="Delete post"
                      className="rounded p-1.5 text-muted hover:bg-tile hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {p.title && <h3 className="mt-3 text-base font-semibold text-ink">{p.title}</h3>}
              <div className="mt-2 whitespace-pre-wrap break-words text-sm text-ink/90">
                {p.bodyMd.split(/(https?:\/\/[^\s]+)/g).map((part, idx) =>
                  /^https?:\/\//.test(part) ? (
                    <a
                      key={idx}
                      href={part}
                      className="font-medium text-brand underline"
                    >
                      {part}
                    </a>
                  ) : (
                    part
                  ),
                )}
              </div>

              {/* Comments */}
              <div className="mt-4 border-t border-line pt-3 space-y-2.5">
                {p.comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2 text-xs">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tile text-[10px] font-bold text-ink">
                      {c.authorName.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 rounded-xl bg-tile/70 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{c.authorName}</span>
                        <span className="text-[10px] text-muted">
                          {new Date(c.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap text-ink/90">{c.bodyMd}</p>
                    </div>
                  </div>
                ))}

                {p.allowComments && (
                  <form
                    onSubmit={(e) => handleAddComment(e, p.id)}
                    className="flex items-center gap-2 pt-1"
                  >
                    <input
                      type="text"
                      value={commentText[p.id] ?? ""}
                      onChange={(e) =>
                        setCommentText((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      placeholder="Add class comment..."
                      className="flex-1 rounded-full border border-line bg-tile px-3.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sendingComment === p.id}
                      className="rounded-full bg-brand p-1.5 text-on-brand hover:opacity-90 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
