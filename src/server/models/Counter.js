import mongoose from "mongoose";

// Running sequence numbers, e.g. { _id: "receipt-2026", seq: 125 }.
const counterSchema = new mongoose.Schema({
  _id: String,
  seq: { type: Number, default: 0 },
});

export default mongoose.model("Counter", counterSchema);
