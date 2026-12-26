import mongoose from "mongoose";

const clientSchema = new mongoose.Schema({
  clientCode: String,
  name: String,       // full name (first + last), used for display and search
  firstName: String,  // printed on receipts
  lastName: String,
  phones: [String],
  email: String,
  address: String,
  notes: String,
  createdAt: {
    type: Date,
    default: Date.now
  }
});

export default mongoose.model("Client", clientSchema);