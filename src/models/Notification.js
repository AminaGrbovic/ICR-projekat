import database from "../config/database.js";

const { mongoose } = database;

const notificationSchema = new mongoose.Schema(
  {
    recipient_id: { type: Number, required: true, min: 1, immutable: true },
    recipient_role: { type: String, enum: ["owner", "vet", "admin"], required: true, immutable: true },
    type: {
      type: String,
      enum: [
        "reservation_requested",
        "reservation_confirmed",
        "reservation_cancelled",
        "reservation_reminder_24h",
        "reservation_reminder_1h",
        "examination_recorded",
        "checkup_reminder",
      ],
      required: true,
      immutable: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    description: { type: String, required: true, trim: true, maxlength: 500, immutable: true },
    rezervacija_id: { type: Number, min: 1, immutable: true },
    ljubimac_id: { type: Number, min: 1, immutable: true },
    pregled_id: { type: Number, min: 1, immutable: true },
    event_key: { type: String, required: true, maxlength: 300, immutable: true },
    is_read: { type: Boolean, default: false },
    read_at: Date,
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    autoIndex: false,
    toJSON: {
      transform: (_doc, value) => {
        delete value._id;
        delete value.__v;
        delete value.recipient_id;
        delete value.recipient_role;
        delete value.event_key;
        return value;
      },
    },
  }
);

notificationSchema.index(
  { recipient_role: 1, recipient_id: 1, createdAt: -1 },
  { name: "notifications_recipient_created_at" }
);
notificationSchema.index(
  { recipient_role: 1, recipient_id: 1, is_read: 1, createdAt: -1 },
  { name: "notifications_recipient_unread_created_at" }
);
notificationSchema.index(
  { recipient_role: 1, recipient_id: 1, event_key: 1 },
  { name: "notifications_recipient_event_unique", unique: true }
);

export default mongoose.models.Notification
  || mongoose.model("Notification", notificationSchema, "notifications");
