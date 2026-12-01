 import mongoose from "mongoose";
import Friendship from "../models/Friendship.js";
import { SocialPage, SocialPost } from "../models/SocialDirectory.js";
import SocialShare from "../models/SocialShare.js";

const { Schema, Types, isObjectIdOrHexString } = mongoose;
function engagementTarget(value) {
  const match = /^([a-f0-9]{24})(?:~([0-9]))?$/i.exec(value);
  return match ? { id: match[1], photoIndex: match[2] === undefined ? null : Number(match[2]) } : null;
}

function targetKey(post, photoIndex) {
  return photoIndex === null ? String(post) : `${post}~${photoIndex}`;
}

function validTarget(post, photoIndex) {
  return post && (photoIndex === null ||
    (post.mediaItems?.length > 1 && post.mediaItems[photoIndex]?.kind === "image"));
}

const reactions = ["👍", "❤️", "😂", "😮", "🥰", "😢", "😡"];
const reactionTotals = Object.fromEntries(reactions.map((emoji, index) => [
  `reaction${index}`, { $sum: { $cond: [
    { $and: [{ $eq: ["$kind", "like"] }, { $eq: [{ $ifNull: ["$reaction", "👍"] }, emoji] }] },
    1, 0,
  ] } },
]));
const Interaction = mongoose.model("SocialPostInteraction", new Schema({
  _id: { type: String, required: true },
  post: { type: Schema.Types.ObjectId, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  photoIndex: Number,
  kind: { type: String, enum: ["like", "comment", "share", "save"], required: true },
  text: { type: String, maxlength: 500 },
  reaction: { type: String, enum: reactions },
  replyTo: String,
}, { timestamps: true }).index({ post: 1, photoIndex: 1, kind: 1, createdAt: -1, _id: -1 }));

const CommentReaction = mongoose.model("SocialCommentReaction", new Schema({
  _id: String,
  comment: { type: String, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  reaction: { type: String, enum: reactions, required: true },
}).index({ comment: 1, _id: 1 }));

export function registerSocialEngagement(router, { blockedIds, profile, profileFields, sameId }) {
  const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
  const unavailable = (res) => res.status(404).json({ message: "Post unavailable." });

  async function visiblePosts(ids, blocked) {
    const hidden = await SocialPage.find({ owner: { $in: blocked } }).distinct("_id");
    return SocialPost.find({
      _id: { $in: ids },
      author: { $nin: blocked },
      page: { $nin: hidden },
    }).select("mediaItems.kind").lean();
  }

  function postRoute(handler) {
    return route(async (req, res) => {
      const target = engagementTarget(req.params.postId);
      if (!target) return unavailable(res);
      const viewer = req.user._id;
      const blocked = await blockedIds(viewer);
      const [entry] = await visiblePosts([target.id], blocked);
      if (!validTarget(entry, target.photoIndex)) return unavailable(res);
      return handler(req, res, { post: entry._id, photoIndex: target.photoIndex, viewer, blocked });
    });
  }

  async function summary(targets, viewer, blocked) {
    if (!targets.length) return {};
    const viewerId = new Types.ObjectId(viewer);
    const rows = await Interaction.aggregate([
      { $match: { $or: targets, author: { $nin: blocked } } },
      { $group: {
        _id: { post: "$post", photoIndex: { $ifNull: ["$photoIndex", null] } },
        ...reactionTotals,
        likes: { $sum: { $cond: [{ $eq: ["$kind", "like"] }, 1, 0] } },
        comments: { $sum: { $cond: [{ $eq: ["$kind", "comment"] }, 1, 0] } },
        shares: { $sum: { $cond: [{ $eq: ["$kind", "share"] }, 1, 0] } },
        saved: { $max: { $cond: [
          { $and: [{ $eq: ["$kind", "save"] }, { $eq: ["$author", viewerId] }] },
          1, 0,
        ] } },
        reaction: { $max: { $cond: [
          { $and: [{ $eq: ["$kind", "like"] }, { $eq: ["$author", viewerId] }] },
          { $ifNull: ["$reaction", "👍"] },
          null,
        ] } },
      } },
    ]);
    return Object.fromEntries(rows.map((row) => [targetKey(row._id.post, row._id.photoIndex), {
      likes: row.likes,
      comments: row.comments,
      shares: row.shares,
      saved: row.saved === 1,
      reaction: row.reaction,
      liked: row.reaction != null,
      reactionCounts: Object.fromEntries(reactions
        .map((emoji, index) => [emoji, row[`reaction${index}`]])
        .filter(([, count]) => count > 0)),
    }]));
  }

  router.get("/pages/:pageId/feed", route(async (req, res) => {
    const { pageId } = req.params;
    const viewer = req.user._id;
    const blocked = await blockedIds(viewer);
    const page = isObjectIdOrHexString(pageId)
      ? await SocialPage.findOne({ _id: pageId, owner: { $nin: blocked } }).lean()
      : null;
    if (!page) return res.status(404).json({ message: "Page unavailable." });
    const posts = await SocialPost.find({ page: page._id, author: { $nin: blocked } })
      .sort({ createdAt: -1 }).limit(30).populate("author", profileFields).lean();
    res.json({
      name: page.name,
      description: page.description,
      posts: posts.filter((post) => post.author).map((post) => ({
        id: String(post._id),
        author: profile(post.author),
        text: post.text,
        date: post.createdAt,
        media: post.media ?? null, mediaItems: post.mediaItems ?? [],
      })),
    });
  }));
router.get("/posts/:postId/share-url", postRoute(
  async (req, res, { post, photoIndex }) => {
    const baseUrl = process.env.FRONTEND_URL;

    if (!baseUrl) {
      return res.status(500).json({
        message: "Sharing is temporarily unavailable.",
      });
    }

    const postUrl = new URL(
      photoIndex === null
        ? `/posts/${post}`
        : `/posts/${post}?photo=${photoIndex}`,
      baseUrl
    ).href;

    res.json({
      url: postUrl,
      facebookShareUrl:
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(postUrl)}`,
    });
  }
)); 
  router.get("/post-engagement", route(async (req, res) => {
    const ids = typeof req.query.ids === "string" ? req.query.ids.split(",") : [];
    const targets = ids.map(engagementTarget);
    if (ids.length > 30 || targets.some((target) => !target)) {
      return res.status(400).json({ message: "Invalid post list." });
    }
    const viewer = req.user._id;
    const blocked = await blockedIds(viewer);
    const posts = await visiblePosts(targets.map(({ id }) => id), blocked);
    const byId = new Map(posts.map((post) => [String(post._id), post]));
    const allowed = targets.flatMap(({ id, photoIndex }) => {
      const post = byId.get(id.toLowerCase());
      return validTarget(post, photoIndex) ? [{ post: post._id, photoIndex }] : [];
    });
    const counts = await summary(allowed, viewer, blocked);
    res.json(Object.fromEntries(ids.flatMap((id) => {
      const count = counts[id.toLowerCase()];
      return count ? [[id, count]] : [];
    })));
  }));

  router.put(["/posts/:postId/like", "/posts/:postId/reaction"], postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    const { liked, reaction = "👍" } = req.body ?? {};
    if (typeof liked !== "boolean" || (liked && !reactions.includes(reaction))) {
      return res.status(400).json({ message: "Choose a valid reaction." });
    }
    const key = targetKey(post, photoIndex);
    const _id = `like:${key}:${viewer}`;
    if (liked) {
      try {
        await Interaction.updateOne({ _id }, {
          $setOnInsert: { post, photoIndex, author: viewer, kind: "like" },
          $set: { reaction },
        }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await Interaction.updateOne({ _id }, { $set: { reaction } });
      }
    } else {
      await Interaction.deleteOne({ _id });
    }
    const counts = await summary([{ post, photoIndex }], viewer, blocked);
    res.json(counts[key] ?? { likes: 0, comments: 0, liked: false, reaction: null, reactionCounts: {} });
  }));

  // Internal Chatterbox sharing. The share points to the original post; it never copies media or engagement.
  router.post("/posts/:postId/share-internally", postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    if (photoIndex !== null) {
      return res.status(400).json({ message: "Share the complete post instead of an individual photo." });
    }
    const caption = typeof req.body?.caption === "string" ? req.body.caption.trim() : "";
    if (caption.length > 1200) {
      return res.status(400).json({ message: "Your share caption must be 1,200 characters or fewer." });
    }
    // A stable event ID makes client retries safe and prevents duplicate share counts.
    const eventId = typeof req.body?.eventId === "string" && /^[a-f0-9-]{36}$/i.test(req.body.eventId)
      ? req.body.eventId.toLowerCase()
      : null;
    if (!eventId) {
      return res.status(400).json({ message: "A valid share event ID is required." });
    }

    const original = await SocialPost.findOne({
      _id: post,
      author: { $nin: blocked },
    }).select("_id author page").lean();
    if (!original) return unavailable(res);

    // Do not let a share cross an existing block relationship.
    const originalAuthor = String(original.author);
    if (blocked.some((id) => sameId(id, originalAuthor))) return unavailable(res);

    let share;
    try {
      share = await SocialShare.findOneAndUpdate(
        { post: original._id, sharedBy: viewer },
        { $set: { caption }, $setOnInsert: { post: original._id, sharedBy: viewer } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
      share = await SocialShare.findOneAndUpdate(
        { post: original._id, sharedBy: viewer },
        { $set: { caption } },
        { new: true }
      ).lean();
    }

    try {
      await Interaction.create({
        _id: `share:${targetKey(original._id, null)}:${viewer}:${eventId}`,
        post: original._id, author: viewer, kind: "share",
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }

    const friends = await Friendship.find({
      participants: viewer,
      status: "accepted",
    }).select("participants").lean();
    const friendIds = friends.flatMap((friendship) =>
      friendship.participants.filter((id) => !sameId(id, viewer)).map(String)
    ).filter((id) => !blocked.some((blockedId) => sameId(blockedId, id)));

    req.app.get("io")?.to(friendIds.map((id) => `user:${id}`)).emit("social:updated");
    req.app.get("io")?.to(`user:${viewer}`).emit("social:updated");

    const counts = await summary([{ post: original._id, photoIndex: null }], viewer, blocked);
    return res.status(201).json({
      ok: true,
      shareId: String(share._id),
      postId: String(original._id),
      caption: share.caption,
      engagement: counts[String(original._id)] ?? { likes: 0, comments: 0, shares: 0 },
    });
  }));

  router.post("/posts/:postId/share", postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    const { eventId } = req.body ?? {};
    if (typeof eventId !== "string" || !/^[a-f0-9-]{36}$/.test(eventId)) {
      return res.status(400).json({ message: "Invalid share event." });
    }
    const key = targetKey(post, photoIndex);
    try {
      await Interaction.create({
        _id: `share:${key}:${viewer}:${eventId}`, post, photoIndex, author: viewer, kind: "share",
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    const counts = await summary([{ post, photoIndex }], viewer, blocked);
    res.json(counts[key]);
  }));

  router.put("/posts/:postId/save", postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    const { saved } = req.body ?? {};
    if (typeof saved !== "boolean") return res.status(400).json({ message: "Choose a bookmark state." });
    const key = targetKey(post, photoIndex);
    const _id = `save:${key}:${viewer}`;
    if (saved) {
      try {
        await Interaction.updateOne({ _id }, {
          $setOnInsert: { post, photoIndex, author: viewer, kind: "save" },
        }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    } else {
      await Interaction.deleteOne({ _id });
    }
    const counts = await summary([{ post, photoIndex }], viewer, blocked);
    res.json(counts[key] ?? { likes: 0, comments: 0, shares: 0, liked: false, saved: false, reactionCounts: {} });
  }));

  const commentReactions = "/posts/:postId/comments/:commentId/reactions";
  function reactionRoute(handler) {
    return postRoute(async (req, res, access) => {
      const comment = req.params.commentId;
      if (!isObjectIdOrHexString(comment) || !await Interaction.exists({
        _id: comment, post: access.post, photoIndex: access.photoIndex, kind: "comment", author: { $nin: access.blocked },
      })) return res.status(404).json({ message: "Comment unavailable." });
      return handler(req, res, { ...access, comment });
    });
  }

  router.get(commentReactions, reactionRoute(async (req, res, { comment, blocked }) => {
    const { after } = req.query;
    if (after !== undefined && !isObjectIdOrHexString(after)) {
      return res.status(400).json({ message: "Invalid reaction cursor." });
    }
    const rows = await CommentReaction.find({
      comment, author: { $nin: blocked }, ...(after ? { _id: { $gt: comment + ":" + after } } : {}),
    }).sort({ _id: 1 }).limit(41).populate("author", profileFields).lean();
    res.json({
      people: rows.slice(0, 40).filter(row => row.author).map(row => ({
        author: profile(row.author), reaction: row.reaction,
      })),
      next: rows.length > 40 ? rows[39]._id.split(":")[1] : null,
    });
  }));

  router.put(commentReactions, reactionRoute(async (req, res, { comment, viewer }) => {
    const { reaction } = req.body ?? {};
    if (reaction !== null && !reactions.includes(reaction)) {
      return res.status(400).json({ message: "Choose a valid reaction." });
    }
    const _id = comment + ":" + viewer;
    if (reaction === null) await CommentReaction.deleteOne({ _id });
    else {
      try {
        await CommentReaction.updateOne({ _id }, {
          $setOnInsert: { comment, author: viewer }, $set: { reaction },
        }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await CommentReaction.updateOne({ _id }, { $set: { reaction } });
      }
    }
    res.json({ ok: true });
  }));

  router.get("/posts/:postId/comments", postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    const filter = { post, photoIndex, kind: "comment", author: { $nin: blocked } };
    const { before, parent } = req.query;
    if (parent === "root") filter.replyTo = null;
    else if (parent !== undefined) {
      if (!isObjectIdOrHexString(parent)) return res.status(400).json({ message: "Invalid parent comment." });
      filter.replyTo = parent;
    }
    if (before !== undefined) {
      if (!isObjectIdOrHexString(before)) return res.status(400).json({ message: "Invalid comment cursor." });
      const anchor = await Interaction.findOne({ ...filter, _id: before }).select("createdAt").lean();
      if (!anchor) return res.status(404).json({ message: "Comment no longer available. Reopen comments." });
      filter.$or = [
        { createdAt: { $lt: anchor.createdAt } },
        { createdAt: anchor.createdAt, _id: { $lt: anchor._id } },
      ];
    }
    const rows = await Interaction.find(filter).sort({ createdAt: -1, _id: -1 }).limit(21)
      .populate("author", profileFields).lean();
    const page = rows.slice(0, 20);
    const parentIds = [...new Set(page.map((row) => row.replyTo).filter(Boolean))];
    const parents = parentIds.length ? await Interaction.find({
      post, photoIndex, kind: "comment", author: { $nin: blocked }, _id: { $in: parentIds },
    }).select("author text").populate("author", "username").lean() : [];
    const parentById = new Map(parents.map((parent) => [parent._id, parent]));
    const ids = page.map(row => row._id);
    const [children, votes] = await Promise.all([
      Interaction.aggregate([
        { $match: { post, photoIndex, kind: "comment", author: { $nin: blocked }, replyTo: { $in: ids } } },
        { $group: { _id: "$replyTo", count: { $sum: 1 } } },
      ]),
      CommentReaction.aggregate([
        { $match: { comment: { $in: ids }, author: { $nin: blocked } } },
        { $group: {
          _id: { comment: "$comment", emoji: "$reaction" },
          count: { $sum: 1 },
          mine: { $max: { $eq: ["$author", new Types.ObjectId(viewer)] } },
        } },
      ]),
    ]);
    const replyCounts = new Map(children.map(row => [row._id, row.count]));
    const votesByComment = new Map();
    for (const vote of votes) {
      const id = vote._id.comment;
      if (!votesByComment.has(id)) votesByComment.set(id, []);
      votesByComment.get(id).push(vote);
    }
    res.json({
      next: rows.length > 20 ? rows[19]._id : null,
      comments: page.filter((row) => row.author).map((row) => {
        const parent = parentById.get(row.replyTo);
        const votes = votesByComment.get(row._id) ?? [];
        return {
          id: row._id,
          author: profile(row.author),
          text: row.text,
          date: row.createdAt,
          mine: sameId(row.author._id, viewer),
          replyCount: replyCounts.get(row._id) ?? 0,
          myReaction: votes.find(vote => vote.mine)?._id.emoji ?? null,
          reactionCounts: Object.fromEntries(votes.map(vote => [vote._id.emoji, vote.count])),
          replyTo: row.replyTo ? {
            id: row.replyTo,
            name: parent?.author?.username ?? null,
            text: parent?.author ? parent.text.slice(0, 120) : null,
          } : null,
        };
      }),
    });
  }));

  router.post([
    "/posts/:postId/comments",
    "/posts/:postId/comments/:parentId/replies",
  ], postRoute(async (req, res, { post, photoIndex, viewer, blocked }) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 500) return res.status(400).json({ message: "Enter a comment up to 500 characters." });
    const { parentId } = req.params;
    if (parentId !== undefined && (!isObjectIdOrHexString(parentId) ||
      !await Interaction.exists({ _id: parentId, post, photoIndex, kind: "comment", author: { $nin: blocked } }))) {
      return res.status(404).json({ message: "The comment you are replying to is unavailable." });
    }
    await Interaction.create({
      _id: String(new Types.ObjectId()), post, photoIndex, author: viewer, kind: "comment", text, replyTo: parentId,
    });
    res.status(201).json({ ok: true });
  }));

  router.delete("/posts/:postId/comments/:commentId", postRoute(async (req, res, { post, photoIndex, viewer }) => {
    const comment = await Interaction.findOneAndDelete({
      _id: req.params.commentId, post, photoIndex, author: viewer, kind: "comment",
    });
    if (comment) await Promise.all([
      Interaction.updateMany({ post, photoIndex, kind: "comment", replyTo: comment._id }, { $unset: { replyTo: 1 } }),
      CommentReaction.deleteMany({ comment: comment._id }),
    ]);
    res.sendStatus(204);
  }));
}
