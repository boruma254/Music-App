const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

const MOODS = ["Focused", "Calm", "Happy", "Energised", "Low"];
const PLACES = ["Home", "Work", "Commute", "Gym", "Outside"];

// A title the user gave one day of their listening. `date` is the calendar
// day in the user's time zone, e.g. "2026-12-07".
const journalDaySchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    title: { type: String, default: "", maxlength: 120 },
  },
  { timestamps: true },
);

journalDaySchema.index({ userId: 1, date: 1 }, { unique: true });

// What the user wrote about one listening session. Sessions are worked out
// from listening history on the fly, so a note is tied to the time of the
// session's first play, which stays inside the session as more plays sync.
const journalNoteSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    startedAt: { type: Date, required: true },
    note: { type: String, default: "", maxlength: 2000 },
    mood: { type: String, enum: ["", ...MOODS], default: "" },
    place: { type: String, enum: ["", ...PLACES], default: "" },
  },
  { timestamps: true },
);

journalNoteSchema.index({ userId: 1, startedAt: 1 }, { unique: true });

module.exports = {
  MOODS,
  PLACES,
  JournalDay: mongoose.model("JournalDay", journalDaySchema),
  JournalNote: mongoose.model("JournalNote", journalNoteSchema),
};
