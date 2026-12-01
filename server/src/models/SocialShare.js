import mongoose from "mongoose";

const { Schema } = mongoose;

const socialShareSchema = new Schema({
  post: {
    type: Schema.Types.ObjectId,
    ref: "SocialPost",
    required: true,
    index: true,
  },
  sharedBy: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  caption: {
    type: String,
    default: "",
    trim: true,
    maxlength: 1200,
  },
}, { timestamps: true });

// One active feed share per person and original post.
socialShareSchema.index(
  { post: 1, sharedBy: 1 },
  { unique: true, name: "unique_social_post_share" }
);
socialShareSchema.index({ sharedBy: 1, createdAt: -1 });

export const SocialShare =
  mongoose.models.SocialShare ||
  mongoose.model("SocialShare", socialShareSchema);

export default SocialShare;
