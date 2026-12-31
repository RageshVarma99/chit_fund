// server/index.js

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

import Client from "./models/Client.js";
import Group from "./models/Group.js";
import Payment from "./models/Payment.js";
import Installment from "./models/Installment.js";
import User from "./models/User.js";
import Counter from "./models/Counter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/chitfund";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;
// Older uploads were written to this folder. New uploads go to MongoDB
// (GridFS), because the server's disk on hosts like Render is wiped on every
// restart and redeploy. The folder is still served so old local files open.
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const MAX_UPLOAD_MB = 20;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  defParamCharset: "utf8", // browsers send file names as UTF-8 (Tamil names etc.)
});

const SUPER_ADMIN = { username: "aknith", password: "adminaknith", displayName: "Aknith" };
const isSuperAdminLogin = (username, password) =>
  username === SUPER_ADMIN.username && password === SUPER_ADMIN.password;

// Deleting a document needs the super admin's username and password,
// whoever is logged in.
function requireSuperAdmin(req, res) {
  const { adminUsername, adminPassword } = req.body || {};
  if (isSuperAdminLogin(String(adminUsername || "").trim(), adminPassword)) return true;
  res.status(403).json({ error: "Incorrect super admin username or password." });
  return false;
}

const fileBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "uploads" });

// Store multer's in-memory files in MongoDB and return the document entries.
async function storeFiles(files) {
  const docs = [];
  for (const f of files || []) {
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(f.originalname)}`;
    const stream = fileBucket().openUploadStream(filename, {
      metadata: { originalName: f.originalname, contentType: f.mimetype },
    });
    await pipeline(Readable.from(f.buffer), stream);
    docs.push({ name: f.originalname, filename, uploadedAt: new Date() });
  }
  return docs;
}

async function removeStoredFile(filename) {
  if (!filename) return;
  const bucket = fileBucket();
  for (const f of await bucket.find({ filename }).toArray()) await bucket.delete(f._id);
  const filePath = path.join(uploadsDir, path.basename(filename));
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

const app = express();

// Middleware
app.use(cors({
  origin: CLIENT_ORIGIN ? CLIENT_ORIGIN.split(",").map((origin) => origin.trim()) : true,
}));
app.use(express.json());
app.get("/uploads/:filename", async (req, res, next) => {
  try {
    const bucket = fileBucket();
    const file = await bucket.find({ filename: req.params.filename }).limit(1).next();
    if (!file) return next();
    const name = file.metadata?.originalName || file.filename;
    res.set({
      "Content-Type": file.metadata?.contentType || "application/octet-stream",
      "Content-Length": String(file.length),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
    });
    bucket.openDownloadStream(file._id).on("error", next).pipe(res);
  } catch (err) {
    next(err);
  }
});
app.use("/uploads", express.static(uploadsDir));
app.use("/uploads", (req, res) => {
  res.status(404).type("html").send(
    `<!doctype html><meta charset="utf-8"><title>File not found</title>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 20px;color:#333">
<h2>This file is no longer available</h2>
<p>It was uploaded before documents were saved in the database, and the server lost it during a restart.
Please delete this document in Aknith Chits and upload it again.</p></body>`
  );
});

// MongoDB Connection
mongoose.connect(MONGODB_URI)
.then(async () => {
  console.log("MongoDB Connected");
  try {
    await migrateToTicketMembers();
  } catch (err) {
    console.error("Ticket migration failed:", err);
  }
  try {
    await assignMissingReceipts();
  } catch (err) {
    console.error("Receipt number migration failed:", err);
  }
})
.catch((err) => console.log(err));

// One-time, idempotent upgrade of older data: groups used to store only
// memberIds (client ids), and payments / documents / winners pointed at the
// client. Each group now has one members entry per ticket, and those records
// point at the entry so the same client can hold several tickets.
async function migrateToTicketMembers() {
  const stats = { groups: 0, docs: 0, payments: 0, winners: 0 };
  const groups = await Group.find();
  for (const g of groups) {
    let changed = false;
    if ((!g.members || g.members.length === 0) && (g.memberIds || []).length > 0) {
      g.members = g.memberIds.map((clientId) => ({ clientId, ticketNo: "" }));
      stats.groups++;
      changed = true;
    }
    for (const d of g.clientDocs || []) {
      if (!d.memberId) {
        const m = g.members.find((x) => x.clientId === d.clientId);
        if (m) { d.memberId = String(m._id); stats.docs++; changed = true; }
      }
    }
    if (changed) await g.save();
  }
  const firstTicket = (groupId, clientId) => {
    const g = groups.find((x) => String(x._id) === String(groupId));
    const m = g?.members.find((x) => x.clientId === clientId);
    return m ? String(m._id) : null;
  };
  const missing = (field) => ({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: "" }] });
  for (const p of await Payment.find(missing("memberId"))) {
    const memberId = firstTicket(p.groupId, p.clientId);
    if (memberId) { p.memberId = memberId; await p.save(); stats.payments++; }
  }
  for (const i of await Installment.find({ ...missing("winnerMemberId"), winnerId: { $nin: [null, "", "__none__"] } })) {
    const memberId = firstTicket(i.groupId, i.winnerId);
    if (memberId) { i.winnerMemberId = memberId; await i.save(); stats.winners++; }
  }
  if (Object.values(stats).some(Boolean)) console.log("Ticket migration:", stats);
}

// ----------------------
// RECEIPT NUMBERS & VERIFICATION CODES
// ----------------------

// Receipt numbers run per year of the payment date: REC-2026-0001, REC-2026-0002...
function receiptYear(payment) {
  const m = /^(\d{4})-\d{2}-\d{2}/.exec(payment.paymentDate || "");
  if (m) return Number(m[1]);
  const when = payment.createdAt ? new Date(payment.createdAt) : new Date();
  return Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(when));
}

async function nextReceiptNo(year) {
  const bump = () => Counter.findOneAndUpdate(
    { _id: `receipt-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  let counter;
  try {
    counter = await bump();
  } catch (err) {
    if (err.code !== 11000) throw err;
    counter = await bump(); // two first receipts of a year raced to create the counter
  }
  return `REC-${year}-${String(counter.seq).padStart(4, "0")}`;
}

