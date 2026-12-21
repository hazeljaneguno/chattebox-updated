import { useEffect, useId, useRef, useState } from "react";
import {
  MessageCircle,
  Send,
  Smile,
  ThumbsUp,
  Share2,
  Copy,
  Users,
  X
} from "lucide-react";
import { API_URL, api } from "../api.js";
import { formatChatDate } from "../utils/chatHelpers.js";
import Avatar from "./Avatar.jsx";
import "./SocialPostCard.css";

const commentEmojis = ["👍", "❤️", "😂", "😊", "😮", "😢", "😡"];

export default function SocialPostCard({
  post,
  counts,
  onChanged,
  onLikeSaved,
  onShareSaved,
  onShareToMessenger,
}) {
  const commentsId = useId();
  const [viewer, setViewer] = useState(null);
  const dialog = useRef(null);
  const touch = useRef(null);
  const media = (Array.isArray(post.mediaItems) && post.mediaItems.length ? post.mediaItems : post.media ? [post.media] : []).filter(item => item?.url);
  const move = delta => setViewer(i => i === null ? null : Math.max(0, Math.min(media.length - 1, i + delta)));
  useEffect(() => {
    if (viewer === null) return;
    const el = dialog.current;
    if (!el.open) el.showModal();
    const fit = () => el.style.setProperty('--viewer-height', `${window.visualViewport?.height ?? window.innerHeight}px`);
    fit(); window.visualViewport?.addEventListener('resize', fit);
    return () => window.visualViewport?.removeEventListener('resize', fit);
  }, [viewer]);
  function openViewer(index) {
    setViewer(index);
    if (!thread) void run(() => loadComments());
  }

  const [thread, setThread] = useState(null);
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const composer = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `posts/${encodeURIComponent(post.id)}`;
  const isLiked = counts?.liked ?? false;
  const mediaUrl = post.media?.url && new URL(post.media.url, API_URL).href;
const [shareOpen, setShareOpen] = useState(false);
const [shareCaption, setShareCaption] = useState("");
const messengerShareRef = useRef(null);
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(error.message || "Could not update this post.");
    } finally {
      setBusy(false);
    }
  }

  async function loadComments(before) {
    const query = before ? `?before=${encodeURIComponent(before)}` : "";
    const data = await api.updateSocialDiscovery(`${path}/comments${query}`, "GET");
    setThread((previous) => ({
      next: data.next,
      comments: before ? [...previous.comments, ...data.comments] : data.comments,
    }));
  }

  function insertEmoji(emoji) {
    const field = composer.current;
    const start = field?.selectionStart ?? draft.length;
    const end = field?.selectionEnd ?? start;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    if (next.length > 500) return;
    setDraft(next);
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }
  function getPostLink() {
  return `${window.location.origin}/discover?post=${encodeURIComponent(post.id)}`;
}


async function copyPostLink() {
  const data = await api.updateSocialDiscovery(
    `${path}/share-url`,
    "GET"
  );

  if (!data.url) {
    throw new Error("Could not generate the post link.");
  }

  await navigator.clipboard.writeText(data.url);
  setShareOpen(false);
}

async function shareToMessenger() {
  if (typeof onShareToMessenger !== "function") {
    throw new Error("Messenger sharing is not connected yet.");
  }

  let pending = messengerShareRef.current;

  if (!pending || String(pending.postId) !== String(post.id)) {
    const data = await api.updateSocialDiscovery(
      `${path}/share-url`,
      "GET"
    );

    if (!data.url) {
      throw new Error("Could not generate the post link.");
    }

    pending = {
      postId: post.id,
      url: data.url,
      caption: shareCaption.trim(),
      eventId: crypto.randomUUID(),
      clientMessageId: crypto.randomUUID(),
      messageSent: false,
    };

    messengerShareRef.current = pending;
  }

  // Send the Messenger message only once after acknowledgement.
  if (!pending.messageSent) {
    pending.caption = shareCaption.trim();

await onShareToMessenger({
  postId: post.id,
  url: pending.url,
  caption: pending.caption,
  clientMessageId: pending.clientMessageId,
});

    pending.messageSent = true;
  }

  // Reuse the same event ID if the share-count request needs retrying.
  const saved = await api.updateSocialDiscovery(
    `${path}/share`,
    "POST",
    { eventId: pending.eventId }
  );

  const summary = saved.summary ?? saved;

  if (typeof summary.shares !== "number") {
    throw new Error("The message was sent, but the share count could not be updated.");
  }

  onShareSaved?.(summary);

  messengerShareRef.current = null;
  setShareCaption("");
  setShareOpen(false);
}

async function shareInternally() {
  const result = await api.sharePostInternally(
    post.id,
    shareCaption.trim()
  );

  if (result.engagement) {
    onShareSaved?.(result.engagement);
  }

  setShareCaption("");
  setShareOpen(false);

  await onChanged?.();
}

