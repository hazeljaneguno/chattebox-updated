
import { registerGroupMessageHandlers } from "./groupMessageHandlers.js";
import { registerGroupMessageEdit } from "./groupMessageEdit.js";
import { registerGroupMessageDelete } from "./groupMessageDelete.js";
import { registerGroupAttachmentHandlers } from "./groupAttachmentHandlers.js";

import { registerPrivateMessageHandlers } from "./privateMessageHandlers.js";
import { registerPrivateMessageEdit } from "./privateMessageEdit.js";
import { registerPrivateMessageDelete } from "./privateMessageDelete.js";

import { registerCallHandlers } from "./callHandlers.js";
import { registerPresenceHandlers } from "./presenceHandlers.js";
import { registerGroupCallHandlers } from "./groupCallHandlers.js";

import { registerMessageReceiptHandlers } from "./messageReceiptHandlers.js";
import { registerTypingHandlers } from "./typingHandlers.js";

export function registerSocketHandlers(io) {
  io.on("connection", (socket) => {
    // =====================================
    // AUTHENTICATION
    // =====================================

    if (!socket.user?.id) {
      console.warn("Unauthenticated socket disconnected:", socket.id);
      socket.disconnect(true);
      return;
    }

    const userId = String(socket.user.id);

    // Join personal room for private messages and notifications
    socket.join(`user:${userId}`);

    // =====================================
    // TYPING INDICATORS
    // =====================================

    registerTypingHandlers(io, socket);

    // =====================================
    // PRESENCE
    // =====================================

    registerPresenceHandlers(io, socket);

    // =====================================
    // PRIVATE CALLS
    // =====================================

    registerCallHandlers(io, socket);

    // =====================================
    // GROUP CALLS
    // =====================================

    registerGroupCallHandlers(io, socket);

    // =====================================
    // PRIVATE MESSAGES
    // =====================================

    registerPrivateMessageHandlers(io, socket);
    registerPrivateMessageEdit(io, socket);
    registerPrivateMessageDelete(io, socket);

    // =====================================
    // GROUP MESSAGES
    // =====================================

    registerGroupMessageHandlers(io, socket);
    registerGroupMessageEdit(io, socket);
    registerGroupMessageDelete(io, socket);
    registerGroupAttachmentHandlers(io, socket);

    // =====================================
    // MESSAGE RECEIPTS
    // =====================================

    registerMessageReceiptHandlers(io, socket);

    // =====================================
    // DISCONNECT
    // =====================================

    socket.on("disconnect", (reason) => {
      console.log(
        "User disconnected:",
        userId,
        socket.id,
        reason
      );
    });
  });
}
