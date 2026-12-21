import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api } from "../api.js";
import ChatScreen from "./ChatScreen.jsx";
import SocialPostFeed from "./SocialPostFeed.jsx";

export default function SocialPageFeed({ page, onBack, onShareToMessenger }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    api.updateSocialDiscovery(`pages/${encodeURIComponent(page.id)}/feed`, "GET")
      .then((result) => { if (current) setData(result); })
      .catch((error) => { if (current) setError(error.message); });
    return () => { current = false; };
  }, [page.id]);

  return (
    <ChatScreen label={page.name} onBack={onBack}>
      <header className="chat-screen-header">
        <button type="button" className="chat-screen-icon" aria-label="Back" onClick={onBack}>
          <ArrowLeft size={22} />
        </button>
        <h2>{data?.name ?? page.name}</h2>
      </header>
      <div className="chat-screen-scroll">
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p role="status">Loading posts…</p>}
        {data?.description && <p>{data.description}</p>}
        {data && (data.posts.length ? <SocialPostFeed posts={data.posts} onShareToMessenger={onShareToMessenger} /> : <p>No posts yet.</p>)}
      </div>
    </ChatScreen>
  );
}
