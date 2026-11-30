import mongoose from "mongoose";

const { Schema } = mongoose;
const user = { type: Schema.Types.ObjectId, ref: "User", required: true };

export const SocialPage = mongoose.model("SocialPage", new Schema({
  owner: user,
  name: { type: String, required: true, maxlength: 80 },
  description: { type: String, default: "", maxlength: 240 },
  acceptsOrders: { type: Boolean, default: false },
}, { timestamps: true }));

export const SocialLink = mongoose.model("SocialLink", new Schema({
  _id: String,
  actor: user,
  target: { type: Schema.Types.ObjectId, required: true },
  kind: { type: String, enum: ["follow", "join"], required: true },
}, { timestamps: true }).index({ kind: 1, target: 1, createdAt: -1 }));

const postMediaSchema = new Schema({
  url: { type: String, required: true },
  kind: { type: String, enum: ["image", "video"], required: true },
}, { _id: false });

export const SocialPost = mongoose.model("SocialPost", new Schema({
  author: user,
  page: { type: Schema.Types.ObjectId, ref: "SocialPage" },
  text: { type: String, default: "", maxlength: 1200 },
  taggedPeople: [{ type: Schema.Types.ObjectId, ref: "User" }],
  location: { type: String, default: "", maxlength: 100 },
  activity: { type: String, default: "", maxlength: 80 },
  media: {
    type: postMediaSchema,
    default: undefined,
  },
  mediaItems: { type: [postMediaSchema], default: undefined },
}, { timestamps: true }));

export const SocialInvite = mongoose.model("SocialInvite", new Schema({
  _id: String,
  page: { type: Schema.Types.ObjectId, ref: "SocialPage", required: true },
  sender: user,
  recipient: user,
}, { timestamps: true }).index({ recipient: 1, createdAt: -1 }));