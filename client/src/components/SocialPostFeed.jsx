import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import SocialPostCard from "./SocialPostCard.jsx";

const empty = { liked: false, likes: 0, comments: 0 };

export default function SocialPostFeed({ posts }) {
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState("");
  const ids = posts.map((post) => post.id).join(",");
  const load = useCallback(async (signal) => {
    if (!ids) return;
    const data = await api.updateSocialDiscovery(`post-engagement?ids=${encodeURIComponent(ids)}`, "GET");
    if (!signal?.aborted) {
      setCounts({ ids, data });
      setError("");
    }
  }, [ids]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch((error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    function updatePost(postId, summary) {
    setCounts((previous) => ({
      ids,
      data: { ...(previous?.ids === ids ? previous.data : {}), [postId]: summary },
    }));
  }

  return () => controller.abort();
  }, [load]);

  return (
    <>
      {error && <p role="alert">{error} <button type="button" onClick={() => load().catch((error) => setError(error.message))}>Retry</button></p>}
      {posts.map((post) => (
        <SocialPostCard key={post.id} post={post}
          counts={counts?.ids === ids ? counts.data[post.id] ?? empty : null} onChanged={load} onLikeSaved={(summary) => updatePost(post.id, summary)} />
      ))}
    </>
  );
}
