
import mongoose from "mongoose";
import Message from "../models/Message.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import { sendPushNotification } from "../utils/sendPushNotification.js";

// ==========================================
// CREATE PRIVATE CONVERSATION KEY
// ==========================================
function createConversationKey(userA, userB) {
  return [userA.toString(), userB.toString()]
    .sort()
    .join(":");
}
const CLIENT_MESSAGE_ID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function populatePrivateMessage(savedMessage) {
  await savedMessage.populate([
    {
      path: "sender",
      select: "_id username profilePicture",
    },
    {
      path: "replyTo",
      select: "_id text sender attachment",
      populate: {
        path: "sender",
        select: "_id username profilePicture",
      },
    },
  ]);

  return savedMessage;
}

function formatPrivateMessage(savedMessage, recipient) {
  return {
    id: savedMessage._id.toString(),

    senderId: savedMessage.sender._id.toString(),

    senderName:
      savedMessage.sender.username || "User",

    recipientId: recipient._id.toString(),
    recipientName: recipient.username,

    text: savedMessage.text,

    senderProfilePicture:
      savedMessage.sender?.profilePicture || "",

    attachment: savedMessage.attachment?.url
      ? savedMessage.attachment
      : null,

    createdAt: savedMessage.createdAt,
    updatedAt: savedMessage.updatedAt,

    replyTo: savedMessage.replyTo
      ? {
          id: savedMessage.replyTo._id.toString(),

          senderId:
            savedMessage.replyTo.sender?._id?.toString(),

          senderName:
            savedMessage.replyTo.sender?.username || "User",

          senderProfilePicture:
            savedMessage.replyTo.sender?.profilePicture || "",

          text: savedMessage.replyTo.text,

          attachment:
            savedMessage.replyTo.attachment?.url
              ? savedMessage.replyTo.attachment
              : null,
        }
      : null,
  };
}
export function registerPrivateMessageHandlers(io, socket) {
  const userId = socket.user.id;

  socket.on("message:send", async (payload, callback) => {
    try {
      const {
        recipientId,
        text,
        attachment,
        replyTo,
        clientMessageId,
      } = payload || {};

      // ==========================================
      // VALIDATE RECIPIENT
      // ==========================================
      if (!mongoose.isValidObjectId(recipientId)) {
        return callback?.({
          ok: false,
          message: "Invalid recipient.",
        });
      }
if (
  clientMessageId !== undefined &&
  (
    typeof clientMessageId !== "string" ||
    !CLIENT_MESSAGE_ID_REGEX.test(clientMessageId)
  )
) {
  return callback?.({
    ok: false,
    message: "Invalid client message ID.",
  });
}
      if (recipientId.toString() === userId.toString()) {
        return callback?.({
          ok: false,
          message: "You cannot send a private message to yourself.",
        });
      }

      // ==========================================
      // VALIDATE MESSAGE
      // ==========================================
      const cleanText =
        typeof text === "string" ? text.trim() : "";

      const validAttachment =
        attachment &&
        typeof attachment.url === "string" &&
        attachment.url.startsWith("/uploads/") &&
        typeof attachment.originalName === "string" &&
        typeof attachment.mimeType === "string" &&
        Number.isFinite(attachment.size) &&
        attachment.size >= 0;

      if (
        (!cleanText && !validAttachment) ||
        cleanText.length > 4000
      ) {
        return callback?.({
          ok: false,
          message:
            "Send a message or attach a file. Messages must be at most 4000 characters.",
        });
      }

      // ==========================================
      // FIND SENDER
      // ==========================================
      const sender = await User.findById(userId)
        .select("_id username");

      if (!sender) {
        return callback?.({
          ok: false,
          message: "Sender not found.",
        });
      }

      // ==========================================
      // FIND RECIPIENT
      // ==========================================
      const recipient = await User.findById(recipientId)
        .select("_id username fcmTokens");

      if (!recipient) {
        return callback?.({
          ok: false,
          message: "Recipient not found.",
        });
      }

      // ==========================================
      // FIND OR CREATE CONVERSATION
      // ==========================================
      const key = createConversationKey(
        sender._id,
        recipient._id
      );

      let conversation = await Conversation.findOne({
        conversationKey: key,
      });

      if (!conversation) {
        const existingMessage = await Message.exists({
          conversationKey: key,
        });

        try {
          conversation = await Conversation.create({
            conversationKey: key,
            participants: [sender._id, recipient._id],
            requestedBy: sender._id,
            status: existingMessage ? "accepted" : "pending",
            acceptedAt: existingMessage ? new Date() : null,
          });
        } catch (error) {
          if (error.code !== 11000) {
            throw error;
          }

          conversation = await Conversation.findOne({
            conversationKey: key,
          });
        }
      }

      if (!conversation) {
        throw new Error(
          "Could not create or load conversation."
        );
      }

      // ==========================================
      // CHECK CONVERSATION PERMISSIONS
      // ==========================================

      if (conversation.status === "blocked") {
        return callback?.({
          ok: false,
          message: "You cannot send messages in this conversation.",
        });
      }

      if (conversation.status === "rejected") {
        return callback?.({
          ok: false,
          message: "This message request was rejected.",
        });
      }
      // ==========================================
// IDEMPOTENCY CHECK
// ==========================================
if (clientMessageId) {
  const existingMessage = await Message.findOne({
    sender: sender._id,
    conversationKey: key,
    clientMessageId,
  });

  if (existingMessage) {
    await populatePrivateMessage(existingMessage);

    return callback?.({
      ok: true,
      message: formatPrivateMessage(
        existingMessage,
        recipient
      ),
    });
  }
}

      // ==========================================
      // CHECK PENDING MESSAGE REQUEST
      // ==========================================
      if (conversation.status === "pending") {
        const isRequestSender =
          String(conversation.requestedBy) ===
          String(sender._id);

        if (!isRequestSender) {
          return callback?.({
            ok: false,
            message:
              "This message request is waiting for the recipient to accept.",
          });
        }

        const existingRequestMessage = await Message.exists({
          conversationKey: key,
        });

        if (existingRequestMessage) {
          return callback?.({
            ok: false,
            message:
              "Your message request is waiting for the recipient to accept.",
          });
        }
      }

      if (
        !["pending", "accepted"].includes(conversation.status)
      ) {
        return callback?.({
          ok: false,
          message: "This conversation is not available.",
        });
      }

      // ==========================================
      // VALIDATE REPLY
      // ==========================================
      let originalMessage = null;

      if (replyTo) {
        if (!mongoose.isValidObjectId(replyTo)) {
          return callback?.({
            ok: false,
            message: "Invalid reply message.",
          });
        }

        originalMessage = await Message.findOne({
          _id: replyTo,
          conversationKey: key,
        }).select("_id");

        if (!originalMessage) {
          return callback?.({
            ok: false,
            message:
              "Original message not found in this conversation.",
          });
        }
      }

      // ==========================================
      // SAVE PRIVATE MESSAGE
      // ==========================================
      const savedMessage = await Message.create({
        conversationKey: key,
        sender: sender._id,
        recipient: recipient._id,
        replyTo: originalMessage?._id || null,
        text: cleanText,

        ...(validAttachment && {
          attachment: {
            url: attachment.url,
            originalName: attachment.originalName,
            mimeType: attachment.mimeType,
            size: attachment.size,
            photoBatchId:
              attachment.mimeType.startsWith("image/") &&
              typeof attachment.photoBatchId === "string" &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attachment.photoBatchId)
                ? attachment.photoBatchId
                : undefined,
          },
        }),
      });
// ==========================================
// SAVE PRIVATE MESSAGE
// ==========================================
let savedMessage;
let wasDuplicate = false;

const messageData = {
  conversationKey: key,
  sender: sender._id,
  recipient: recipient._id,
  replyTo: originalMessage?._id || null,
  text: cleanText,

  ...(clientMessageId && { clientMessageId }),

  ...(validAttachment && {
    attachment: {
      url: attachment.url,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      size: attachment.size,
      photoBatchId:
        attachment.mimeType.startsWith("image/") &&
        typeof attachment.photoBatchId === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          attachment.photoBatchId
        )
          ? attachment.photoBatchId
          : undefined,
    },
  }),
};

try {
  savedMessage = await Message.create(messageData);
} catch (error) {
  // Another simultaneous request may have saved this ID first.
  if (error.code !== 11000 || !clientMessageId) {
    throw error;
  }

  savedMessage = await Message.findOne({
    sender: sender._id,
    conversationKey: key,
    clientMessageId,
  });

  if (!savedMessage) {
    throw error;
  }

  wasDuplicate = true;
}

// ==========================================
// POPULATE MESSAGE
// ==========================================
await populatePrivateMessage(savedMessage);

// ==========================================
// FORMAT MESSAGE FOR FRONTEND
// ==========================================
const message = formatPrivateMessage(
  savedMessage,
  recipient
);

// A duplicate retry receives the original acknowledgement.
// Do not broadcast or send another push notification.
if (wasDuplicate) {
  return callback?.({
    ok: true,
    message,
  });
}

      // ==========================================
      // EMIT MESSAGE TO BOTH PARTICIPANTS
      // ==========================================

      // Sender receives the message on their devices.
      io.to(`user:${sender._id.toString()}`).emit(
        "message:new",
        message
      );

      // Recipient receives the message on their devices.
      io.to(`user:${recipient._id.toString()}`).emit(
        "message:new",
        message
      );

      // ==========================================
      // SEND FIREBASE PUSH NOTIFICATION
      // ==========================================

      // This runs AFTER the message is saved.
      // The sender is never included as a recipient.
      // Push delivery does not block message acknowledgment.

      const isPendingRequest =
        conversation.status === "pending";

      const notificationBody = cleanText
        ? cleanText.slice(0, 120)
        : "Sent you an attachment";

      void sendPushNotification(recipient, {
        title: isPendingRequest
          ? `New message request from ${sender.username}`
          : `New message from ${sender.username}`,

        body: notificationBody,

        data: {
          type: isPendingRequest
            ? "message_request"
            : "private_message",

          senderId: sender._id.toString(),

          conversationId: key,

          messageId: savedMessage._id.toString(),
        },
      })
        .then((result) => {
          console.log("Private push result:", {
            recipientId: recipient._id.toString(),
            ...result,
          });

          if (!result.success) {
            console.warn(
              "Private push was not delivered:",
              result.reason || "No successful device deliveries"
            );
          }
        })
        .catch((error) => {
          console.error(
            "Private push notification error:",
            error
          );
        });

      // ==========================================
      // ACKNOWLEDGE SUCCESS
      // ==========================================
      return callback?.({
        ok: true,
        message,
      });

    } catch (error) {
      console.error("Private message error:", error);

      return callback?.({
        ok: false,
        message: "Unable to send private message.",
      });
    }
  });
    socket.on("message:reaction:set", async (payload, callback) => {
    const reply = typeof callback === "function" ? callback : () => {};

    // Group reactions need their own handler.
    if (payload?.isGroup === true) return;

    const { messageId, emoji } = payload ?? {};
    const cleanEmoji = typeof emoji === "string" ? emoji.trim() : null;

    if (
      !mongoose.isValidObjectId(messageId) ||
      (emoji !== null && (!cleanEmoji || cleanEmoji.length > 32))
    ) {
      return reply({ ok: false, message: "Invalid reaction." });
    }

    try {
      const reactorId = new mongoose.Types.ObjectId(userId);
      const filter = {
        _id: messageId,
        isGroup: { $ne: true },
        isDeleted: { $ne: true },
        deletedFor: { $ne: reactorId },
        $or: [{ sender: reactorId }, { recipient: reactorId }],
      };

      const message = await Message.findOne(filter)
        .select("sender recipient conversationKey")
        .lean();

      if (!message?.recipient) {
        return reply({ ok: false, message: "Message unavailable." });
      }

      const conversation = await Conversation.findOne({
        conversationKey: message.conversationKey,
      }).select("status").lean();

      if (["blocked", "rejected"].includes(conversation?.status)) {
        return reply({ ok: false, message: "Conversation unavailable." });
      }

      const updated = await Message.findOneAndUpdate(
        filter,
        [{
          $set: {
            reactions: {
              $concatArrays: [
                {
                  $filter: {
                    input: { $ifNull: ["$reactions", []] },
                    as: "reaction",
                    cond: { $ne: ["$$reaction.user", reactorId] },
                  },
                },
                {
                  $literal: cleanEmoji
                    ? [{ user: reactorId, emoji: cleanEmoji, createdAt: new Date() }]
                    : [],
                },
              ],
            },
          },
        }],
        { new: true, timestamps: false }
      )
        .select("reactions")
        .populate("reactions.user", "_id username")
        .lean();

      if (!updated) {
        return reply({ ok: false, message: "Message unavailable." });
      }

      const update = {
        messageId: String(message._id),
        isGroup: false,
        reactions: updated.reactions
          .filter(({ user }) => user?._id)
          .map(({ user, emoji }) => ({
            userId: String(user._id),
            username: user.username || "User",
            emoji,
          })),
      };

      io.to(`user:${message.sender}`)
        .to(`user:${message.recipient}`)
        .emit("message:reaction:updated", update);

      return reply({ ok: true });
    } catch (error) {
      console.error("Private message reaction error:", error);
      return reply({ ok: false, message: "Could not save the reaction." });
    }
  });
}
