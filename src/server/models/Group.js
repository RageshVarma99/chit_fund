import mongoose from "mongoose";

const groupSchema = new mongoose.Schema({
  groupNumber: { type: String, unique: true, sparse: true },
  name: String,
  monthlyAmount: Number,
  durationMonths: Number,
  startMonth: String,
  startYear: Number,
  // One entry per ticket (seat) in the group. The same client may hold several
  // tickets, so payments reference the entry's _id rather than the client.
  members: [{
    clientId: String,
    ticketNo: { type: String, default: "" },
  }],
  memberIds: [String], // kept in sync with members (client ids, in order) for older clients
  adminFeeAmount: { type: Number, default: 0 },
  psoNo: String,
  commNo: String,
  clientDocs: [{
    clientId: String,
    memberId: String,
    name: String,
    filename: String,
    uploadedAt: { type: Date, default: Date.now },
  }],
  groupDocs: [{
    name: String,
    filename: String,
    uploadedAt: { type: Date, default: Date.now },
  }],
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("Group", groupSchema);