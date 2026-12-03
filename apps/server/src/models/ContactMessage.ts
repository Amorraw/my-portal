// Mongoose schema for messages submitted through the public Contact page
import mongoose, { Schema, Document } from "mongoose";

export type ContactMessageStatus = "new" | "read" | "replied";

export interface IContactMessage extends Document {
  name: string;
  email: string;
  message: string;
  /** Optional subject the visitor typed. Older messages (and blanks) have none; the
   *  admin inbox then shows the start of the message instead. */
  title?: string;
  status: ContactMessageStatus;
  /** Submitter's IP, kept only for abuse triage — never shown to other users. */
  ip?: string;
  createdAt: Date;
}

const contactMessageSchema = new Schema<IContactMessage>({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 320 },
  message: { type: String, required: true, trim: true, maxlength: 5000 },
  title: { type: String, trim: true, maxlength: 150 },
  status: { type: String, enum: ["new", "read", "replied"], default: "new" },
  ip: String,
  createdAt: { type: Date, default: Date.now },
});

export const ContactMessage = mongoose.model<IContactMessage>("ContactMessage", contactMessageSchema);