// 12 random characters from an alphabet without look-alikes (no 0/O, 1/I),
// shown as XXXX-XXXX-XXXX.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const formatCode = (s) => `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
function makeVerifyCode() {
  let s = "";
  for (const b of crypto.randomBytes(12)) s += CODE_ALPHABET[b & 31];
  return formatCode(s);
}
function normalizeCode(code) {
  const s = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 12 ? formatCode(s) : null;
}

async function assignReceipt(payment) {
  if (!payment.receiptNo) payment.receiptNo = await nextReceiptNo(receiptYear(payment));
  if (!payment.verifyCode) payment.verifyCode = makeVerifyCode();
}

// Payments saved before receipt numbers existed get them in payment-date order.
async function assignMissingReceipts() {
  const blank = { $in: [null, ""] };
  const missing = await Payment.find({ $or: [{ receiptNo: blank }, { verifyCode: blank }] });
  if (missing.length === 0) return;
  missing.sort((a, b) =>
    String(a.paymentDate || "").localeCompare(String(b.paymentDate || "")) ||
    new Date(a.createdAt) - new Date(b.createdAt)
  );
  for (const p of missing) {
    await assignReceipt(p);
    await p.save();
  }
  console.log(`Receipt numbers assigned to ${missing.length} older payment(s).`);
}

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

// ----------------------
// AUTH & USER ROUTES
// ----------------------