async function shareFacebook() {
  const data = await api.updateSocialDiscovery(
    `${path}/share-url`,
    "GET"
  );

  if (!data.facebookShareUrl) {
    throw new Error("Could not generate the Facebook sharing link.");
  }

  window.open(
    data.facebookShareUrl,
    "_blank",
    "noopener,noreferrer,width=600,height=500"
  );

  await saveShare();

  setShareOpen(false);
}
async function saveShare() {
  const eventId = crypto.randomUUID();

  const saved = await api.updateSocialDiscovery(
    `${path}/share`,
    "POST",
    { eventId }
  );

  if (typeof saved.shares !== "number") {
    throw new Error("Could not update the share count.");
  }

  onShareSaved(saved);
}
  const commentPanel = thread && (
        <section id={commentsId} className="discover-comment-thread" aria-label="Comments">
          <div className="cb-comment-scroll">
          {!thread.comments.length && <p className="discover-comment-empty">No comments yet.</p>}
          <ul className="discover-comments">
            {thread.comments.map((comment) => (
              <li className="discover-comment" key={comment.id}>
                <Avatar name={comment.author.username} photo={comment.author.profilePicture} />
                <div className="discover-comment-content">
                  <div className="discover-comment-bubble">
                    <strong>{comment.author.username}</strong>
                    {comment.replyTo && (
                      <blockquote className="discover-comment-quote">
                        <strong>{comment.replyTo.name ? `Reply to ${comment.replyTo.name}` : "Original comment unavailable"}</strong>
                        {comment.replyTo.text && <p>{comment.replyTo.text}</p>}
                      </blockquote>
                    )}
                    <p>{comment.text}</p>
                  </div>
                  <div className="discover-comment-meta">
                    <time dateTime={comment.date}>{formatChatDate(comment.date)}</time>
                    <button type="button" disabled={busy} onClick={() => {
                      setReplyTarget(comment);
                      composer.current?.focus();
                    }}>Reply</button>
                    {comment.mine && <button type="button" disabled={busy} onClick={() => run(async () => {
                      await api.updateSocialDiscovery(`${path}/comments/${encodeURIComponent(comment.id)}`, "DELETE");
                      await Promise.all([loadComments(), onChanged()]);
                    })}>Delete</button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {thread.next && <button type="button" disabled={busy}
            onClick={() => run(() => loadComments(thread.next))}>Load older comments</button>}
          </div>
          {replyTarget && (
            <div className="discover-reply-target">
              <span>Replying to <strong>{replyTarget.author.username}</strong></span>
              <button type="button" disabled={busy} onClick={() => setReplyTarget(null)}>Cancel reply</button>
            </div>
          )}
          {emojiOpen && (
            <div className="discover-comment-emojis" role="group" aria-label="Choose an emoji">
              {commentEmojis.map((emoji) => (
                <button key={emoji} type="button" disabled={busy} onClick={() => insertEmoji(emoji)}>{emoji}</button>
              ))}
            </div>
          )}
          <form className="discover-comment-composer discover-comment-composer-with-emoji" onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            void run(async () => {
              const endpoint = replyTarget
                ? `${path}/comments/${encodeURIComponent(replyTarget.id)}/replies`
                : `${path}/comments`;
              await api.updateSocialDiscovery(endpoint, "POST", { text: draft.trim() });
              setDraft("");
              setReplyTarget(null);
              setEmojiOpen(false);
              await Promise.all([loadComments(), onChanged()]);
            });
          }}>
            <button type="button" aria-label="Choose an emoji" aria-expanded={emojiOpen}
              disabled={busy} onClick={() => setEmojiOpen(!emojiOpen)}>
              <Smile size={17} aria-hidden="true" />
            </button>
            <textarea ref={composer} aria-label={replyTarget ? "Write a reply" : "Write a comment"}
              placeholder={replyTarget ? "Write a reply…" : "Write a comment…"} maxLength={500} rows={2}
              value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy} />
            <button type="submit" aria-label={replyTarget ? "Send reply" : "Send comment"} disabled={busy || !draft.trim()}>
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </section>
      );
  return (
    <article className="discover-post">
<div className="discover-account">
  <Avatar
    name={post.isShared ? post.sharedBy?.username : post.author.username}
    photo={post.isShared ? post.sharedBy?.profilePicture : post.author.profilePicture}
  />

  <span>
    {post.isShared ? (
      <>
        <strong>{post.sharedBy?.username} shared a post</strong>
        <small>{formatChatDate(post.date)}</small>
        {post.shareCaption && <p>{post.shareCaption}</p>}
        <small>
          Originally posted by {post.author.username}
        </small>
      </>
    ) : (
      <>
        <strong>{post.author.username}</strong>
        <small>{formatChatDate(post.date)}</small>
      </>
    )}
  </span>
</div>
      {post.page?.name && <small>{post.page.name}</small>}
      {post.text && <p>{post.text}</p>}
      {media.length > 0 && <div className="cb-photo-grid" data-count={Math.min(media.length, 4)}>
        {media.slice(0, 4).map((item, i) => <button type="button" key={i} onClick={() => openViewer(i)} aria-label={`Open media ${i + 1}`}>
          {item.kind === 'video' ? <video src={new URL(item.url, API_URL).href} preload="metadata" muted /> : <img src={new URL(item.url, API_URL).href} alt={`Photo ${i + 1}`} loading="lazy" />}
          {i === 3 && media.length > 4 && <span>+{media.length - 4}</span>}
        </button>)}
      </div>}
      <div className="discover-post-actions">
        <button type="button" aria-pressed={isLiked} disabled={busy || !counts}
          onClick={() => run(async () => {
            const saved = await api.updateSocialDiscovery(`${path}/like`, "PUT", { liked: !isLiked });
            if (typeof saved.liked !== "boolean") {
              throw new Error("The server needs the latest Social update.");
            }
            onLikeSaved(saved);
          })}>
          <ThumbsUp size={16} aria-hidden="true" />
          {isLiked ? "Liked" : "Like"}
          {counts && <span className="discover-action-count">{counts.likes}</span>}
        </button>
        <button type="button" aria-expanded={Boolean(thread)} aria-controls={commentsId} disabled={busy}
          onClick={() => {
            if (thread) {
              setThread(null);
              setEmojiOpen(false);
            } else {
              void run(() => loadComments());
            }
          }}>
          <MessageCircle size={16} aria-hidden="true" />
          Comments
          {counts && <span className="discover-action-count">{counts.comments}</span>}
        </button>
<button
  type="button"
  aria-expanded={shareOpen}
  onClick={() => setShareOpen(previous => !previous)}
>
  <Share2 size={16} aria-hidden="true" />
  Share
  {counts && (
    <span className="discover-action-count">
      {counts.shares}
    </span>
  )}
</button>
      </div>

{shareOpen && (
  <div className="discover-share-menu">
    <div className="discover-share-header">
      <strong>Share to Chatterbox</strong>

      <button
        type="button"
        aria-label="Close sharing"
        onClick={() => setShareOpen(false)}
      >
        <X size={18} />
      </button>
    </div>

    <textarea
      value={shareCaption}
      onChange={(event) => setShareCaption(event.target.value)}
      placeholder="Say something about this post..."
      maxLength={500}
      rows={3}
    />

    <button
      type="button"
      disabled={busy || !onShareToMessenger}
      onClick={() => void run(shareToMessenger)}
    >
      <Send size={18} />
      Send in Messenger
    </button>

    <button
      type="button"
      disabled={busy}
      onClick={() => void run(shareInternally)}
    >
      <Users size={18} />
      Share to friends
    </button>

    <button
      type="button"
      disabled={busy}
      onClick={() => void run(copyPostLink)}
    >
      <Copy size={18} />
      Copy post link
    </button>
  </div>
)}

      {error && <p role="alert">{error}</p>}
      {viewer === null && commentPanel}
      {viewer !== null && <dialog ref={dialog} className="cb-post-viewer" onCancel={e => { e.preventDefault(); setViewer(null); }} onKeyDown={e => { if (e.target.matches('input,textarea')) return; if(e.key === 'ArrowLeft') move(-1); if(e.key === 'ArrowRight') move(1); }}>
        <header><button type="button" onClick={() => setViewer(null)} aria-label="Back">←</button><strong>{post.author.username}'s post</strong><span>{viewer + 1}/{media.length}</span></header>
        <div className="cb-viewer-body">
          <div className="cb-viewer-media" onTouchStart={e => { touch.current = [e.touches[0].clientX,e.touches[0].clientY]; }} onTouchEnd={e => { if (!touch.current) return; const dx=e.changedTouches[0].clientX-touch.current[0], dy=e.changedTouches[0].clientY-touch.current[1]; touch.current=null; if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*1.4) move(dx<0?1:-1); }}>
            {media[viewer]?.kind === 'video' ? <video key={viewer} controls playsInline src={new URL(media[viewer].url, API_URL).href}/> : media[viewer] && <img src={new URL(media[viewer].url, API_URL).href} alt={`Photo ${viewer+1}`}/>}
            {viewer>0 && <button className="cb-prev" onClick={() => move(-1)} aria-label="Previous photo">‹</button>}
            {viewer<media.length-1 && <button className="cb-next" onClick={() => move(1)} aria-label="Next photo">›</button>}
          </div>
          <aside className="cb-viewer-comments"><strong>Comments</strong>{post.text && <p>{post.text}</p>}{error && <p role="alert">{error}</p>}{commentPanel || <button onClick={() => run(() => loadComments())}>Load comments</button>}</aside>
        </div>
      </dialog>}
    </article>
  );
}
