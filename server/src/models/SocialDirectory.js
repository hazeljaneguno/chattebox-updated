
import mongoose from "mongoose";

const { Schema } = mongoose;

const userRef = {
  type: Schema.Types.ObjectId,
  ref: "User",
  required: true,
};

const mediaSchema = new Schema(
  {
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    kind: {
      type: String,
      enum: ["image", "video"],
      required: true,
    },
  },
  { _id: false }
);

// FACEBOOK-STYLE PAGES
const socialPageSchema = new Schema(
  {
    owner: userRef,
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      default: "",
      maxlength: 240,
    },
    acceptsOrders: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

socialPageSchema.index({ owner: 1, createdAt: -1 });

// FOLLOWERS AND PAGE MEMBERS
const socialLinkSchema = new Schema(
  {
    _id: { type: String },
    actor: userRef,
    target: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    kind: {
      type: String,
      enum: ["follow", "join"],
      required: true,
    },
  },
  { timestamps: true }
);

socialLinkSchema.index({ kind: 1, target: 1, createdAt: -1 });
socialLinkSchema.index({ actor: 1, kind: 1, createdAt: -1 });

socialLinkSchema.index(
  { actor: 1, target: 1, kind: 1 },
  { unique: true, name: "unique_social_relationship" }
);

// FACEBOOK-STYLE POSTS
const socialPostSchema = new Schema(
  {
    author: userRef,

    page: {
      type: Schema.Types.ObjectId,
      ref: "SocialPage",
      default: null,
    },

    text: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1200,
    },

    taggedPeople: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
      validate: {
        validator: (people) => people.length <= 10,
        message: "A post can tag up to 10 people.",
      },
    },

    location: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },

    activity: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },

    // Single media compatibility
    media: {
      type: mediaSchema,
      default: undefined,
    },

    // Multiple photos or one video
    mediaItems: {
      type: [mediaSchema],
      default: undefined,
      validate: {
        validator(items) {
          if (!items || items.length === 0) return true;
          if (items.length > 10) return false;

          const videos = items.filter(
            (item) => item.kind === "video"
          );

          return videos.length === 0 ||
            (videos.length === 1 && items.length === 1);
        },
        message: "A post can contain up to 10 photos or one video.",
      },
    },
  },
  { timestamps: true }
);

socialPostSchema.index({ author: 1, createdAt: -1 });
socialPostSchema.index({ page: 1, createdAt: -1 });
socialPostSchema.index({ createdAt: -1 });

// PAGE INVITATIONS
const socialInviteSchema = new Schema(
  {
    _id: { type: String },

    page: {
      type: Schema.Types.ObjectId,
      ref: "SocialPage",
      required: true,
    },

    sender: userRef,
    recipient: userRef,
  },
  { timestamps: true }
);

socialInviteSchema.index({ recipient: 1, createdAt: -1 });
socialInviteSchema.index({ page: 1, recipient: 1 });

// EXPORT MODELS
export const SocialPage =
  mongoose.models.SocialPage ||
  mongoose.model("SocialPage", socialPageSchema);

export const SocialLink =
  mongoose.models.SocialLink ||
  mongoose.model("SocialLink", socialLinkSchema);

export const SocialPost =
  mongoose.models.SocialPost ||
  mongoose.model("SocialPost", socialPostSchema);

export const SocialInvite =
  mongoose.models.SocialInvite ||
  mongoose.model("SocialInvite", socialInviteSchema);
