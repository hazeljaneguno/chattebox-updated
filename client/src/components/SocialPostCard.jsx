import { useId, useState } from "react";
import { MessageCircle, Send, ThumbsUp } from "lucide-react";
import { API_URL, api } from "../api.js";
import { formatChatDate } from "../utils/chatHelpers.js";
import Avatar from "./Avatar.jsx";
import "./SocialPostCard.css";

export default function SocialPostCard({ post, counts, onChanged, onLikeSaved }) {
  const commentsId = useId();
  const [thread, setThread] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `posts/${encodeURIComponent(post.id)}`;
  const isLiked = counts?.liked ?? false;
  const mediaUrl = post.media?.url && new URL(post.media.url, API_URL).href;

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

  return (
    <article className="discover-post">
      <div className="discover-account">
        <Avatar name={post.author.username} photo={post.author.profilePicture} />
        <span><strong>{post.author.username}</strong><small>{formatChatDate(post.date)}</small></span>
      </div>
      {post.page?.name && <small>{post.page.name}</small>}
      {post.text && <p>{post.text}</p>}
      {mediaUrl && post.media.kind === "image" && (
        <img className="discover-post-media" src={mediaUrl} alt={`Photo by ${post.author.username}`} loading="lazy" />
      )}
      {mediaUrl && post.media.kind === "video" && (
        <video className="discover-post-media" src={mediaUrl} controls playsInline preload="metadata" />
      )}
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
          onClick={() => thread ? setThread(null) : run(() => loadComments())}>
          <MessageCircle size={16} aria-hidden="true" />
          Comments
          {counts && <span className="discover-action-count">{counts.comments}</span>}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {thread && (
        <section id={commentsId} className="discover-comment-thread" aria-label="Comments">
          {!thread.comments.length && <p className="discover-comment-empty">No comments yet.</p>}
          <ul className="discover-comments">
            {thread.comments.map((comment) => (
              <li className="discover-comment" key={comment.id}>
                <Avatar name={comment.author.username} photo={comment.author.profilePicture} />
                <div className="discover-comment-content">
                  <div className="discover-comment-bubble">
                    <strong>{comment.author.username}</strong>
                    <p>{comment.text}</p>
                  </div>
                  <div className="discover-comment-meta">
                    <time dateTime={comment.date}>{formatChatDate(comment.date)}</time>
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
          <form className="discover-comment-composer" onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            void run(async () => {
              await api.updateSocialDiscovery(`${path}/comments`, "POST", { text: draft.trim() });
              setDraft("");
              await Promise.all([loadComments(), onChanged()]);
            });
          }}>
            <textarea aria-label="Write a comment" placeholder="Write a comment…" maxLength={500} rows={2}
              value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy} />
            <button type="submit" aria-label="Send comment" disabled={busy || !draft.trim()}>
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </article>
  );
}
