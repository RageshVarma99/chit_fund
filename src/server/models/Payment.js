import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  groupId: String,
  clientId: String,
  memberId: String, // group.members entry (ticket) this payment belongs to
  month: String,
  year: Number,
  amount: Number,
  paymentDate: String,
  mode: String,
  transactionId: String,
  remark: String,
  receiptNo: { type: String, unique: true, sparse: true },  // REC-2026-0001, assigned by the server
  verifyCode: { type: String, unique: true, sparse: true }, // random code behind the receipt's QR
  createdAt: {
    type: Date,
    default: Date.now
  }
});

export default mongoose.model("Payment", paymentSchema);
