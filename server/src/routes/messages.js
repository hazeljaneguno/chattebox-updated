import { Router } from "express";
import { loadReceiptReaders, messageReceipts } from "../utils/messageReceipts.js";
import mongoose from "mongoose";
import Call from "../models/Call.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

export function conversationKey(userA, userB) {
  return [String(userA), String(userB)].sort().join(":");
}
// Read only calls between the authenticated user and the selected peer.
router.get("/:userId/calls", requireAuth, async (req, res, next) => {
  try {
    const me = req.user._id;
    const peer = req.params.userId;
    if (!mongoose.isValidObjectId(peer) || String(me) === peer)
      return res.status(400).json({ message: "Invalid conversation." });
    const conversation = await Conversation.findOne({ conversationKey: conversationKey(me, peer) });
    if (["blocked", "rejected"].includes(conversation?.status))
      return res.status(403).json({ message: "Conversation unavailable." });
    const calls = await Call.find({ $or: [{ caller: me, receiver: peer }, { caller: peer, receiver: me }] })
      .select("_id callId caller receiver callType status startedAt answeredAt endedAt expiresAt createdAt duration")
      .sort({ createdAt: -1, _id: -1 }).limit(500).lean();
    res.set("Cache-Control", "no-store");
    res.json({ calls: calls.map(c => ({
      id: `private-call-${c._id}`, callId: c.callId || String(c._id), type: "call",
      senderId: String(c.caller), recipientId: String(c.receiver), callType: c.callType,
      status: c.status === "ringing" && c.expiresAt && new Date(c.expiresAt) <= new Date() ? "missed" : c.status,
      startedAt: c.startedAt, answeredAt: c.answeredAt, endedAt: c.endedAt,
      createdAt: c.createdAt, duration: c.duration,
    })) });
  } catch (error) { next(error); }
});

router.get("/:userId", requireAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) 
      return res.status(400).json({ 
      message: "Invalid user ID." 
    });
  
    if (String(req.user._id) === userId) 
      return res.status(400).json({
      message: "You cannot start a conversation with yourself." 
    });
    const otherUser = await User.findById(userId).select("_id");
    if (!otherUser)
      return res.status(404).json({ 
      message: "User not found."
    });

    const key = conversationKey(req.user._id, otherUser._id);
    const conversation = await Conversation.findOne({
  conversationKey: key,
});

// Do not allow access to a rejected conversation.
if (conversation?.status === "rejected") {
  return res.status(403).json({
    message: "This message request was rejected.",
  });
}
if (conversation?.status === "blocked") {
  return res.status(403).json({
    message: "You cannot send messages in this conversation.",
  });
}
    const messages = await Message.find({ 
      conversationKey: key, 
      deletedFor: { $ne: req.user._id }, 
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(500)
      .populate("sender", "_id username profilePicture")
      .populate({
        path: "replyTo",
        select: "_id text sender attachment isDeleted",
        populate: {
        path: "sender",
        select: "_id username",
      },
    })
      .populate("reactions.user", "_id username")
    .lean();

    const receiptReaders = await loadReceiptReaders(messages);
    res.json({
      messages: messages.reverse().map((message) => ({
        id: message._id.toString(),

        senderId: message.sender?._id?.toString(),
        senderName: message.sender?.username || "User",
        senderProfilePicture: message.sender?.profilePicture || "",

        recipientId: message.recipient.toString(),

        type: message.type || "text",
        text: message.text || "",
        attachment: message.attachment?.url 
          ? message.attachment 
          : null,

        createdAt: message.createdAt,
        updatedAt: message.updatedAt,
        ...messageReceipts(message, receiptReaders),

        edited: Boolean(
  message.updatedAt &&
  message.createdAt &&
  message.updatedAt.getTime() !== message.createdAt.getTime()
),

        isDeleted: Boolean(message.isDeleted),
        deletedBy: message.deletedBy ? String(message.deletedBy) : null,
        deletedAt: message.deletedAt || null,

  replyTo: message.replyTo
    ? {
        id: message.replyTo._id.toString(),
        senderId: message.replyTo.sender?._id?.toString(),
        senderName: message.replyTo.sender?.username || "User",

        text: message.replyTo.text || "",
        attachment: message.replyTo.isDeleted ? null
        : message.replyTo.attachment?.url 
          ? message.replyTo.attachment : null,
        
          isDeleted: Boolean(message.replyTo.isDeleted),
      }
    : null,
    reactions: message.isDeleted
  ? []
  : (message.reactions ?? [])
      .filter((reaction) => reaction.user?._id)
      .map((reaction) => ({
        userId: String(reaction.user._id),
        username: reaction.user.username || "User",
        emoji: reaction.emoji,
      })),
})),
    });
  } catch (error) {
    console.error("Load messages error:", error);

    return res.status(500).json({
      message: "Could not load messages.",
    });
  }
});

export default router;