app.post("/auth/login", async (req, res) => {
  const { username, password } = req.body;
  if (isSuperAdminLogin(username, password)) {
    return res.json({ _id: "superadmin", username: SUPER_ADMIN.username, displayName: SUPER_ADMIN.displayName, role: "superadmin" });
  }
  try {
    const user = await User.findOne({ username, password });
    if (!user) return res.status(401).json({ error: "Invalid username or password" });
    res.json({ ...user.toObject(), role: "operator" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/users", async (req, res) => {
  try { res.json(await User.find()); } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post("/users", async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.json(user);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put("/users/:id", async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    res.json(user);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete("/users/:id", async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ----------------------
// CLIENT ROUTES
// ----------------------

// Create Client
app.post("/clients", async (req, res) => {
  try {
    console.log("Incoming client:", req.body);
    const client = await Client.create(req.body);
    res.json(client);
  } catch (err) {
    console.error(err); 
    res.status(500).json({ error: err.message });
  }
});

// Get Clients
app.get("/clients", async (req, res) => {
  try {
    const clients = await Client.find();
    res.json(clients);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Client
app.put("/clients/:id", async (req, res) => {
  try {
    const client = await Client.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    res.json(client);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Client
app.delete("/clients/:id", async (req, res) => {
  try {
    await Client.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------
// GROUP ROUTES
// ----------------------

app.post("/groups", async (req, res) => {
  try {
    const group = await Group.create(req.body);
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/groups", async (req, res) => {
  try {
    const groups = await Group.find();
    res.json(groups);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/groups/:id", async (req, res) => {
  try {
    const update = { ...req.body };
    if (update.groupNumber === "") delete update.groupNumber;
    const group = await Group.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/groups/:id", async (req, res) => {
  try {
    await Group.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Replace the group's ticket list (assign, remove, reorder). Existing entries
// (matched by _id) keep their stored client and ticket number, so a page with
// out-of-date data cannot overwrite tickets; those change only through the
// ticket endpoint below. Unknown or missing _ids become new entries.
app.patch("/groups/:id/members", async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ error: "Group not found" });
    let members;
    if (Array.isArray(req.body.members)) {
      const existing = new Map(group.members.map((m) => [String(m._id), m]));
      members = req.body.members.map((m) => {
        const cur = m._id && existing.get(String(m._id));
        return cur
          ? { _id: cur._id, clientId: cur.clientId, ticketNo: cur.ticketNo }
          : { clientId: String(m.clientId), ticketNo: String(m.ticketNo ?? "").trim() };
      });
    } else if (Array.isArray(req.body.memberIds)) {
      // Older page versions send client ids only: reuse existing entries in order.
      const pool = group.members.map((m) => m.toObject());
      members = req.body.memberIds.map((clientId) => {
        const i = pool.findIndex((m) => m.clientId === clientId);
        return i >= 0 ? pool.splice(i, 1)[0] : { clientId, ticketNo: "" };
      });
    } else {
      return res.status(400).json({ error: "members array is required" });
    }
    group.members = members;
    group.memberIds = members.map((m) => m.clientId);
    await group.save();
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Set the ticket number of one entry. Ticket numbers are unique within a group.
app.patch("/groups/:id/members/:memberId", async (req, res) => {
  try {
    const ticketNo = String(req.body.ticketNo ?? "").trim();
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ error: "Group not found" });
    const member = group.members.id(req.params.memberId);
    if (!member) return res.status(404).json({ error: "Ticket entry not found" });
    const taken = ticketNo && group.members.some(
      (m) => String(m._id) !== String(member._id) && (m.ticketNo || "").trim().toLowerCase() === ticketNo.toLowerCase()
    );
    if (taken) return res.status(409).json({ error: `Ticket No "${ticketNo}" is already used in this group.` });
    member.ticketNo = ticketNo;
    await group.save();
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload client documents inside a group
app.post("/groups/:id/client-documents", upload.array("documents"), async (req, res) => {
  try {
    const { clientId, memberId } = req.body;
    const docs = (await storeFiles(req.files)).map((d) => ({ clientId, memberId, ...d }));
    const group = await Group.findByIdAndUpdate(
      req.params.id,
      { $push: { clientDocs: { $each: docs } } },
      { new: true }
    );
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a client document from a group
app.delete("/groups/:id/client-documents/:docId", async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ error: "Group not found" });
    const doc = group.clientDocs.id(req.params.docId);
    if (doc) await removeStoredFile(doc.filename);
    const updated = await Group.findByIdAndUpdate(
      req.params.id,
      { $pull: { clientDocs: { _id: req.params.docId } } },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload group-level reference documents
app.post("/groups/:id/documents", upload.array("documents"), async (req, res) => {
  try {
    const docs = await storeFiles(req.files);
    const group = await Group.findByIdAndUpdate(
      req.params.id,
      { $push: { groupDocs: { $each: docs } } },
      { new: true }
    );
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a group-level document
app.delete("/groups/:id/documents/:docId", async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ error: "Group not found" });
    const doc = group.groupDocs.id(req.params.docId);
    if (doc) await removeStoredFile(doc.filename);
    const updated = await Group.findByIdAndUpdate(
      req.params.id,
      { $pull: { groupDocs: { _id: req.params.docId } } },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------
// PAYMENT ROUTES
// ----------------------

app.post("/payments", async (req, res) => {
  try {
    // eslint-disable-next-line no-unused-vars
    const { _id, receiptNo, verifyCode, ...fields } = req.body || {}; // the server assigns these
    const payment = new Payment(fields);
    await assignReceipt(payment);
    await payment.save();
    res.json(payment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/payments", async (req, res) => {
  try {
    const payments = await Payment.find();
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/payments/:id", async (req, res) => {
  try {
    // eslint-disable-next-line no-unused-vars
    const { _id, receiptNo, verifyCode, ...fields } = req.body || {}; // fixed once issued
    const payment = await Payment.findByIdAndUpdate(req.params.id, { $set: fields }, { new: true });
    res.json(payment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/payments/:id", async (req, res) => {
  try {
    await Payment.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted payment" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Public: the receipt's QR opens the website, which asks this endpoint whether
// the code belongs to a real receipt. Only what is printed on the receipt is returned.
app.get("/verify/:code", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const code = normalizeCode(req.params.code);
    const payment = code ? await Payment.findOne({ verifyCode: code }) : null;
    if (!payment) return res.status(404).json({ found: false });
    const byId = (Model, id) => (mongoose.isValidObjectId(id) ? Model.findById(id) : null);
    const [group, client] = await Promise.all([byId(Group, payment.groupId), byId(Client, payment.clientId)]);
    const member = group?.members?.find((m) => String(m._id) === payment.memberId);
    res.json({
      found: true,
      receiptNo: payment.receiptNo,
      customerName: (client?.firstName || client?.name || "").trim(),
      groupName: group?.name || "",
      groupNumber: group?.groupNumber || "",
      ticketNo: member?.ticketNo || "",
      month: payment.month,
      year: payment.year,
      amount: payment.amount,
      paymentDate: payment.paymentDate,
      mode: payment.mode,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------
// INSTALLMENT ROUTES
// ----------------------

app.get("/installments", async (req, res) => {
  try {
    const filter = req.query.groupId ? { groupId: req.query.groupId } : {};
    const installments = await Installment.find(filter);
    res.json(installments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/installments", async (req, res) => {
  try {
    const { groupId, installmentNo } = req.body;
    const installment = await Installment.findOneAndUpdate(
      { groupId, installmentNo },
      req.body,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json(installment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/installments/:id", async (req, res) => {
  try {
    await Installment.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted installment" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload documents to an installment
app.post("/installments/:id/documents", upload.array("documents"), async (req, res) => {
  try {
    const docs = await storeFiles(req.files);
    const installment = await Installment.findByIdAndUpdate(
      req.params.id,
      { $push: { documents: { $each: docs } } },
      { new: true }
    );
    res.json(installment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a single document from an installment
app.delete("/installments/:id/documents/:docId", async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const installment = await Installment.findById(req.params.id);
    if (!installment) return res.status(404).json({ error: "Installment not found" });
    const doc = installment.documents.id(req.params.docId);
    if (doc) await removeStoredFile(doc.filename);
    const updated = await Installment.findByIdAndUpdate(
      req.params.id,
      { $pull: { documents: { _id: req.params.docId } } },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload errors (such as a file over the size limit) come back as JSON.
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE"
      ? `File is too large. The limit is ${MAX_UPLOAD_MB} MB per file.`
      : err.message;
    return res.status(400).json({ error: message });
  }
  next(err);
});

// ----------------------
// SERVER START
// ----------------------

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
