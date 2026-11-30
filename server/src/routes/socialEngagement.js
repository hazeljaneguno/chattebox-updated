import mongoose from "mongoose";
import { SocialPage, SocialPost } from "../models/SocialDirectory.js";

const { Schema, Types, isObjectIdOrHexString } = mongoose;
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
  kind: { type: String, enum: ["like", "comment"], required: true },
  text: { type: String, maxlength: 500 },
  reaction: { type: String, enum: reactions },
  replyTo: String,
}, { timestamps: true }).index({ post: 1, kind: 1, createdAt: -1, _id: -1 }));

export function registerSocialEngagement(router, { blockedIds, profile, profileFields, sameId }) {
  const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
  const unavailable = (res) => res.status(404).json({ message: "Post unavailable." });

  async function visiblePosts(ids, blocked) {
    const hidden = await SocialPage.find({ owner: { $in: blocked } }).distinct("_id");
    return SocialPost.find({
      _id: { $in: ids },
      author: { $nin: blocked },
      page: { $nin: hidden },
    }).distinct("_id");
  }

  function postRoute(handler) {
    return route(async (req, res) => {
      const { postId } = req.params;
      if (!isObjectIdOrHexString(postId)) return unavailable(res);
      const viewer = req.user._id;
      const blocked = await blockedIds(viewer);
      const [post] = await visiblePosts([postId], blocked);
      if (!post) return unavailable(res);
      return handler(req, res, { post, viewer, blocked });
    });
  }

  async function summary(posts, viewer, blocked) {
    const viewerId = new Types.ObjectId(viewer);
    const rows = await Interaction.aggregate([
      { $match: { post: { $in: posts }, author: { $nin: blocked } } },
      { $group: {
        _id: "$post",
        ...reactionTotals,
        likes: { $sum: { $cond: [{ $eq: ["$kind", "like"] }, 1, 0] } },
        comments: { $sum: { $cond: [{ $eq: ["$kind", "comment"] }, 1, 0] } },
        reaction: { $max: { $cond: [
          { $and: [{ $eq: ["$kind", "like"] }, { $eq: ["$author", viewerId] }] },
          { $ifNull: ["$reaction", "👍"] },
          null,
        ] } },
      } },
    ]);
    return Object.fromEntries(rows.map((row) => [String(row._id), {
      likes: row.likes,
      comments: row.comments,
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
        media: post.media ?? null,
      })),
    });
  }));

  router.get("/post-engagement", route(async (req, res) => {
    const ids = typeof req.query.ids === "string" ? req.query.ids.split(",") : [];
    if (ids.length > 30 || ids.some((id) => !isObjectIdOrHexString(id))) {
      return res.status(400).json({ message: "Invalid post list." });
    }
    const viewer = req.user._id;
    const blocked = await blockedIds(viewer);
    const posts = await visiblePosts(ids, blocked);
    res.json(await summary(posts, viewer, blocked));
  }));

  router.put(["/posts/:postId/like", "/posts/:postId/reaction"], postRoute(async (req, res, { post, viewer, blocked }) => {
    const { liked, reaction = "👍" } = req.body ?? {};
    if (typeof liked !== "boolean" || (liked && !reactions.includes(reaction))) {
      return res.status(400).json({ message: "Choose a valid reaction." });
    }
    const _id = `like:${post}:${viewer}`;
    if (liked) {
      try {
        await Interaction.updateOne({ _id }, {
          $setOnInsert: { post, author: viewer, kind: "like" },
          $set: { reaction },
        }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await Interaction.updateOne({ _id }, { $set: { reaction } });
      }
    } else {
      await Interaction.deleteOne({ _id });
    }
    const counts = await summary([post], viewer, blocked);
    res.json(counts[String(post)] ?? { likes: 0, comments: 0, liked: false, reaction: null, reactionCounts: {} });
  }));

  router.get("/posts/:postId/comments", postRoute(async (req, res, { post, viewer, blocked }) => {
    const filter = { post, kind: "comment", author: { $nin: blocked } };
    const { before } = req.query;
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
      post, kind: "comment", author: { $nin: blocked }, _id: { $in: parentIds },
    }).select("author text").populate("author", "username").lean() : [];
    const parentById = new Map(parents.map((parent) => [parent._id, parent]));
    res.json({
      next: rows.length > 20 ? rows[19]._id : null,
      comments: page.filter((row) => row.author).map((row) => {
        const parent = parentById.get(row.replyTo);
        return {
          id: row._id,
          author: profile(row.author),
          text: row.text,
          date: row.createdAt,
          mine: sameId(row.author._id, viewer),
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
  ], postRoute(async (req, res, { post, viewer, blocked }) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 500) return res.status(400).json({ message: "Enter a comment up to 500 characters." });
    const { parentId } = req.params;
    if (parentId !== undefined && (!isObjectIdOrHexString(parentId) ||
      !await Interaction.exists({ _id: parentId, post, kind: "comment", author: { $nin: blocked } }))) {
      return res.status(404).json({ message: "The comment you are replying to is unavailable." });
    }
    await Interaction.create({
      _id: String(new Types.ObjectId()), post, author: viewer, kind: "comment", text, replyTo: parentId,
    });
    res.status(201).json({ ok: true });
  }));

  router.delete("/posts/:postId/comments/:commentId", postRoute(async (req, res, { post, viewer }) => {
    await Interaction.deleteOne({ _id: req.params.commentId, post, author: viewer, kind: "comment" });
    res.sendStatus(204);
  }));
}
