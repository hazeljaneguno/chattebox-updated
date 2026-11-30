import { Router } from "express";
import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import { SocialPage, SocialPost } from "../models/SocialDirectory.js";

const router = Router();
const { Schema } = mongoose;
const PageComment = mongoose.model("SocialPageComment", new Schema({
  post: { type: Schema.Types.ObjectId, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  text: { type: String, required: true, maxlength: 600 },
}, { timestamps: true }).index({ post: 1, _id: -1 }));

const handle = (fn) => async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    await fn(req, res, next);
  } catch (error) {
    next(error);
  }
};

router.get("/", handle(async (req, res) => {
  const pages = await SocialPage.find({ owner: req.user._id }).select("name").sort({ name: 1, _id: 1 }).lean();
  res.json({ pages: pages.map(page => ({ id: String(page._id), name: page.name })) });
}));

router.use("/:pageId", handle(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.pageId)) return res.sendStatus(404);
  const viewer = req.user._id;
  const page = await SocialPage.findById(req.params.pageId).select("name description owner").lean();
  if (!page) return res.sendStatus(404);
  const blocks = await Conversation.find({ participants: viewer, status: "blocked" }).select("participants").lean();
  const blocked = blocks.flatMap(row => row.participants.filter(id => String(id) !== String(viewer)));
  if (blocked.some(id => String(id) === String(page.owner))) return res.sendStatus(404);
  req.socialPage = page;
  req.blockedAuthors = blocked;
  next();
}));

function beforeId(value) {
  if (value === undefined) return {};
  if (typeof value !== "string" || !mongoose.isValidObjectId(value)) return null;
  return { _id: { $lt: new mongoose.Types.ObjectId(value) } };
}

router.get("/:pageId", handle(async (req, res) => {
  const before = beforeId(req.query.q);
  if (!before) return res.sendStatus(400);
  const page = req.socialPage;
  const posts = await SocialPost.find({ page: page._id, ...before }).setOptions({ strictQuery: false })
    .select("text media mediaItems createdAt").sort({ _id: -1 }).limit(21).lean();
  res.json({
    name: page.name, description: page.description || "",
    posts: posts.slice(0, 20).map(post => ({
      id: String(post._id), text: post.text || "", media: post.media ?? null, mediaItems: post.mediaItems ?? [], date: post.createdAt,
    })),
    next: posts.length > 20 ? String(posts[19]._id) : "",
  });
}));

router.use("/:pageId/posts/:postId/comments", handle(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.postId)) return res.sendStatus(404);
  const post = await SocialPost.findOne({ _id: req.params.postId, page: req.socialPage._id })
    .setOptions({ strictQuery: false }).select("_id").lean();
  if (!post) return res.sendStatus(404);
  req.pagePost = post;
  next();
}));

router.get("/:pageId/posts/:postId/comments", handle(async (req, res) => {
  const before = beforeId(req.query.q);
  if (!before) return res.sendStatus(400);
  const rows = await PageComment.find({
    post: req.pagePost._id, author: { $nin: req.blockedAuthors }, ...before,
  }).sort({ _id: -1 }).limit(31).populate("author", "username").lean();
  res.json({
    comments: rows.slice(0, 30).map(comment => ({
      id: String(comment._id), author: comment.author?.username || "Chatterbox user", text: comment.text,
    })),
    next: rows.length > 30 ? String(rows[29]._id) : "",
  });
}));

router.post("/:pageId/posts/:postId/comments", handle(async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 600) return res.status(400).json({ message: "Enter a comment of up to 600 characters." });
  await PageComment.create({ post: req.pagePost._id, author: req.user._id, text });
  res.status(201).json({ ok: true });
}));

export default router;
