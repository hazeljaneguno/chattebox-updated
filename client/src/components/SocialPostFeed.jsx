
import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import SocialPostCard from "./SocialPostCard.jsx";

const empty = {
  liked: false,
  likes: 0,
  comments: 0,
  shares: 0,
  saved: false,
  reaction: null,
  reactionCounts: {},
};

function feedKey(post) {
  const id = post.id ?? post._id;
  if (!post.isShared) return JSON.stringify(["post", id]);
  const shareId = post.shareId ?? post.interactionId ?? post.feedEntryId;
  const author = post.sharedBy;
  return JSON.stringify(shareId != null ? ["share", shareId] : ["share", id, author?.id ?? author?._id ?? author?.username ?? author, post.sharedAt ?? post.createdAt, post.shareCaption]);
}

export default function SocialPostFeed({
  posts = [],
  onShareToMessenger,
}) {
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState("");

  const entries = [...new Map((Array.isArray(posts) ? posts : [])
    .filter(post => post && (post.id ?? post._id) != null)
    .map(post => [feedKey(post), { ...post, id: post.id ?? post._id }])).entries()];
  const ids = [...new Set(entries.map(([, post]) => post.id))].join(",");

  const load = useCallback(async (signal) => {
    if (!ids) {
      setCounts({ ids, data: {} });
      setError("");
      return;
    }

    const data = await api.updateSocialDiscovery(
      `post-engagement?ids=${encodeURIComponent(ids)}`,
      "GET"
    );

    if (!signal?.aborted) {
      setCounts({ ids, data });
      setError("");
    }
  }, [ids]);

  const updatePost = useCallback((postId, summary) => {
    setCounts((previous) => ({
      ids,
      data: {
        ...(previous?.ids === ids ? previous.data : {}),
        [postId]: {
          ...(previous?.ids === ids ? previous.data[postId] : {}),
          ...summary,
        },
      },
    }));
  }, [ids]);

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal).catch((error) => {
      if (!controller.signal.aborted) {
        setError(error.message);
      }
    });

    return () => controller.abort();
  }, [load]);

  return (
    <>
      {error && (
        <p role="alert">
          {error}
          <button
            type="button"
            onClick={() =>
              load().catch((error) => setError(error.message))
            }
          >
            Retry
          </button>
        </p>
      )}

      {entries.map(([key, post]) => (
        <SocialPostCard
          key={key}
          post={post}
          counts={
            counts?.ids === ids
              ? { ...empty, ...counts.data?.[post.id] }
              : null
          }
          onChanged={load}
          onLikeSaved={(summary) =>
            updatePost(post.id, summary)
          }
          onShareSaved={(summary) =>
            updatePost(post.id, summary)
          }
          onShareToMessenger={onShareToMessenger}
        />
      ))}
    </>
  );
}
