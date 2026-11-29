import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/requireAuth.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import { SocialLink, SocialPage, SocialPost } from "../models/SocialDirectory.js";

const router = Router();
router.use(requireAuth);
const profileFields = "username profilePicture digitalCreator";
const sameId = (a, b) => String(a) === String(b);
const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const profile = (person) => ({
  id: String(person._id), username: person.username,
  profilePicture: person.profilePicture || "", digitalCreator: Boolean(person.digitalCreator),
});
const notify = (req, id) => req.app.get("io")?.to(`user:${id}`).emit("social:updated");

async function blockedIds(id) {
  const rows = await Conversation.find({ participants: id, status: "blocked" }).select("participants").lean();
  return rows.flatMap((row) => row.participants.filter((other) => !sameId(other, id)));
}

router.get("/", async (req, res, next) => {
  try {
    const viewer = req.user._id;
    const blocked = await blockedIds(viewer);
    const q = clean(req.query.q, 80);
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const [people, pages, posts, followers, me] = await Promise.all([
      User.find({ _id: { $nin: blocked }, username: pattern }).select(profileFields).sort({ username: 1 }).limit(30).lean(),
      SocialPage.find({ owner: { $nin: blocked }, name: pattern }).sort({ createdAt: -1 }).limit(30).lean(),
      q ? [] : SocialPost.find({ author: { $nin: blocked } }).sort({ createdAt: -1 }).limit(30).populate("author", profileFields).lean(),
      SocialLink.find({ kind: "follow", target: viewer, actor: { $nin: blocked } })
        .sort({ createdAt: -1 }).limit(25).populate("actor", profileFields).lean(),
      User.findById(viewer).select(profileFields).lean(),
    ]);
    const targets = [...people.map((p) => p._id), ...pages.map((p) => p._id), ...followers.map((f) => f.actor?._id).filter(Boolean)];
    const links = await SocialLink.aggregate([
      { $match: { target: { $in: targets }, actor: { $nin: blocked } } },
      { $group: { _id: { target: "$target", kind: "$kind" }, count: { $sum: 1 },
        mine: { $max: { $cond: [{ $eq: ["$actor", viewer] }, 1, 0] } } } },
    ]);
    const counts = new Map(links.map((row) => [`${row._id.kind}:${row._id.target}`, row]));
    const entry = (p) => {
      const info = counts.get(`follow:${p._id}`);
      return { ...profile(p), followers: info?.count || 0, following: Boolean(info?.mine) };
    };
    res.json({
      me: profile(me),
      people: people.map(entry),
      followers: followers.filter((f) => f.actor).map((f) => ({ ...entry(f.actor), date: f.createdAt })),
      pages: pages.map((p) => {
        const info = counts.get(`join:${p._id}`);
        return { id: String(p._id), name: p.name, description: p.description,
          members: info?.count || 0, joined: Boolean(info?.mine), owned: sameId(p.owner, viewer) };
      }),
      posts: posts.filter((p) => p.author).map((p) => ({
        id: String(p._id), author: profile(p.author), text: p.text, date: p.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/profile", async (req, res, next) => {
  try {
    if (typeof req.body?.digitalCreator !== "boolean") return res.status(400).json({ message: "Choose a profile type." });
    await User.updateOne({ _id: req.user._id }, { $set: { digitalCreator: req.body.digitalCreator } });
    notify(req, req.user._id);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/pages", async (req, res, next) => {
  try {
    const name = clean(req.body?.name, 80);
    if (!name) return res.status(400).json({ message: "Enter a page name." });
    await SocialPage.create({ owner: req.user._id, name, description: clean(req.body?.description, 240) });
    return res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/posts", async (req, res, next) => {
  try {
    const text = clean(req.body?.text, 1200);
    if (!text) return res.status(400).json({ message: "Write a post first." });
    await SocialPost.create({ author: req.user._id, text });
    return res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.put("/links/:kind/:target", async (req, res, next) => {
  try {
    const { kind, target } = req.params;
    const actor = req.user._id;
    const active = req.body?.active;
    if (!["follow", "join"].includes(kind) || !mongoose.isObjectIdOrHexString(target) || typeof active !== "boolean") {
      return res.status(400).json({ message: "Invalid action." });
    }
    const id = new mongoose.Types.ObjectId(target);
    const key = `${kind}:${actor}:${id}`;
    if (!active) {
      await SocialLink.deleteOne({ _id: key });
    } else {
      const page = kind === "join" ? await SocialPage.findById(id).select("owner").lean() : null;
      const owner = kind === "follow" ? id : page?.owner;
      if (!owner || sameId(actor, owner) || (await blockedIds(actor)).some((other) => sameId(other, owner)) ||
          (kind === "follow" && !await User.exists({ _id: id }))) {
        return res.status(403).json({ message: "This profile or page is unavailable." });
      }
      try {
        await SocialLink.updateOne({ _id: key }, { $setOnInsert: { actor, target: id, kind } }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    if (kind === "follow") notify(req, id);
    notify(req, actor);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
