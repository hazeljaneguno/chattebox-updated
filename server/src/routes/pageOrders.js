import { Router } from "express";
import mongoose from "mongoose";
import { SocialPage } from "../models/SocialDirectory.js";
import Conversation from "../models/Conversation.js";

const { Schema } = mongoose;
const orderSchema = new Schema({
  _id: String,
  page: { type: Schema.Types.ObjectId, required: true },
  customer: { type: Schema.Types.ObjectId, ref: "User", required: true },
  text: { type: String, required: true, maxlength: 1200 },
  reply: { type: String, maxlength: 600 },
}, { timestamps: true });
orderSchema.index({ page: 1, customer: 1, createdAt: -1 });
orderSchema.index({ page: 1, createdAt: -1 });
const PageOrder = mongoose.model("PageOrder", orderSchema);
const router = Router({ mergeParams: true });

router.use(async (req, res, next) => {
  try {
    const { pageId } = req.params;
    if (!mongoose.isValidObjectId(pageId)) return res.status(404).json({ message: "Page not found." });
    const page = await SocialPage.findById(pageId).select("owner acceptsOrders").lean();
    if (!page) return res.status(404).json({ message: "Page not found." });
    const viewer = req.user._id;
    const owned = String(page.owner) === String(viewer);
    const blocks = await Conversation.find({
      participants: viewer, status: "blocked",
    }).select("participants").lean();
    const blocked = new Set(blocks.flatMap(({ participants }) => participants.map(String)));
    blocked.delete(String(viewer));
    if (!owned && blocked.has(String(page.owner))) return res.status(404).json({ message: "Page not found." });
    req.orderAccess = { page, viewer, owned, blocked };
    next();
  } catch (error) {
    next(error);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const { page, viewer, owned, blocked } = req.orderAccess;
    const orders = await PageOrder.find({
      page: page._id,
      customer: owned ? { $nin: [...blocked] } : viewer,
    }).sort({ createdAt: -1 }).limit(50).populate("customer", "username").lean();
    res.json({ acceptsOrders: Boolean(page.acceptsOrders), orders: orders.map(order => ({
      id: order._id,
      customer: order.customer?.username || "Customer",
      text: order.text,
      reply: order.reply || "",
    })) });
  } catch (error) {
    next(error);
  }
});

router.put("/settings", async (req, res, next) => {
  try {
    const { page, viewer, owned } = req.orderAccess;
    if (!owned) return res.status(403).json({ message: "Only the Page owner can change ordering settings." });
    if (typeof req.body?.enabled !== "boolean") return res.status(400).json({ message: "Choose whether to accept orders." });
    await SocialPage.updateOne({ _id: page._id, owner: viewer }, { $set: { acceptsOrders: req.body.enabled } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { page, viewer, owned } = req.orderAccess;
    if (owned) return res.status(403).json({ message: "Use a customer account to place an order." });
    if (!page.acceptsOrders) return res.status(409).json({ message: "This Page is currently not accepting orders." });
    const { requestId, text } = req.body ?? {};
    if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId) ||
        typeof text !== "string" || !text.trim() || text.trim().length > 1200) {
      return res.status(400).json({ message: "Enter an order of up to 1,200 characters." });
    }
    const id = [page._id, viewer, requestId].join(":");
    try {
      await PageOrder.updateOne({ _id: id }, {
        $setOnInsert: { page: page._id, customer: viewer, text: text.trim(), createdAt: new Date() },
      }, { upsert: true, timestamps: false });
    } catch (error) {
      if (error.code !== 11000 || !await PageOrder.exists({ _id: id })) throw error;
    }
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/:orderId/confirm", async (req, res, next) => {
  try {
    const { page, owned, blocked } = req.orderAccess;
    if (!owned) return res.status(403).json({ message: "Only the Page owner can confirm orders." });
    const reply = typeof req.body?.reply === "string" ? req.body.reply.trim() : "";
    if (!reply || reply.length > 600) return res.status(400).json({ message: "Enter a confirmation message." });
    const order = await PageOrder.findOneAndUpdate({
      _id: req.params.orderId, page: page._id, customer: { $nin: [...blocked] },
      reply: { $exists: false },
    }, { $set: { reply } });
    if (!order) return res.status(409).json({ message: "This order is unavailable or already confirmed. Refresh the orders." });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
