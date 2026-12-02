import { randomUUID } from "node:crypto";
import multer from "multer";
import { saveAttachment } from "../services/attachmentStorage.js";
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/requireAuth.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import Friendship from "../models/Friendship.js";
import SocialShare from "../models/SocialShare.js";
import { SocialInvite, SocialLink, SocialPage, SocialPost } from "../models/SocialDirectory.js";
import pageProfiles from "./pageProfiles.js";
import pageOrders from "./pageOrders.js";
import { registerSocialEngagement } from "./socialEngagement.js";

const formats = new Map([
  ["image/jpeg", { extension: ".jpg", kind: "image", valid: (b) => b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) }],
  ["image/png", { extension: ".png", kind: "image", valid: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  ["image/webp", { extension: ".webp", kind: "image", valid: (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" }],
  ["video/mp4", { extension: ".mp4", kind: "video", valid: (b) => b.length >= 12 && b.toString("ascii", 4, 8) === "ftyp" }],
]);
const mediaLimits = { fileSize: 10 * 1024 * 1024, fields: 2, fieldSize: 8192 };
const postUpload = multer({
  storage: multer.memoryStorage(),
  limits: { ...mediaLimits, files: 10 },
}).array("file", 10);
const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { ...mediaLimits, files: 1 },
}).single("file");

function receiveMedia(upload, req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  upload(req, res, (error) => {
    if (!error) return next();
    const oversized = error.code === "LIMIT_FILE_SIZE";
    res.status(oversized ? 413 : 400).json({
      message: oversized ? "Choose a file 10 MB or smaller." : error.code === "LIMIT_FILE_COUNT" ? "Choose up to 10 photos." : "Unable to read the post attachment.",
    });
  });
}

const receivePostMedia = (req, res, next) => receiveMedia(postUpload, req, res, next);
const receiveCover = (req, res, next) => receiveMedia(coverUpload, req, res, next);

const router = Router();
router.use(requireAuth);
router.use("/page-profiles", pageProfiles);
router.use("/pages/:pageId/orders", pageOrders);
const profileFields = "username profilePicture digitalCreator creatorBio creatorCategory creatorCover";
const sameId = (a, b) => String(a) === String(b);
const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const profile = (person) => ({
  id: String(person._id), username: person.username,
  profilePicture: person.profilePicture || "", digitalCreator: Boolean(person.digitalCreator),
  creatorBio: person.creatorBio || "", creatorCategory: person.creatorCategory || "",
  creatorCover: person.creatorCover || "",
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
    const [people, pages, posts, followers, me, invitations, friendships] = await Promise.all([
      User.find({ _id: { $nin: blocked }, username: pattern }).select(profileFields).sort({ username: 1 }).limit(30).lean(),
      SocialPage.find({ owner: { $nin: blocked }, name: pattern }).sort({ createdAt: -1 }).limit(30).lean(),
      q ? [] : SocialPost.find({ author: { $nin: blocked } }).sort({ createdAt: -1 }).limit(30).populate("author", profileFields).populate("page", "name").populate("taggedPeople", "username").lean(),
      SocialLink.find({ kind: "follow", target: viewer, actor: { $nin: blocked } })
        .sort({ createdAt: -1 }).limit(25).populate("actor", profileFields).lean(),
      User.findById(viewer).select(profileFields).lean(),
      q ? [] : SocialInvite.find({ recipient: viewer, sender: { $nin: blocked } })
        .sort({ createdAt: -1 }).limit(30).populate("page", "name").lean(),
      q ? [] : Friendship.find({ participants: viewer, status: "accepted" }).select("participants").lean(),
    ]);
    const friendIds = friendships.flatMap((friendship) =>
      friendship.participants.filter((id) => !sameId(id, viewer)).map(String)
    ).filter((id) => !blocked.some((blockedId) => sameId(blockedId, id)));
    const sharedRows = friendIds.length && !q
      ? await SocialShare.find({ sharedBy: { $in: friendIds } })
          .sort({ createdAt: -1 }).limit(30)
          .populate("sharedBy", profileFields)
          .populate({ path: "post", populate: [
            { path: "author", select: profileFields },
            { path: "page", select: "name" },
            { path: "taggedPeople", select: "username" },
          ] }).lean()
      : [];
    const hiddenPageIds = await SocialPage.find({ owner: { $in: blocked } }).distinct("_id");
    
const sharedPosts = sharedRows
  .filter((row) =>
    row.post?.author &&
    row.sharedBy &&

    // Do not create a shared entry when the owner shares their own post.
    !sameId(row.sharedBy._id, row.post.author._id) &&

    // Exclude posts from blocked authors.
    !blocked.some((id) => sameId(id, row.post.author._id)) &&

    // Exclude posts from pages owned by blocked users.
    (!row.post.page ||
      !hiddenPageIds.some((id) => sameId(id, row.post.page._id)))
  )
  .map((row) => ({
    id: String(row.post._id),
    shareId: String(row._id),

    // Match the Android Post model.
    isSharedPost: true,
    sharedBy: profile(row.sharedBy),
    shareCaption: row.caption || "",

    date: row.createdAt,
    originalDate: row.post.createdAt,

    // Keep the original owner's post content.
    author: profile(row.post.author),
    text: row.post.text,
    media: row.post.media ?? null,
    mediaItems: row.post.mediaItems ?? [],

    taggedPeople: (row.post.taggedPeople ?? [])
      .filter((person) =>
        !blocked.some((id) => sameId(id, person._id))
      )
      .map((person) => ({
        id: String(person._id),
        name: person.username,
      })),

    location: row.post.location || "",
    activity: row.post.activity || "",

    page: row.post.page
      ? {
          id: String(row.post.page._id),
          name: row.post.page.name,
        }
      : null,
  }));

    const targets = [viewer, ...people.map((p) => p._id), ...pages.map((p) => p._id), ...followers.map((f) => f.actor?._id).filter(Boolean)];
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
      me: entry(me),
      invitations: invitations.filter((invite) => invite.page).map((invite) => ({
        id: invite._id, name: invite.page.name,
      })),
      people: people.map(entry),
      followers: followers.filter((f) => f.actor).map((f) => ({ ...entry(f.actor), date: f.createdAt })),
      pages: pages.map((p) => {
        const info = counts.get(`join:${p._id}`);
        return { id: String(p._id), name: p.name, description: p.description,
          members: info?.count || 0, joined: Boolean(info?.mine), owned: sameId(p.owner, viewer) };
      }),
      posts: [
        ...posts.filter((p) => p.author).map((p) => ({
        id: String(p._id), author: profile(p.author), text: p.text, date: p.createdAt, media: p.media ?? null, mediaItems: p.mediaItems ?? [],
        taggedPeople: (p.taggedPeople ?? [])
          .filter((person) => !blocked.some((id) => sameId(id, person._id)))
          .map((person) => ({ id: String(person._id), name: person.username })),
        location: p.location || "",
        activity: p.activity || "",
        page: p.page ? { id: String(p.page._id), name: p.page.name } : null,
        isShared: false,
      })),
        ...sharedPosts,
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 30),
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/profile", async (req, res, next) => {
  try {
    const input = req.body ?? {};
    const fields = {};
    if (typeof input.digitalCreator === "boolean") fields.digitalCreator = input.digitalCreator;
    if (typeof input.creatorBio === "string") fields.creatorBio = clean(input.creatorBio, 240);
    if (typeof input.creatorCategory === "string") fields.creatorCategory = clean(input.creatorCategory, 40);
    if (!Object.keys(fields).length) return res.status(400).json({ message: "Enter profile details." });
    const filter = { _id: req.user._id };
    if ("creatorBio" in fields || "creatorCategory" in fields) filter.digitalCreator = true;
    const result = await User.updateOne(filter, { $set: fields });
    if (!result.matchedCount) return res.status(403).json({ message: "Enable creator mode first." });
    notify(req, req.user._id);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/profile/cover", receiveCover, async (req, res, next) => {
  try {
    const file = req.file;
    const format = formats.get(file?.mimetype);
    if (format?.kind !== "image" || !format.valid(file.buffer)) {
      return res.status(415).json({ message: "Choose a JPEG, PNG, or WebP cover photo." });
    }
    const filter = { _id: req.user._id, digitalCreator: true };
    if (!await User.exists(filter)) return res.status(403).json({ message: "Enable creator mode first." });
    const filename = randomUUID() + format.extension;
    await saveAttachment(filename, file);
    const previous = await User.findOneAndUpdate(filter, { $set: { creatorCover: `/uploads/${filename}` } })
      .select("creatorCover").lean();
    const obsolete = previous ? previous.creatorCover?.replace(/^\/uploads\//, "") : filename;
    if (obsolete && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(obsolete)) {
      try {
        const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "chatAttachments" });
        const [stored] = await bucket.find({ filename: obsolete }).limit(1).toArray();
        if (stored) await bucket.delete(stored._id);
      } catch (error) {
        console.error("Could not remove the old creator cover.", error);
      }
    }
    if (!previous) return res.status(403).json({ message: "Enable creator mode first." });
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

async function requirePostPageOwner(req, res, next) {
  try {
    const { pageId } = req.params;
    if (!mongoose.isObjectIdOrHexString(pageId)) {
      return res.status(404).json({ message: "Page not found." });
    }
    const page = await SocialPage.findById(pageId).select("owner").lean();
    if (!page) return res.status(404).json({ message: "Page not found." });
    if (!sameId(page.owner, req.user._id)) {
      return res.status(403).json({ message: "Only the page owner can publish here." });
    }
    req.postPageId = page._id;
    next();
  } catch (error) {
    next(error);
  }
}

async function publishPost(req, res, next) {
  const uploadedFilenames = [];
  try {
    const text = clean(req.body?.text, 1200);
    const files = req.files ?? [];
    if (!text && !files.length) return res.status(400).json({ message: "Add text, a photo, or a video." });

    let details = req.body?.details ?? {};
    if (typeof details === "string") {
      try {
        details = JSON.parse(details);
      } catch {
        return res.status(400).json({ message: "Invalid post details." });
      }
    }
    if (!details || typeof details !== "object" || Array.isArray(details)) {
      return res.status(400).json({ message: "Invalid post details." });
    }
    const ids = details.taggedPeople ?? [];
    if (!Array.isArray(ids) || ids.length > 10 ||
        ids.some((id) => typeof id !== "string" || !mongoose.isObjectIdOrHexString(id))) {
      return res.status(400).json({ message: "Select up to 10 valid people." });
    }
    const taggedPeople = [...new Set(ids.map((id) => id.toLowerCase()))];
    if (taggedPeople.length) {
      const excluded = [req.user._id, ...await blockedIds(req.user._id)];
      const count = await User.countDocuments({ _id: { $in: taggedPeople, $nin: excluded } });
      if (count !== taggedPeople.length) {
        return res.status(400).json({ message: "One or more tagged people are unavailable." });
      }
    }

    if (files.reduce((size, file) => size + file.size, 0) > 30 * 1024 * 1024) {
      return res.status(413).json({ message: "Choose attachments totaling 30 MB or less." });
    }
    const fileFormats = files.map(file => formats.get(file.mimetype));
    if (files.some((file, index) => !fileFormats[index]?.valid(file.buffer))) {
      return res.status(415).json({ message: "Choose JPEG, PNG, or WebP photos, or one MP4 video." });
    }
    if (files.length > 1 && fileFormats.some(format => format.kind !== "image")) {
      return res.status(400).json({ message: "Choose photos or one video per post." });
    }
    const mediaItems = [];
    for (const [index, file] of files.entries()) {
      const format = fileFormats[index];
      const filename = randomUUID() + format.extension;
      uploadedFilenames.push(filename);
      await saveAttachment(filename, file);
      mediaItems.push({ url: `/uploads/${filename}`, kind: format.kind });
    }

    await SocialPost.create({
      author: req.user._id, text, media: mediaItems[0], mediaItems, page: req.postPageId, taggedPeople,
      location: clean(details.location, 100), activity: clean(details.activity, 80),
    });
    return res.status(201).json({ ok: true });
  } catch (error) {
    for (const uploadedFilename of uploadedFilenames) {
      try {
        const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "chatAttachments" });
        const [stored] = await bucket.find({ filename: uploadedFilename }).limit(1).toArray();
        if (stored && !await SocialPost.exists({ "mediaItems.url": `/uploads/${uploadedFilename}` })) {
          await bucket.delete(stored._id);
        }
      } catch (cleanupError) {
        console.error("Could not clean up failed social upload.", cleanupError);
      }
    }
    next(error);
  }
}

registerSocialEngagement(router, { blockedIds, profile, profileFields, sameId });

router.post("/posts", receivePostMedia, publishPost);
router.post("/pages/:pageId/posts", requirePostPageOwner, receivePostMedia, publishPost);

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

router.post("/pages/:pageId/invite", async (req, res, next) => {
  try {
    const sender = req.user._id;
    const { pageId } = req.params;
    const { recipientId } = req.body || {};
    if (!mongoose.isObjectIdOrHexString(pageId) || !mongoose.isObjectIdOrHexString(recipientId) || typeof recipientId !== "string" || sameId(sender, recipientId.toLowerCase())) {
      return res.status(400).json({ message: "Choose a page and another person." });
    }
    const page = await SocialPage.findOne({ _id: pageId, owner: sender }).select("_id").lean();
    if (!page || !await User.exists({ _id: recipientId }) || (await blockedIds(sender)).some((id) => sameId(id, recipientId))) {
      return res.status(403).json({ message: "This person or page is unavailable." });
    }
    if (await SocialLink.exists({ _id: `join:${recipientId}:${pageId}` })) {
      return res.status(409).json({ message: "This person already joined." });
    }
    const now = new Date();
    await SocialInvite.updateOne({ _id: `${page._id}:${recipientId.toLowerCase()}` },
      { $setOnInsert: { page: page._id, sender, recipient: recipientId, createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false });
    notify(req, recipientId);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/invitations/:inviteId", async (req, res, next) => {
  try {
    const actor = req.user._id;
    const { inviteId } = req.params;
    const action = req.body?.action;
    if (!["join", "decline"].includes(action) || !/^[a-f0-9]{24}:[a-f0-9]{24}$/i.test(inviteId)) {
      return res.status(400).json({ message: "Invalid invitation action." });
    }
    const invite = await SocialInvite.findOne({ _id: inviteId, recipient: actor }).lean();
    if (!invite) return res.status(404).json({ message: "Invitation is unavailable." });
    if (action === "join") {
      if (!await SocialPage.exists({ _id: invite.page, owner: invite.sender }) ||
          (await blockedIds(actor)).some((id) => sameId(id, invite.sender))) {
        return res.status(403).json({ message: "This page is unavailable." });
      }
      await SocialLink.updateOne({ _id: `join:${actor}:${invite.page}` },
        { $setOnInsert: { kind: "join", actor, target: invite.page } }, { upsert: true });
    }
    await SocialInvite.deleteOne({ _id: inviteId, recipient: actor });
    notify(req, actor);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
