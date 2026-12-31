import React, { useEffect, useMemo, useRef, useState } from "react";
import LOGO_B64 from "./logoBase64.js";
import SIGN_B64 from "./signBase64.js";
import VerifyReceiptPage from "./VerifyReceipt.jsx";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { motion } from "framer-motion";
import {
  Users,
  Wallet,
  CalendarDays,
  Layers3,
  Search,
  Plus,
  Trash2,
  Pencil,
  IndianRupee,
  CheckCircle2,
  AlertCircle,
  X,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  ArrowRight,
  LayoutDashboard,
  FileText,
  Menu,
  LogOut,
  UserCog,
  UserRound,
  LockKeyhole,
  FileSpreadsheet,
} from "lucide-react";
import {
  getClients,
  addClient,
  updateClient,
  deleteClient,
  getGroups,
  addGroup,
  updateGroup,
  deleteGroup,
  updateGroupMembers,
  uploadGroupClientDocs,
  deleteGroupClientDoc,
  uploadGroupDocs,
  deleteGroupDoc,
  getPayments,
  addPayment as addPaymentApi,
  updatePayment as updatePaymentApi,
  deletePayment as deletePaymentApi,
  getInstallments,
  saveInstallment as saveInstallmentApi,
  deleteInstallment as deleteInstallmentApi,
  uploadInstallmentDocs,
  deleteInstallmentDoc,
  loginUser,
  getUsers,
  addUser,
  updateUserApi,
  deleteUserApi,
  updateMemberTicket,
  API,
} from "@/lib/db";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const currentYear = new Date().getFullYear();

const initialData = {
  clients: [
    {
      id: crypto.randomUUID(),
      clientCode: "CL001",
      name: "Arun Kumar",
      phone: "9876543210",
      email: "arun@example.com",
      address: "Bengaluru",
      notes: "Preferred monthly payment by UPI",
      createdAt: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      clientCode: "CL002",
      name: "Meena Priya",
      phone: "9123456780",
      email: "meena@example.com",
      address: "Chennai",
      notes: "Regular contributor",
      createdAt: new Date().toISOString(),
    },
  ],
  groups: [
    {
      id: crypto.randomUUID(),
      name: "Gold Savings Group",
      monthlyAmount: 5000,
      durationMonths: 12,
      startYear: currentYear,
      memberIds: [],
      createdAt: new Date().toISOString(),
    },
  ],
  payments: [],
};

function getGroupTimeline(group) {
  const startIndex = MONTHS.indexOf(group.startMonth || "January");
  const safeStart = startIndex >= 0 ? startIndex : 0;
  let monthIdx = safeStart;
  let year = Number(group.startYear || new Date().getFullYear());
  const timeline = [];
  for (let i = 0; i < (group.durationMonths || 12); i++) {
    timeline.push({
      month: MONTHS[monthIdx],
      year,
      label: `${MONTHS[monthIdx].substring(0, 3)} ${year}`,
      installmentNo: i + 1,
    });
    monthIdx++;
    if (monthIdx > 11) { monthIdx = 0; year++; }
  }
  return timeline;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

// ── Tickets ──────────────────────────────────────────────────────────────
// A group holds one entry per ticket: { _id, clientId, ticketNo }. The same
// client can hold several tickets (in one group or across groups), so payments,
// client documents and winners point at the entry, not at the client.
function getGroupMembers(group) {
  if (!group) return [];
  if (Array.isArray(group.members) && group.members.length > 0) return group.members;
  // Data saved before tickets existed: one entry per client, no ticket number yet.
  return (group.memberIds || []).map((clientId, i) => ({ _id: `legacy-${i}-${clientId}`, clientId, ticketNo: "" }));
}

// Ticket entries with their client attached and S No (row order, starting at 1).
function resolveMembers(group, clients) {
  return getGroupMembers(group)
    .map((m) => ({ ...m, client: clients.find((c) => c._id === m.clientId) }))
    .filter((m) => m.client)
    .map((m, idx) => ({ ...m, sNo: idx + 1 }));
}

// Ticket entry a payment belongs to (older payments only recorded the client).
function paymentMemberId(payment, group) {
  if (payment.memberId) return payment.memberId;
  return getGroupMembers(group).find((m) => m.clientId === payment.clientId)?._id || null;
}

// Short label that tells two tickets of the same client apart.
function ticketLabel(member) {
  return member.ticketNo ? `Ticket ${member.ticketNo}` : `S No ${member.sNo}`;
}

function joinName(firstName, lastName) {
  return [firstName, lastName].map((v) => (v || "").trim()).filter(Boolean).join(" ");
}

// Receipts print the first name only; clients saved before the split fall back to the full name.
function clientFirstName(client) {
  return (client?.firstName || client?.name || "").trim();
}

// Ticket No cell: plain text; users allowed to edit double-click it to get an
// input. Enter (or clicking away) saves and returns to text, Esc cancels.
function TicketCell({ value, canEdit, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const finishedRef = useRef(false); // Enter/Esc already handled; ignore the blur that follows

  const startEdit = () => {
    finishedRef.current = false;
    setDraft(value || "");
    setEditing(true);
  };
  const finish = async (save) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const next = draft.trim();
    if (save && next !== (value || "")) {
      setSaving(true);
      await onSave(next); // on failure onSave explains why; the old value stays
      setSaving(false);
    }
    setEditing(false);
  };

  if (!canEdit) return <span className="px-2 font-mono text-sm">{value || "—"}</span>;
  if (!editing) {
    return (
      <span
        role="button"
        tabIndex={0}
        title="Double-click to edit"
        data-ticket-cell
        onDoubleClick={startEdit}
        onKeyDown={(e) => { if (e.key === "Enter") startEdit(); }}
        className="inline-block min-w-14 cursor-text rounded-md px-2 py-1 font-mono text-sm transition-colors hover:bg-accent/70"
      >
        {value || "—"}
      </span>
    );
  }
  return (
    <Input
      autoFocus
      onFocus={(e) => e.target.select()}
      value={draft}
      disabled={saving}
      placeholder="Ticket No"
      aria-label="Ticket No"
      draggable={false}
      onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      className="h-8 w-24 font-mono text-sm"
    />
  );
}

// Asks for the super admin's username and password before a document is
// deleted. The server checks them; a wrong pair leaves the document in place.
function DeleteDocumentDialog({ target, onClose, onDelete }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter the super admin username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onDelete(target, { username: username.trim(), password });
    } catch (err) {
      setError(err.message);
      setPassword("");
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete Document?</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-stone-600">
            Delete <span className="break-all font-semibold">{target?.docName}</span>? This cannot be undone.
            Enter the super admin username and password to confirm.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="delete-doc-admin-user">Super admin username</Label>
            <Input
              id="delete-doc-admin-user"
              autoFocus
              autoComplete="off"
              value={username}
              disabled={busy}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="delete-doc-admin-pass">Super admin password</Label>
            <Input
              id="delete-doc-admin-pass"
              type="password"
              autoComplete="new-password"
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1 rounded-xl" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1 rounded-xl" disabled={busy}>
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function numberToWords(n) {
  if (n === 0) return "Zero Only";
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  function h(num) {
    let s = "";
    if (num >= 100) { s += ones[Math.floor(num / 100)] + " Hundred "; num %= 100; }
    if (num >= 20) { s += tens[Math.floor(num / 10)] + " "; num %= 10; }
    if (num > 0) s += ones[num] + " ";
    return s;
  }
  let amount = Math.floor(n), result = "";
  if (amount >= 10000000) { result += h(Math.floor(amount / 10000000)) + "Crore "; amount %= 10000000; }
  if (amount >= 100000)   { result += h(Math.floor(amount / 100000))   + "Lakhs "; amount %= 100000; }
  if (amount >= 1000)     { result += h(Math.floor(amount / 1000))     + "Thousand "; amount %= 1000; }
  result += h(amount);
  return result.trim() + " Only";
}

async function downloadReceipt({ payment, client, group, ticketNo, chitDueNo }) {
  try {
    const { jsPDF } = await import("jspdf");

    // The server numbers every payment (REC-2026-0001). The fallback only shows
    // while an older server is still running.
    const receiptNo = payment.receiptNo ||
      (payment._id ? parseInt(payment._id.slice(-5), 16) % 9000 + 1000 : Math.floor(Math.random() * 9000 + 1000));
    const verifyUrl = payment.verifyCode
      ? `${window.location.origin}${import.meta.env.BASE_URL}?verify=${payment.verifyCode}`
      : null;
    const qrImage = verifyUrl
      ? await (await import("qrcode")).default.toDataURL(verifyUrl, { errorCorrectionLevel: "M", margin: 0, width: 320 })
      : null;
    const totalChit = Number(group.monthlyAmount) * Number(group.durationMonths);
    const chitLabel = totalChit >= 100000 ? (totalChit / 100000) + " Lakhs" : formatCurrency(totalChit);
    const amtWords = numberToWords(Number(payment.amount));
    const formattedAmt = Number(payment.amount).toLocaleString("en-IN") + "/-";
    const isNonCash = ["UPI", "Bank Transfer", "Cheque"].includes(payment.mode);
    const phone = (client.phones?.[0] || client.phone || "").replace(/\D/g, "");
    const txnLabel = payment.mode === "Cheque" ? "Cheque No." :
                     payment.mode === "UPI" ? "UPI Transaction ID" :
                     payment.mode === "Bank Transfer" ? "Bank Ref. / Txn ID" : "Ref. No.";
    const txnValue = isNonCash
      ? (payment.transactionId || "—") + "   Date: " + (payment.paymentDate || "")
      : "N/A";

    const encOpts = phone
      ? { encryption: { userPassword: phone, ownerPassword: phone, userPermissions: ["print"] } }
      : {};

    // A5 landscape: 210 × 148 mm
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a5", ...encOpts });
    const W = pdf.internal.pageSize.getWidth();   // 210
    const H = pdf.internal.pageSize.getHeight();  // 148
    const L = 7;   // left margin
    const R = W - 7; // right edge
    const G = [0, 100, 0];   // green #006400
    const K = [0, 0, 0];     // black
    const D = [100, 100, 100]; // grey for dotted lines

    const dot = () => { pdf.setLineDashPattern([0.8, 0.8], 0); pdf.setLineWidth(0.25); };
    const solid = () => { pdf.setLineDashPattern([], 0); pdf.setLineWidth(0.5); };

    // ── Outer border ──
    pdf.setDrawColor(...G);
    solid();
    pdf.setLineWidth(0.7);
    pdf.rect(4, 4, W - 8, H - 8);

    // ── Logo ──
    pdf.addImage(LOGO_B64, "JPEG", W / 2 - 11, 6, 22, 22);

    // ── Top-left: GSTIN / CIN ──
    pdf.setFontSize(7.5); pdf.setFont("helvetica", "bold"); pdf.setTextColor(...G);
    pdf.text("GSTIN : 33AAQCA9731R1ZU",         L, 13);
    pdf.text("CIN NO : U65992TN2018PTC 123004",  L, 18);

    // ── Top-right: Phone / Email ──
    pdf.text("Phone : 9444207983",        R, 13, { align: "right" });
    pdf.text("Email : aknithchits@gmail.com", R, 18, { align: "right" });

    // ── Company name & address ──
    let y = 32;
    pdf.setFontSize(13); pdf.setFont("helvetica", "bold"); pdf.setTextColor(...G);
    pdf.text("AKNITH CHITS PRIVATE LIMITED", W / 2, y, { align: "center" });
    y += 4.5;
    pdf.setFontSize(7.5); pdf.setFont("helvetica", "normal");
    pdf.text("No. 10, Abdul Kalam Street, Nagalkeni, Chromepet, Chennai - 600 044.", W / 2, y, { align: "center" });
    y += 3.5;

    // ── Divider ──
    pdf.setDrawColor(...G); dot();
    pdf.line(L, y, R, y);
    y += 4;

    // ── No. | RECEIPT | Date ──
    pdf.setTextColor(...K);
    pdf.setFontSize(7.5); pdf.setFont("helvetica", "normal");
    pdf.text("No.", L, y);
    pdf.setFontSize(9.5); pdf.setFont("helvetica", "bold");
    pdf.text(String(receiptNo), L + 6, y);

    pdf.setFontSize(12); pdf.setFont("helvetica", "bold");
    pdf.text("RECEIPT", W / 2, y, { align: "center" });
    const rw = pdf.getTextWidth("RECEIPT");
    solid(); pdf.setLineWidth(0.3); pdf.setDrawColor(...K);
    pdf.line(W / 2 - rw / 2, y + 0.6, W / 2 + rw / 2, y + 0.6);

    pdf.setFontSize(7.5); pdf.setFont("helvetica", "normal");
    pdf.text("Date :   " + (payment.paymentDate || new Date().toLocaleDateString("en-IN")), R, y, { align: "right" });
    y += 5.5;

    // ── Field row helper (label + dotted underline + value) ──
    const field = (label, value, x, colW, bold = false) => {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.5); pdf.setTextColor(...K);
      pdf.text(label, x, y);
      const lw = pdf.getTextWidth(label) + 1.5;
      pdf.setDrawColor(...D); dot();
      pdf.line(x + lw, y + 0.4, x + colW - 1, y + 0.4);
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      const val = String(value);
      const maxW = colW - lw - 2;
      const clipped = pdf.getTextWidth(val) > maxW
        ? pdf.splitTextToSize(val, maxW)[0]
        : val;
      pdf.text(" " + clipped, x + lw, y);
    };

    // ── Customer name ──
    field("Customer Name Mr/Mrs", clientFirstName(client), L, R - L);
    y += 5.5;

    // ── Group / Chit / Ticket / Due ──
    const cols4 = (R - L) / 4;
    field("Group No.",     String(group.groupNumber || group.name), L,             cols4);
    field("Chit :",        chitLabel,                               L + cols4,     cols4);
    field("Ticket No. :",  String(ticketNo),                        L + cols4 * 2, cols4);
    field("Chit Due No. :", String(chitDueNo),                      L + cols4 * 3, cols4);
    y += 5.5;

    // ── Payment mode / Ref ──
    const cols2 = (R - L) / 2;
    field("Payment Mode", payment.mode, L,         cols2);
    field(txnLabel,        txnValue,    L + cols2,  cols2, isNonCash);
    y += 5.5;

    // ── Amount in words ──
    field("Amount in words", amtWords, L, R - L);
    y += 5.5;

    // ── Amount Rs. ──
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.5); pdf.setTextColor(...K);
    pdf.text("Amount Rs.", L, y);
    const aw = pdf.getTextWidth("Amount Rs.") + 1.5;
    pdf.setDrawColor(...D); dot();
    pdf.line(L + aw, y + 0.4, L + aw + 40, y + 0.4);
    pdf.setFont("helvetica", "bold");
    pdf.text(" " + formattedAmt, L + aw, y);
    y += 5.5;

    // ── Remarks ──
    if (payment.remark) {
      field("Remarks", payment.remark, L, R - L);
      y += 5.5;
    }

    y += 1;

    // ── E-Signature ──
    // Signature image: 299×200px original → keep aspect ratio, height ~18mm
    const sigH = 18;
    const sigW = sigH * (299 / 200); // ~26.9mm
    pdf.addImage(SIGN_B64, "PNG", R - sigW, y, sigW, sigH);

    // ── QR code to check the receipt online (bottom-left) ──
    const qrS = 20;
    if (qrImage) {
      pdf.addImage(qrImage, "PNG", L, y, qrS, qrS);
      const tx = L + qrS + 3;
      pdf.setTextColor(...G); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8);
      pdf.text("Scan to verify this receipt", tx, y + 5);
      pdf.setTextColor(...K); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
      pdf.text("Verification code:", tx, y + 10);
      pdf.setFont("courier", "bold"); pdf.setFontSize(9);
      pdf.text(payment.verifyCode, tx + pdf.getTextWidth("Verification code: ") + 1, y + 10);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(...D);
      pdf.text(verifyUrl.replace(/^https?:\/\//, ""), tx, y + 15);
    }
    y += Math.max(sigH, qrImage ? qrS : 0) + 1;

    // ── Bottom divider (tight to signature) ──
    pdf.setDrawColor(...G); dot();
    pdf.line(L, y, R, y);

    const ticketPart = ticketNo && ticketNo !== "—" ? `_Ticket-${ticketNo}` : "";
    pdf.save(`Receipt_${clientFirstName(client)}${ticketPart}_${payment.month}_${payment.year}.pdf`);
  } catch (err) {
    console.error("Receipt download failed:", err);
    alert("Could not generate PDF: " + err.message);
  }
}

// ── Export to Excel ──────────────────────────────────────────────────────
// One .xlsx with a sheet each for payments, clients, groups, group members
// (tickets) and auctions, built from the data already loaded in the app.
const XL_HEADER = { fontWeight: "bold", textColor: "#FFFFFF", backgroundColor: "#2F5F3A" };
const XL_MONEY = "#,##0";

function xlDate(value) {
  // Plain dates ("2026-04-30") as typed; timestamps by their local (India) day.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const d = value ? new Date(value) : null;
  return d && !isNaN(d) ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : null;
}

function xlCell(col, v) {
  if (v === null || v === undefined || v === "") return null;
  if (col.type === Number) {
    const n = Number(v);
    if (!Number.isFinite(n)) return { value: String(v), type: String };
    return col.format ? { value: n, type: Number, format: col.format } : { value: n, type: Number };
  }
  if (col.type === Date) {
    const d = v instanceof Date ? v : xlDate(v);
    return d ? { value: d, type: Date, format: "dd-mmm-yyyy" } : { value: String(v), type: String };
  }
  return { value: String(v), type: String };
}

function xlSheet(name, columns, rows, totalRow) {
  return {
    sheet: name,
    stickyRowsCount: 1,
    columns: columns.map((c) => ({ width: c.width })),
    data: [
      columns.map((c) => ({ value: c.header, ...XL_HEADER })),
      ...rows.map((r) => columns.map((c) => xlCell(c, c.get(r)))),
      ...(totalRow ? [totalRow] : []),
    ],
  };
}

async function exportToExcel({ clients = [], groups = [], payments = [], installments = [] }) {
  try {
    const { default: writeExcelFile } = await import("write-excel-file/browser");
    const clientById = new Map(clients.map((c) => [c._id, c]));
    const groupById = new Map(groups.map((g) => [g._id, g]));
    const fullName = (c) => (c ? c.name || joinName(c.firstName, c.lastName) : "");
    const phones = (c) => (c?.phones?.length ? c.phones : c?.phone ? [c.phone] : []).filter(Boolean);

    // Every ticket, with its group, client and S No.
    const tickets = groups.flatMap((g) =>
      resolveMembers(g, clients).map((m) => ({ ...m, group: g }))
    );
    const ticketById = new Map(tickets.map((t) => [t._id, t]));

    const paymentRows = payments
      .map((p) => {
        const group = groupById.get(p.groupId);
        const ticket = ticketById.get(paymentMemberId(p, group));
        return { p, group, ticket, client: clientById.get(p.clientId) || ticket?.client };
      })
      .sort((a, b) =>
        String(a.p.paymentDate || "9999").localeCompare(String(b.p.paymentDate || "9999")) || // undated last
        String(a.p.receiptNo || "").localeCompare(String(b.p.receiptNo || ""))
      );
    const paidBy = (pred) => payments.filter(pred).reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const paymentCols = [
      { header: "Receipt No", width: 16, get: (r) => r.p.receiptNo },
      { header: "Payment Date", width: 13, type: Date, get: (r) => r.p.paymentDate },
      { header: "Client Name", width: 30, get: (r) => fullName(r.client) },
      { header: "Phone", width: 14, get: (r) => phones(r.client)[0] },
      { header: "Group", width: 18, get: (r) => r.group?.name },
      { header: "Group No", width: 10, get: (r) => r.group?.groupNumber },
      { header: "S No", width: 6, type: Number, get: (r) => r.ticket?.sNo },
      { header: "Ticket No", width: 10, get: (r) => r.ticket?.ticketNo },
      { header: "For Month", width: 11, get: (r) => r.p.month },
      { header: "Year", width: 7, type: Number, get: (r) => r.p.year },
      { header: "Amount (₹)", width: 13, type: Number, format: XL_MONEY, get: (r) => r.p.amount },
      { header: "Mode", width: 14, get: (r) => r.p.mode },
      { header: "Transaction / Cheque No", width: 22, get: (r) => r.p.transactionId },
      { header: "Remark", width: 28, get: (r) => r.p.remark },
    ];
    const paymentTotal = paymentCols.map((c) =>
      c.header === "Client Name" ? { value: `Total (${paymentRows.length} payments)`, fontWeight: "bold" }
      : c.header === "Amount (₹)" ? { value: paidBy(() => true), type: Number, format: XL_MONEY, fontWeight: "bold" }
      : null
    );

    const clientCols = [
      { header: "Client Code", width: 12, get: (c) => c.clientCode },
      { header: "First Name", width: 18, get: (c) => c.firstName },
      { header: "Last Name", width: 18, get: (c) => c.lastName },
      { header: "Full Name", width: 30, get: (c) => fullName(c) },
      { header: "Phone", width: 14, get: (c) => phones(c)[0] },
      { header: "Other Phones", width: 18, get: (c) => phones(c).slice(1).join(", ") },
      { header: "Email", width: 26, get: (c) => c.email },
      { header: "Address", width: 34, get: (c) => c.address },
      { header: "Groups & Tickets", width: 30, get: (c) => tickets.filter((t) => t.clientId === c._id).map((t) => `${t.group.name} (${ticketLabel(t)})`).join(", ") },
      { header: "Total Paid (₹)", width: 14, type: Number, format: XL_MONEY, get: (c) => paidBy((p) => p.clientId === c._id) },
      { header: "Notes", width: 30, get: (c) => c.notes },
      { header: "Added On", width: 13, type: Date, get: (c) => c.createdAt },
    ];

    const groupCols = [
      { header: "Group No", width: 10, get: (g) => g.groupNumber },
      { header: "Group Name", width: 20, get: (g) => g.name },
      { header: "Monthly Amount (₹)", width: 17, type: Number, format: XL_MONEY, get: (g) => g.monthlyAmount },
      { header: "Duration (Months)", width: 16, type: Number, get: (g) => g.durationMonths },
      { header: "Chit Value (₹)", width: 15, type: Number, format: XL_MONEY, get: (g) => Number(g.monthlyAmount || 0) * Number(g.durationMonths || 0) },
      { header: "Start Month", width: 12, get: (g) => g.startMonth },
      { header: "Start Year", width: 10, type: Number, get: (g) => g.startYear },
      { header: "Tickets", width: 8, type: Number, get: (g) => resolveMembers(g, clients).length },
      { header: "Collected (₹)", width: 14, type: Number, format: XL_MONEY, get: (g) => paidBy((p) => p.groupId === g._id) },
      { header: "PSO No", width: 14, get: (g) => g.psoNo },
      { header: "Commencement No", width: 17, get: (g) => g.commNo },
      { header: "Admin Fee (₹)", width: 13, type: Number, format: XL_MONEY, get: (g) => g.adminFeeAmount },
    ];

    const memberCols = [
      { header: "Group No", width: 10, get: (t) => t.group.groupNumber },
      { header: "Group Name", width: 20, get: (t) => t.group.name },
      { header: "S No", width: 6, type: Number, get: (t) => t.sNo },
      { header: "Ticket No", width: 10, get: (t) => t.ticketNo },
      { header: "Client Code", width: 12, get: (t) => t.client.clientCode },
      { header: "Client Name", width: 30, get: (t) => fullName(t.client) },
      { header: "Phone", width: 14, get: (t) => phones(t.client)[0] },
      { header: "Payments", width: 10, type: Number, get: (t) => payments.filter((p) => p.groupId === t.group._id && paymentMemberId(p, t.group) === t._id).length },
      { header: "Total Paid (₹)", width: 14, type: Number, format: XL_MONEY, get: (t) => paidBy((p) => p.groupId === t.group._id && paymentMemberId(p, t.group) === t._id) },
    ];

    const auctionRows = installments
      .map((i) => {
        const group = groupById.get(i.groupId);
        const winner = ticketById.get(i.winnerMemberId) ||
          (i.winnerId && i.winnerId !== "__none__"
            ? tickets.find((t) => t.group._id === i.groupId && t.clientId === i.winnerId)
            : null);
        return { i, group, winner };
      })
      .filter((r) => r.group)
      .sort((a, b) => String(a.group.name).localeCompare(String(b.group.name)) || Number(a.i.installmentNo) - Number(b.i.installmentNo));
    const auctionCols = [
      { header: "Group No", width: 10, get: (r) => r.group.groupNumber },
      { header: "Group Name", width: 20, get: (r) => r.group.name },
      { header: "Installment No", width: 14, type: Number, get: (r) => r.i.installmentNo },
      { header: "Month", width: 11, get: (r) => r.i.month },
      { header: "Year", width: 7, type: Number, get: (r) => r.i.year },
      { header: "Winner", width: 30, get: (r) => fullName(r.winner?.client) },
      { header: "Winner Ticket No", width: 15, get: (r) => r.winner?.ticketNo },
      { header: "Dividend (₹)", width: 13, type: Number, format: XL_MONEY, get: (r) => r.i.dividend },
      { header: "Payable Amount (₹)", width: 17, type: Number, format: XL_MONEY, get: (r) => r.i.payableAmount },
    ];

    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    await writeExcelFile([
      xlSheet("Payments", paymentCols, paymentRows, paymentTotal),
      xlSheet("Clients", clientCols, [...clients].sort((a, b) => String(a.clientCode || "").localeCompare(String(b.clientCode || "")))),
      xlSheet("Groups", groupCols, groups),
      xlSheet("Group Members", memberCols, tickets),
      xlSheet("Auctions", auctionCols, auctionRows),
    ]).toFile(`Aknith_Chits_${stamp}.xlsx`);
  } catch (err) {
    console.error("Excel export failed:", err);
    alert("Could not create the Excel file: " + err.message);
  }
}

const DEFAULT_PERMISSIONS = {
  clients:  { view: false, create: false, edit: false, delete: false },
  groups:   { view: false, create: false, edit: false, delete: false, manageMembers: false, editTicket: false },
  payments: { view: false, record: false },
  reports:  { view: false, editSchedule: false, uploadDocs: false, exportExcel: false },
};

const SESSION_VERSION = "v1";

// A receipt's QR opens ?verify=CODE: show the public check page, no login.
function App() {
  const verifyCode = new URLSearchParams(window.location.search).get("verify");
  if (verifyCode !== null) return <VerifyReceiptPage initialCode={verifyCode} />;
  return <MainApp />;
}

function MainApp() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      if (localStorage.getItem("chitfund_session_version") !== SESSION_VERSION) {
        localStorage.removeItem("chitfund_user");
        localStorage.setItem("chitfund_session_version", SESSION_VERSION);
        return null;
      }
      return JSON.parse(localStorage.getItem("chitfund_user")) || null;
    }
    catch { return null; }
  });
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showUserMgmt, setShowUserMgmt] = useState(false);
  const [userList, setUserList] = useState([]);
  const [userForm, setUserForm] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [deleteUserConfirm, setDeleteUserConfirm] = useState(null);

  // const [data, setData] = useState(initialData);4
  const [data, setData] = useState({
    clients: [],
    groups: [],
    payments: [],
    installments: [],
  });
  const [searchClient, setSearchClient] = useState("");
  const [searchGroup, setSearchGroup] = useState("");

  const [clientForm, setClientForm] = useState({
    clientCode: "",
    firstName: "",
    lastName: "",
    phones: [""],
    email: "",
    address: "",
    notes: "",
  });

  const [groupForm, setGroupForm] = useState({
    groupNumber: "",
    name: "",
    monthlyAmount: "",
    durationMonths: "12",
    startMonth: "January",
    startYear: String(currentYear),
    adminFeeAmount: "",
    psoNo: "",
    commNo: "",
  });

  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [searchAssignClient, setSearchAssignClient] = useState("");
  const [expandedClientIds, setExpandedClientIds] = useState([]);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [dashSlide, setDashSlide] = useState(0);
  const [dashPaused, setDashPaused] = useState(false);
  const [reportSearch, setReportSearch] = useState("");
  const [confirmPayDialog, setConfirmPayDialog] = useState(false);
  const [paymentAddMode, setPaymentAddMode] = useState("update"); // "update" | "balance"
  const [editTargetPaymentId, setEditTargetPaymentId] = useState(null);
  const [removeClientConfirm, setRemoveClientConfirm] = useState(null); // { groupId, groupName, clientId, clientName }
  const [deleteGroupConfirm, setDeleteGroupConfirm] = useState(null);
  const [deleteClientConfirm, setDeleteClientConfirm] = useState(null);
  const [editClientDialog, setEditClientDialog] = useState(null); // client object being edited
  const [editClientForm, setEditClientForm] = useState(null);
  const [editGroupDialog, setEditGroupDialog] = useState(null); // group object being edited
  const [editGroupForm, setEditGroupForm] = useState(null);
  const [editInstDialog, setEditInstDialog] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [docDelete, setDocDelete] = useState(null); // { kind: "client" | "group" | "installment", parentId, docId, docName }
  const [editingSlot, setEditingSlot] = useState(null);
  const [instEditForm, setInstEditForm] = useState({
    winnerMemberId: "__none__",
    dividend: "",
    payableAmount: "",
  });
  const [paymentForm, setPaymentForm] = useState({
    groupId: "",
    clientId: "",
    memberId: "", // ticket entry in the group
    month: "January",
    year: String(currentYear),
    amount: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: "Cash",
    transactionId: "",
    remark: "",
  });

  useEffect(() => {
    const fetchData = async () => {
      const clients = await getClients();
      const groups = await getGroups();
      const payments = await getPayments();
      const installments = await getInstallments();

      setData({
        clients,
        groups,
        payments,
        installments,
      });
    };

    fetchData();
  }, []);

  // Auto-fill form when an existing payment is detected for selected group+client+installment
  useEffect(() => {
    if (!paymentForm.groupId || !paymentForm.memberId || !paymentForm.month || !paymentForm.year) return;
    const group = data.groups.find((g) => g._id === paymentForm.groupId);
    const existing = data.payments.find(
      (p) =>
        p.groupId === paymentForm.groupId &&
        paymentMemberId(p, group) === paymentForm.memberId &&
        p.month === paymentForm.month &&
        Number(p.year) === Number(paymentForm.year)
    );
    if (existing) {
      setPaymentForm((prev) => ({
        ...prev,
        amount: String(existing.amount),
        mode: existing.mode || "Cash",
        transactionId: existing.transactionId || "",
        paymentDate: existing.paymentDate || prev.paymentDate,
        remark: existing.remark || "",
      }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentForm.groupId, paymentForm.memberId, paymentForm.month, paymentForm.year]);

  // Auto-select next unpaid installment when client is selected/changed
  useEffect(() => {
    if (!paymentForm.groupId || !paymentForm.memberId) return;
    const group = data.groups.find(g => g._id === paymentForm.groupId);
    if (!group) return;
    const timeline = getGroupTimeline(group);
    const clientPayments = data.payments.filter(
      p => p.groupId === paymentForm.groupId && paymentMemberId(p, group) === paymentForm.memberId
    );
    const nextUnpaid = timeline.find(slot =>
      !clientPayments.some(p => p.month === slot.month && Number(p.year) === slot.year)
    );
    if (nextUnpaid) {
      setPaymentForm(prev => ({ ...prev, month: nextUnpaid.month, year: String(nextUnpaid.year) }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentForm.memberId, paymentForm.groupId]);

  // Reset to "update" mode and clear any targeted payment when the selected slot changes
  useEffect(() => {
    setPaymentAddMode("update");
    setEditTargetPaymentId(null);
  }, [paymentForm.memberId, paymentForm.groupId, paymentForm.month, paymentForm.year]);

  const filteredClients = useMemo(() => {
    const q = searchClient.toLowerCase();
    return data.clients.filter(
      (c) =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.clientCode || "").toLowerCase().includes(q) ||
        (c.phones || [c.phone] || []).some((p) => (p || "").includes(q))
    );
  }, [data.clients, searchClient]);

  const filteredGroups = useMemo(() => {
    const q = searchGroup.toLowerCase();
    return data.groups.filter((g) => (g.name || "").toLowerCase().includes(q));
  }, [data.groups, searchGroup]);

  const dashboard = useMemo(() => {
    const existingGroupIds = new Set(data.groups.map((g) => g._id));

    const totalExpected = data.groups.reduce(
      (sum, g) =>
        sum +
        Number(g.monthlyAmount || 0) *
          Number(g.durationMonths || 0) *
          getGroupMembers(g).length,
      0,
    );
    const totalCollected = data.payments
      .filter((p) => existingGroupIds.has(p.groupId))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalPending = totalExpected - totalCollected;

    const now = new Date();
    const thisMonthTotal = data.payments
      .filter((p) => {
        const d = new Date(p.paymentDate);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((s, p) => s + Number(p.amount || 0), 0);

    const recentClients = [...data.clients].slice(-6).reverse();

    const recentPayments = [...data.payments]
      .sort((a, b) => new Date(b.paymentDate) - new Date(a.paymentDate))
      .slice(0, 6)
      .map((p) => ({
        ...p,
        clientName: data.clients.find((c) => c._id === p.clientId)?.name || "—",
        groupName: data.groups.find((g) => g._id === p.groupId)?.name || "—",
      }));

    const groupStats = data.groups.map((g) => ({
      ...g,
      memberCount: getGroupMembers(g).length,
      paidCount: data.payments.filter((p) => p.groupId === g._id).length,
      expectedCount: getGroupMembers(g).length * Number(g.durationMonths || 0),
    }));

    return {
      clients: data.clients.length,
      groups: data.groups.length,
      payments: data.payments.length,
      totalExpected,
      totalCollected,
      totalPending,
      thisMonthTotal,
      recentClients,
      recentPayments,
      groupStats,
    };
  }, [data]);

  const handleAddClient = async () => {
    const filledPhones = clientForm.phones.filter((p) => p.trim() !== "");
    if (!clientForm.clientCode || !clientForm.firstName.trim() || filledPhones.length === 0) {
      alert("Client Code, First Name, and at least one phone number are required.");
      return;
    }
    const invalid = filledPhones.find((p) => !/^\d{10}$/.test(p));
    if (invalid) {
      alert(`Phone number "${invalid}" is invalid. Each number must be exactly 10 digits.`);
      return;
    }

    try {
      const newClient = await addClient({
        ...clientForm,
        firstName: clientForm.firstName.trim(),
        lastName: clientForm.lastName.trim(),
        name: joinName(clientForm.firstName, clientForm.lastName),
        phones: filledPhones,
      });

      setData((prev) => ({
        ...prev,
        clients: [newClient, ...prev.clients],
      }));

      setClientForm({
        clientCode: "",
        firstName: "",
        lastName: "",
        phones: [""],
        email: "",
        address: "",
        notes: "",
      });
    } catch (error) {
      console.error("Error adding client:", error);
      alert("Failed to connect to the backend server. Please make sure the node server is running.");
    }
  };

  const handleAddGroup = async () => {
  if (!groupForm.groupNumber || !groupForm.name || !groupForm.monthlyAmount || !groupForm.psoNo || !groupForm.commNo) {
    alert("Group Number, Group Name, Monthly Amount, PSO No, and Comm No are required.");
    return;
  }
  const duplicate = data.groups.some(
    (g) => g.groupNumber === groupForm.groupNumber.trim()
  );
  if (duplicate) {
    alert(`Group Number "${groupForm.groupNumber}" is already used. Please enter a unique number.`);
    return;
  }

  const newGroup = await addGroup({
    ...groupForm,
    monthlyAmount: Number(groupForm.monthlyAmount),
    durationMonths: Number(groupForm.durationMonths),
    startYear: Number(groupForm.startYear),
    startMonth: groupForm.startMonth || "January",
    adminFeeAmount: Number(groupForm.adminFeeAmount) || 0,
  });

  setData((prev) => ({
    ...prev,
    groups: [newGroup, ...prev.groups]
  }));

  setGroupForm({
    groupNumber: "",
    name: "",
    monthlyAmount: "",
    durationMonths: "12",
    startMonth: "January",
    startYear: String(currentYear),
    adminFeeAmount: "",
    psoNo: "",
    commNo: "",
  });
};

  const assignClientsToGroup = async () => {
    if (!selectedGroupId || selectedClientIds.length === 0) return;

    try {
      const group = data.groups.find((g) => g._id === selectedGroupId);
      const current = getGroupMembers(group);
      const repeats = data.clients.filter(
        (c) => selectedClientIds.includes(c._id) && current.some((m) => m.clientId === c._id)
      );
      if (repeats.length > 0) {
        const names = repeats.map((c) => c.name).join(", ");
        const many = repeats.length > 1;
        if (!window.confirm(`${names} already ${many ? "have" : "has"} a ticket in this group.\n\nAdd another ticket for ${many ? "them" : "this client"}?`)) return;
      }

      const updatedGroup = await updateGroupMembers(selectedGroupId, [
        ...current,
        ...selectedClientIds.map((clientId) => ({ clientId, ticketNo: "" })),
      ]);

      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g._id === selectedGroupId ? updatedGroup : g
        ),
      }));
      setSelectedClientIds([]);
    } catch (error) {
      console.error("Error assigning clients:", error);
      alert("Failed to save client assignment to the backend database.");
    }
  };

  const handleRemoveClientFromGroup = async (groupId, memberId) => {
    try {
      const group = data.groups.find((g) => g._id === groupId);
      const newMembers = getGroupMembers(group).filter((m) => m._id !== memberId);

      const updatedGroup = await updateGroupMembers(groupId, newMembers);

      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g._id === groupId ? updatedGroup : g
        ),
      }));
    } catch (error) {
      console.error("Error removing client:", error);
      alert("Failed to remove client from the backend database.");
    }
  };

  const recordPayment = async (existing) => {
    if (!paymentForm.groupId || !paymentForm.memberId || !paymentForm.amount || !paymentForm.month) return;
    try {
      const payload = { ...paymentForm, amount: Number(paymentForm.amount), year: Number(paymentForm.year) };
      if (existing) {
        const updated = await updatePaymentApi(existing._id, payload);
        setData((prev) => ({ ...prev, payments: prev.payments.map((p) => p._id === updated._id ? updated : p) }));
      } else {
        const newPayment = await addPaymentApi(payload);
        setData((prev) => ({ ...prev, payments: [newPayment, ...prev.payments] }));
      }
      setPaymentForm((prev) => ({ ...prev, amount: "", transactionId: "", remark: "" }));
      setEditTargetPaymentId(null);
    } catch (err) {
      console.error(err);
      alert("Failed to save payment.");
    }
  };

  const handleDeleteClient = async (id) => {
    await deleteClient(id);

    setData((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c._id !== id)
    }));
  };

  const handleDeleteGroup = async (id) => {
    await deleteGroup(id);

    setData((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g._id !== id)
    }));
  };

  const handleSaveEditClient = async () => {
    if (!editClientForm.firstName.trim()) {
      alert("First Name is required.");
      return;
    }
    const filledPhones = (editClientForm.phones || []).filter((p) => p.trim() !== "");
    const invalid = filledPhones.find((p) => !/^\d{10}$/.test(p));
    if (invalid) {
      alert(`Phone number "${invalid}" must be exactly 10 digits.`);
      return;
    }
    try {
      const updated = await updateClient(editClientDialog._id, {
        ...editClientForm,
        firstName: editClientForm.firstName.trim(),
        lastName: editClientForm.lastName.trim(),
        name: joinName(editClientForm.firstName, editClientForm.lastName),
        phones: filledPhones,
      });
      setData((prev) => ({ ...prev, clients: prev.clients.map((c) => c._id === updated._id ? updated : c) }));
      setEditClientDialog(null);
    } catch (err) {
      console.error(err);
      alert("Failed to update client.");
    }
  };

  const handleSaveEditGroup = async () => {
    if (!editGroupForm.groupNumber || !editGroupForm.name || !editGroupForm.monthlyAmount) {
      alert("Group Number, Name, and Monthly Amount are required.");
      return;
    }
    const duplicate = data.groups.find(
      (g) => g.groupNumber === editGroupForm.groupNumber.trim() && g._id !== editGroupDialog._id
    );
    if (duplicate) {
      alert(`Group Number "${editGroupForm.groupNumber}" is already used by another group.`);
      return;
    }
    try {
      const updated = await updateGroup(editGroupDialog._id, {
        ...editGroupForm,
        monthlyAmount: Number(editGroupForm.monthlyAmount),
        durationMonths: Number(editGroupForm.durationMonths),
        startYear: Number(editGroupForm.startYear),
        adminFeeAmount: Number(editGroupForm.adminFeeAmount) || 0,
      });
      setData((prev) => ({ ...prev, groups: prev.groups.map((g) => g._id === updated._id ? updated : g) }));
      setEditGroupDialog(null);
    } catch (err) {
      console.error(err);
      alert("Failed to update group.");
    }
  };

  const handleDeleteInstallment = async () => {
    if (!editingSlot) return;
    const existing = data.installments.find(
      (i) => i.groupId === editingSlot.groupId && i.installmentNo === editingSlot.installmentNo
    );
    if (!existing) {
      setEditInstDialog(false);
      return;
    }
    if (!window.confirm("Remove this installment record?")) return;
    try {
      await deleteInstallmentApi(existing._id);
      setData((prev) => ({
        ...prev,
        installments: prev.installments.filter((i) => i._id !== existing._id),
      }));
      setEditInstDialog(false);
    } catch (err) {
      console.error(err);
      alert("Failed to delete installment.");
    }
  };

  const handleSaveInstallment = async () => {
    if (!editingSlot) return;
    const winnerGroup = data.groups.find((g) => g._id === editingSlot.groupId);
    const winner = getGroupMembers(winnerGroup).find((m) => m._id === instEditForm.winnerMemberId);
    const payload = {
      groupId: editingSlot.groupId,
      installmentNo: editingSlot.installmentNo,
      month: editingSlot.month,
      year: editingSlot.year,
      winnerMemberId: winner ? winner._id : "",
      winnerId: winner ? winner.clientId : "",
      dividend: Number(instEditForm.dividend) || 0,
      payableAmount: Number(instEditForm.payableAmount) || 0,
    };
    try {
      const saved = await saveInstallmentApi(payload);
      setData((prev) => {
        const others = prev.installments.filter(
          (i) => !(i.groupId === payload.groupId && i.installmentNo === payload.installmentNo)
        );
        return { ...prev, installments: [...others, saved] };
      });
      setEditInstDialog(false);
    } catch (err) {
      console.error(err);
      alert("Failed to save installment.");
    }
  };

  const handleDocUpload = async (installmentId, files) => {
    if (!files || files.length === 0) return;
    const formData = new FormData();
    for (const file of files) formData.append("documents", file);
    try {
      const updated = await uploadInstallmentDocs(installmentId, formData);
      setData(prev => ({
        ...prev,
        installments: prev.installments.map(i => i._id === installmentId ? updated : i),
      }));
    } catch (err) {
      alert("Failed to upload: " + err.message);
    }
  };

  // Errors are shown inside the delete dialog, so they are not caught here.
  const handleDeleteDoc = async (target, auth) => {
    const { kind, parentId, docId } = target;
    if (kind === "installment") {
      const updated = await deleteInstallmentDoc(parentId, docId, auth);
      setData(prev => ({
        ...prev,
        installments: prev.installments.map(i => i._id === parentId ? updated : i),
      }));
    } else {
      const remove = kind === "client" ? deleteGroupClientDoc : deleteGroupDoc;
      const updated = await remove(parentId, docId, auth);
      setData(prev => ({ ...prev, groups: prev.groups.map(g => g._id === parentId ? updated : g) }));
    }
    setDocDelete(null);
  };

  const selectedGroupTimeline = useMemo(() => {
    const group = data.groups.find(g => g._id === paymentForm.groupId);
    if (!group) return [];
    return getGroupTimeline(group);
  }, [data.groups, paymentForm.groupId]);

  const existingPayment = useMemo(() => {
    // If user clicked Edit on a specific payment, target that one directly
    if (editTargetPaymentId) {
      return data.payments.find((p) => p._id === editTargetPaymentId) || null;
    }
    if (!paymentForm.groupId || !paymentForm.memberId || !paymentForm.month || !paymentForm.year) return null;
    const group = data.groups.find((g) => g._id === paymentForm.groupId);
    return data.payments.find(
      (p) =>
        p.groupId === paymentForm.groupId &&
        paymentMemberId(p, group) === paymentForm.memberId &&
        p.month === paymentForm.month &&
        Number(p.year) === Number(paymentForm.year)
    ) || null;
  }, [data.payments, data.groups, editTargetPaymentId, paymentForm.groupId, paymentForm.memberId, paymentForm.month, paymentForm.year]);

  // All payments recorded for the currently selected client + month slot
  const allSlotPayments = useMemo(() => {
    if (!paymentForm.groupId || !paymentForm.memberId || !paymentForm.month || !paymentForm.year) return [];
    const group = data.groups.find((g) => g._id === paymentForm.groupId);
    return data.payments.filter(
      (p) =>
        p.groupId === paymentForm.groupId &&
        paymentMemberId(p, group) === paymentForm.memberId &&
        p.month === paymentForm.month &&
        Number(p.year) === Number(paymentForm.year)
    );
  }, [data.payments, data.groups, paymentForm.groupId, paymentForm.memberId, paymentForm.month, paymentForm.year]);

  // Scheduled amount (monthlyAmount - dividend) for the selected installment slot
  const selectedSlotScheduled = useMemo(() => {
    if (!paymentForm.groupId || !paymentForm.month || !paymentForm.year) return null;
    const grp = data.groups.find((g) => g._id === paymentForm.groupId);
    if (!grp) return null;
    const tl = getGroupTimeline(grp);
    const slot = tl.find((t) => t.month === paymentForm.month && t.year.toString() === paymentForm.year.toString());
    if (!slot) return null;
    const inst = data.installments.find((i) => i.groupId === paymentForm.groupId && i.installmentNo === slot.installmentNo);
    const base = Number(grp.monthlyAmount || 0);
    const div = inst ? Number(inst.dividend || 0) : 0;
    return base > 0 ? base - div : null;
  }, [paymentForm.groupId, paymentForm.month, paymentForm.year, data.groups, data.installments]);

  const groupMembers = useMemo(() => {
    const group = data.groups.find((g) => g._id === paymentForm.groupId);
    if (!group) return [];
    return resolveMembers(group, data.clients);
  }, [data.clients, data.groups, paymentForm.groupId]);

  // ── Auth helpers ──────────────────────────────────────────────────────────
  const isSuperAdmin = currentUser?.role === "superadmin";
  const canDo = (section, action) => {
    if (!currentUser) return false;
    if (isSuperAdmin) return true;
    return !!currentUser.permissions?.[section]?.[action];
  };

  const handleLogin = async () => {
    setLoginError("");
    try {
      const user = await loginUser(loginForm.username, loginForm.password);
      setCurrentUser(user);
      localStorage.setItem("chitfund_user", JSON.stringify(user));
      localStorage.setItem("chitfund_session_version", SESSION_VERSION);
      setLoginForm({ username: "", password: "" });
    } catch (err) {
      setLoginError(err.message || "Invalid username or password");
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem("chitfund_user");
    setSidebarOpen(false);
    setActiveTab("dashboard");
  };

  const idleTimerRef = useRef(null);
  const IDLE_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes

  useEffect(() => {
    if (!currentUser) return;

    const resetTimer = () => {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        handleLogout();
      }, IDLE_TIMEOUT_MS);
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(idleTimerRef.current);
      events.forEach((e) => window.removeEventListener(e, resetTimer));
    };
  }, [currentUser]);

  useEffect(() => {
    if (activeTab !== "dashboard" || dashPaused) return;
    const t = setInterval(() => setDashSlide((s) => (s + 1) % 3), 4000);
    return () => clearInterval(t);
  }, [activeTab, dashPaused]);

  const openUserMgmt = async () => {
    setSidebarOpen(false);
    const users = await getUsers();
    setUserList(users);
    setShowUserMgmt(true);
  };

  const handleSaveUser = async () => {
    if (!userForm.username || !userForm.password) { alert("Username and password required."); return; }
    try {
      if (editingUser) {
        const updated = await updateUserApi(editingUser._id, userForm);
        setUserList(prev => prev.map(u => u._id === editingUser._id ? updated : u));
      } else {
        const created = await addUser(userForm);
        setUserList(prev => [...prev, created]);
      }
      setUserForm(null); setEditingUser(null);
    } catch (err) { alert(err.message); }
  };

  const handleDeleteUser = async () => {
    await deleteUserApi(deleteUserConfirm._id);
    setUserList(prev => prev.filter(u => u._id !== deleteUserConfirm._id));
    setDeleteUserConfirm(null);
  };

  const draggedIdxRef = useRef(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);

  // Move a ticket row (indexes are positions in the visible list) and save the new order.
  // S No follows the row order; ticket numbers and linked payments stay with their row.
  const saveMemberOrder = async (group, fromIdx, dropIdx) => {
    const order = resolveMembers(group, data.clients).map((m) => m._id);
    const [moved] = order.splice(fromIdx, 1);
    order.splice(dropIdx, 0, moved);
    const all = getGroupMembers(group);
    const reordered = [
      ...order.map((id) => all.find((m) => m._id === id)),
      ...all.filter((m) => !order.includes(m._id)), // entries whose client was deleted
    ];
    setData((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g._id === group._id ? { ...g, members: reordered } : g)),
    }));
    try {
      const updated = await updateGroupMembers(group._id, reordered);
      setData((prev) => ({ ...prev, groups: prev.groups.map((g) => (g._id === group._id ? updated : g)) }));
    } catch (err) {
      alert("Failed to save order: " + err.message);
    }
  };

  // Returns true when saved, so the inline editor can roll back on failure.
  const handleSaveTicket = async (groupId, memberId, ticketNo) => {
    const group = data.groups.find((g) => g._id === groupId);
    const taken = ticketNo && getGroupMembers(group).some(
      (m) => m._id !== memberId && (m.ticketNo || "").trim().toLowerCase() === ticketNo.toLowerCase()
    );
    if (taken) {
      alert(`Ticket No "${ticketNo}" is already used in this group.`);
      return false;
    }
    try {
      const updated = await updateMemberTicket(groupId, memberId, ticketNo);
      setData((prev) => ({ ...prev, groups: prev.groups.map((g) => (g._id === groupId ? updated : g)) }));
      return true;
    } catch (err) {
      alert("Failed to save ticket number: " + err.message);
      return false;
    }
  };

  const handleMemberDrop = async (dropIdx) => {
    const fromIdx = draggedIdxRef.current;
    setDragOverIdx(null);
    draggedIdxRef.current = null;
    if (fromIdx === null || fromIdx === dropIdx) return;
    const group = data.groups.find((g) => g._id === paymentForm.groupId);
    if (!group) return;
    await saveMemberOrder(group, fromIdx, dropIdx);
  };

  // Drag state for Assigned Clients table in Group Management (scoped per group)
  const grpDragRef = useRef({ groupId: null, fromIdx: null });
  const [grpDragOver, setGrpDragOver] = useState({ groupId: null, idx: null });

  const handleGroupClientDrop = async (group, dropIdx) => {
    const { groupId, fromIdx } = grpDragRef.current;
    setGrpDragOver({ groupId: null, idx: null });
    grpDragRef.current = { groupId: null, fromIdx: null };
    if (!groupId || fromIdx === null || fromIdx === dropIdx) return;
    await saveMemberOrder(group, fromIdx, dropIdx);
  };

  // ── Login screen ──────────────────────────────────────────────────────────
  if (!currentUser) {
    return (
      <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
        {/* Brand panel */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex">
          <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-8 -top-8 h-64 w-64 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -bottom-32 -left-20 h-[28rem] w-[28rem] rounded-full bg-gold/10 blur-3xl" />

          <div className="relative flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg">
              <img src={LOGO_B64} alt="Aknith Chits logo" className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-[0.12em] text-white">AKNITH CHITS</p>
              <p className="text-xs text-sidebar-foreground/60">Private Limited</p>
            </div>
          </div>

          <div className="relative max-w-md">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-gold">Chit Fund Management System</p>
            <h2 className="text-4xl font-semibold leading-tight text-white">
              Clients, groups and collections in one place.
            </h2>
            <ul className="mt-8 space-y-3 text-sm text-sidebar-foreground/80">
              {[
                "Client records and documents",
                "Chit groups, schedules and members",
                "Monthly payment tracking",
                "Statements and PDF reports",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 text-gold" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="relative text-xs text-sidebar-foreground/45">
            © {currentYear} Aknith Chits Private Limited
          </p>
        </div>

        {/* Sign-in form */}
        <div className="flex items-center justify-center p-6 sm:p-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="w-full max-w-sm"
          >
            <div className="mb-8 flex flex-col items-center gap-3 lg:hidden">
              <img src={LOGO_B64} alt="Aknith Chits logo" className="h-16 w-16 object-contain" />
              <p className="text-lg font-semibold tracking-[0.12em]">AKNITH CHITS</p>
            </div>

            <h1 className="text-2xl font-semibold">Welcome back</h1>
            <p className="mt-1 text-sm text-muted-foreground">Sign in to your office account to continue.</p>

            <div className="mt-8 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="login-username">Username</Label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-username"
                    className="h-11 rounded-xl bg-card pl-10"
                    placeholder="Enter username"
                    autoComplete="username"
                    value={loginForm.username}
                    onChange={e => setLoginForm(f => ({ ...f, username: e.target.value }))}
                    onKeyDown={e => e.key === "Enter" && handleLogin()}
                    autoFocus
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-password"
                    type="password"
                    className="h-11 rounded-xl bg-card pl-10"
                    placeholder="Enter password"
                    autoComplete="current-password"
                    value={loginForm.password}
                    onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                    onKeyDown={e => e.key === "Enter" && handleLogin()}
                  />
                </div>
              </div>
              {loginError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {loginError}
                </div>
              )}
              <Button className="h-11 w-full rounded-xl text-sm font-semibold shadow-sm" onClick={handleLogin}>
                Sign in
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

            <p className="mt-10 text-center text-xs text-muted-foreground lg:hidden">
              © {currentYear} Aknith Chits Private Limited
            </p>
          </motion.div>
        </div>
      </div>
    );
  }

  const userName = currentUser.displayName || currentUser.username || "User";
  const roleLabel = isSuperAdmin ? "Super Admin" : "Operator";
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const todayLabel = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const collectionPct = dashboard.totalExpected > 0
    ? Math.min(100, Math.round((dashboard.totalCollected / dashboard.totalExpected) * 100))
    : 0;

  const navItems = [
    { value: "dashboard", label: "Dashboard", icon: LayoutDashboard, show: true },
    { value: "clients",   label: "Clients",   icon: Users,    show: canDo("clients","view"), count: data.clients.length },
    { value: "groups",    label: "Groups",    icon: Layers3,  show: canDo("groups","view"),  count: data.groups.length },
    { value: "payments",  label: "Payments",  icon: Wallet,   show: canDo("payments","view") },
    { value: "reports",   label: "Reports",   icon: FileText, show: canDo("reports","view") },
  ].filter((t) => t.show);

  const pageMeta = {
    dashboard: { title: "Dashboard", subtitle: "Overview of collections, clients and groups" },
    clients:   { title: "Clients",   subtitle: "Register clients and maintain the client database" },
    groups:    { title: "Groups",    subtitle: "Create chit groups and assign members" },
    payments:  { title: "Payments",  subtitle: "Record monthly payments and track dues" },
    reports:   { title: "Reports",   subtitle: "Chit schedules, member statements and documents" },
  }[activeTab] || { title: "", subtitle: "" };

  return (
    <div className="min-h-screen bg-background">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ── Sidebar ── */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-sidebar text-sidebar-foreground shadow-xl transition-transform duration-300 lg:translate-x-0 lg:shadow-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm">
            <img src={LOGO_B64} alt="Aknith Chits logo" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold tracking-[0.1em] text-white">AKNITH CHITS</p>
            <p className="truncate text-[11px] text-sidebar-foreground/55">Chit Fund Management</p>
          </div>
          <button
            className="rounded-lg p-1.5 text-sidebar-foreground/60 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-5 h-px bg-sidebar-border" />

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/40">Menu</p>
          {navItems.map((item) => {
            const active = activeTab === item.value;
            return (
              <button
                key={item.value}
                onClick={() => { setActiveTab(item.value); setSidebarOpen(false); }}
                className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground/70 hover:bg-white/5 hover:text-white"
                }`}
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                    active ? "bg-gold text-gold-foreground" : "bg-white/5 text-sidebar-foreground/70 group-hover:text-white"
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                </span>
                <span className="flex-1 text-left">{item.label}</span>
                {item.count != null && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${active ? "bg-white/15 text-white" : "bg-white/5 text-sidebar-foreground/60"}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold text-sm font-semibold text-gold-foreground">
              {userName[0].toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{userName}</p>
              <p className="text-[11px] text-sidebar-foreground/55">{roleLabel}</p>
            </div>
          </div>
          <div className="mt-2 space-y-0.5">
            {isSuperAdmin && (
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-white/5 hover:text-white"
                onClick={openUserMgmt}
              >
                <UserCog className="h-4 w-4" /> Manage users
              </button>
            )}
            <button
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-red-500/15 hover:text-red-100"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" /> Log out
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main column ── */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-md">
          <div className="flex items-center gap-3 px-4 py-4 md:px-8">
            <button
              className="rounded-xl border border-border bg-card p-2 text-foreground shadow-sm lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-semibold md:text-2xl">{pageMeta.title}</h1>
              <p className="hidden truncate text-sm text-muted-foreground sm:block">{pageMeta.subtitle}</p>
            </div>
            <div className="hidden items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground shadow-sm md:flex">
              <CalendarDays className="h-3.5 w-3.5 text-primary" />
              {todayLabel}
            </div>
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-sm"
              title={`${userName} · ${roleLabel}`}
            >
              {userName[0].toUpperCase()}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">

          {/* ── User Management Dialog (super admin only) ── */}
          <Dialog open={showUserMgmt} onOpenChange={o => { if (!o) { setShowUserMgmt(false); setUserForm(null); setEditingUser(null); } }}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Manage Operator Users</DialogTitle>
              </DialogHeader>
              {userForm ? (
                <div className="space-y-4 pt-2">
                  <h3 className="font-semibold">{editingUser ? "Edit Operator" : "New Operator"}</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>Username</Label><Input value={userForm.username} onChange={e => setUserForm(f => ({ ...f, username: e.target.value }))} disabled={!!editingUser} /></div>
                    <div><Label>Display Name</Label><Input value={userForm.displayName || ""} onChange={e => setUserForm(f => ({ ...f, displayName: e.target.value }))} /></div>
                    <div><Label>Password</Label><Input type="password" value={userForm.password} onChange={e => setUserForm(f => ({ ...f, password: e.target.value }))} /></div>
                  </div>
                  <div className="space-y-3 rounded-xl border p-4">
                    <p className="text-sm font-semibold text-stone-700">Permissions</p>
                    {[
                      { key: "clients",  label: "Clients",  actions: ["view","create","edit","delete"] },
                      { key: "groups",   label: "Groups",   actions: ["view","create","edit","delete","manageMembers","editTicket"] },
                      { key: "payments", label: "Payments", actions: ["view","record"] },
                      { key: "reports",  label: "Reports",  actions: ["view","editSchedule","uploadDocs","exportExcel"] },
                    ].map(({ key, label, actions }) => (
                      <div key={key}>
                        <p className="text-xs font-medium text-stone-500 uppercase mb-1">{label}</p>
                        <div className="flex flex-wrap gap-3">
                          {actions.map(action => (
                            <label key={action} className="flex items-center gap-1.5 text-sm cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!userForm.permissions?.[key]?.[action]}
                                onChange={e => setUserForm(f => ({ ...f, permissions: { ...f.permissions, [key]: { ...f.permissions?.[key], [action]: e.target.checked } } }))}
                              />
                              {action.replace(/([A-Z])/g, " $1").replace(/^./, s => s.toUpperCase())}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1 rounded-xl" onClick={() => { setUserForm(null); setEditingUser(null); }}>Cancel</Button>
                    <Button className="flex-1 rounded-xl" onClick={handleSaveUser}>Save</Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2">
                  <Button className="rounded-xl" onClick={() => setUserForm({ username: "", password: "", displayName: "", permissions: JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS)) })}>
                    <Plus className="mr-2 h-4 w-4" /> Add Operator
                  </Button>
                  {userList.length === 0 ? (
                    <p className="text-sm text-stone-400 py-4 text-center">No operators created yet.</p>
                  ) : userList.map(u => (
                    <div key={u._id} className="flex items-center justify-between rounded-xl border p-3">
                      <div>
                        <p className="font-medium text-sm">{u.displayName || u.username}</p>
                        <p className="text-xs text-stone-400">@{u.username}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="ghost" size="icon" onClick={() => { setEditingUser(u); setUserForm({ username: u.username, password: u.password, displayName: u.displayName || "", permissions: JSON.parse(JSON.stringify(u.permissions || DEFAULT_PERMISSIONS)) }); }}>
                          <Pencil className="h-4 w-4 text-blue-500" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setDeleteUserConfirm(u)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DialogContent>
          </Dialog>

          {/* Delete user confirm */}
          <Dialog open={!!deleteUserConfirm} onOpenChange={o => !o && setDeleteUserConfirm(null)}>
            <DialogContent className="max-w-sm">
              <DialogHeader><DialogTitle>Delete Operator?</DialogTitle></DialogHeader>
              <p className="text-sm text-stone-600">Delete operator <span className="font-semibold">{deleteUserConfirm?.displayName || deleteUserConfirm?.username}</span>? They will no longer be able to log in.</p>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setDeleteUserConfirm(null)}>Cancel</Button>
                <Button variant="destructive" className="flex-1 rounded-xl" onClick={handleDeleteUser}>Delete</Button>
              </div>
            </DialogContent>
          </Dialog>

          <TabsContent value="dashboard" className="space-y-6">
            {/* ── Welcome banner ── */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="relative overflow-hidden rounded-3xl bg-sidebar p-6 text-white shadow-lg md:p-8"
            >
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/10" />
              <div className="pointer-events-none absolute -right-4 -top-10 h-48 w-48 rounded-full border border-white/10" />
              <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-gold/15 blur-3xl" />
              <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">{todayLabel}</p>
                  <h2 className="mt-2 text-2xl font-semibold md:text-3xl">{greeting}, {userName.split(" ")[0]}</h2>
                  <p className="mt-2 max-w-md text-sm text-white/70">
                    Here's how collections are tracking across all chit groups.
                  </p>
                </div>
                <div className="w-full rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur md:max-w-sm">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/65">Collection progress</span>
                    <span className="text-lg font-semibold tabular-nums">{collectionPct}%</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15">
                    <div className="h-2 rounded-full bg-gold transition-all" style={{ width: `${collectionPct}%` }} />
                  </div>
                  <div className="mt-2.5 flex justify-between text-xs text-white/70 tabular-nums">
                    <span><span className="font-semibold text-white">{formatCurrency(dashboard.totalCollected)}</span> collected</span>
                    <span>{formatCurrency(dashboard.totalExpected)} expected</span>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* ── KPI cards ── */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { title: "Total Clients", value: dashboard.clients, note: "In the client database", icon: Users, tone: "bg-primary/10 text-primary" },
                { title: "Chit Groups", value: dashboard.groups, note: "Groups currently set up", icon: Layers3, tone: "bg-lime-100 text-lime-800" },
                { title: "Collected", value: formatCurrency(dashboard.totalCollected), note: `${formatCurrency(dashboard.thisMonthTotal)} this month`, icon: Wallet, tone: "bg-amber-100 text-amber-800" },
                { title: "Pending", value: formatCurrency(dashboard.totalPending), note: "Awaiting collection", icon: AlertCircle, tone: "bg-rose-100 text-rose-700" },
              ].map((item, i) => (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * i }}
                >
                  <Card className="h-full rounded-2xl border-0 shadow-sm transition-shadow hover:shadow-md">
                    <CardContent className="flex items-start justify-between gap-4 p-5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{item.title}</p>
                        <h3 className="mt-2 truncate text-2xl font-semibold tabular-nums">{item.value}</h3>
                        <p className="mt-1 truncate text-xs text-muted-foreground">{item.note}</p>
                      </div>
                      <div className={`shrink-0 rounded-xl p-2.5 ${item.tone}`}>
                        <item.icon className="h-5 w-5" />
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* ── Sliding carousel ── */}
              <Card className="lg:col-span-2 gap-0 rounded-2xl border-0 py-0 shadow-sm overflow-hidden" onMouseEnter={() => setDashPaused(true)} onMouseLeave={() => setDashPaused(false)}>
                {/* Slide header tabs */}
                <div className="flex border-b border-border/70 bg-muted/40">
                  {[
                    { label: "Recent Clients", icon: Users },
                    { label: "Recent Payments", icon: IndianRupee },
                    { label: "Group Status", icon: Layers3 },
                  ].map(({ label, icon: Icon }, idx) => (
                    <button
                      key={label}
                      onClick={() => setDashSlide(idx)}
                      className={`flex flex-1 items-center justify-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors ${
                        dashSlide === idx
                          ? "border-primary bg-card text-primary"
                          : "border-transparent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>

                {/* Slide body */}
                <CardContent className="min-h-[18rem] p-0">
                  {/* Slide 0: Recent Clients */}
                  {dashSlide === 0 && (
                    <motion.div key="clients" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="divide-y divide-border/60">
                      {dashboard.recentClients.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                          <Users className="h-8 w-8 text-muted-foreground/40" />
                          <p className="text-sm text-muted-foreground">No clients added yet.</p>
                        </div>
                      ) : dashboard.recentClients.map((c) => (
                        <div key={c._id} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-accent/40">
                          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                            {(c.name || "?")[0].toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{c.name}</p>
                            <p className="text-xs text-muted-foreground">{c.clientCode} · {(c.phones?.[0] || c.phone || "—")}</p>
                          </div>
                          <ArrowRight className="h-4 w-4 text-muted-foreground/40" />
                        </div>
                      ))}
                      {data.clients.length > 6 && (
                        <p className="py-2 text-center text-xs text-muted-foreground">+{data.clients.length - 6} more clients</p>
                      )}
                    </motion.div>
                  )}

                  {/* Slide 1: Recent Payments */}
                  {dashSlide === 1 && (
                    <motion.div key="payments" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="divide-y divide-border/60">
                      {dashboard.recentPayments.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                          <IndianRupee className="h-8 w-8 text-muted-foreground/40" />
                          <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
                        </div>
                      ) : dashboard.recentPayments.map((p) => (
                        <div key={p._id} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-accent/40">
                          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                            <IndianRupee className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{p.clientName}</p>
                            <p className="text-xs text-muted-foreground">{p.groupName} · {p.month} {p.year}</p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-emerald-700">{formatCurrency(Number(p.amount))}</span>
                        </div>
                      ))}
                    </motion.div>
                  )}

                  {/* Slide 2: Groups Status */}
                  {dashSlide === 2 && (
                    <motion.div key="groups" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="divide-y divide-border/60">
                      {dashboard.groupStats.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                          <Layers3 className="h-8 w-8 text-muted-foreground/40" />
                          <p className="text-sm text-muted-foreground">No groups created yet.</p>
                        </div>
                      ) : dashboard.groupStats.map((g) => {
                        const pct = g.expectedCount > 0 ? Math.min(100, Math.round((g.paidCount / g.expectedCount) * 100)) : 0;
                        return (
                          <div key={g._id} className="px-5 py-3.5 transition-colors hover:bg-accent/40">
                            <div className="flex items-center justify-between mb-1.5">
                              <p className="font-medium text-sm">{g.name}</p>
                              <span className="text-xs text-muted-foreground">{g.memberCount} members · {g.durationMonths}m</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                                <div className="h-2 rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs font-medium tabular-nums text-muted-foreground w-9 text-right">{pct}%</span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1 tabular-nums">{g.paidCount} / {g.expectedCount} payments · {formatCurrency(Number(g.monthlyAmount || 0))}/mo</p>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}
                </CardContent>

                {/* Dot navigation */}
                <div className="flex items-center justify-between border-t border-border/60 px-5 py-3">
                  <button onClick={() => setDashSlide((s) => (s + 2) % 3)} className="rounded-lg p-1 transition-colors hover:bg-muted" aria-label="Previous">
                    <ChevronLeft className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <div className="flex gap-2">
                    {[0, 1, 2].map((i) => (
                      <button key={i} onClick={() => setDashSlide(i)} aria-label={`Slide ${i + 1}`} className={`h-2 rounded-full transition-all ${dashSlide === i ? "w-6 bg-primary" : "w-2 bg-border"}`} />
                    ))}
                  </div>
                  <button onClick={() => setDashSlide((s) => (s + 1) % 3)} className="rounded-lg p-1 transition-colors hover:bg-muted" aria-label="Next">
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                </div>
              </Card>

              {/* ── Collection summary panel ── */}
              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader className="pb-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="rounded-lg bg-primary/10 p-1.5 text-primary"><TrendingUp className="h-4 w-4" /></span>
                    Collection Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {[
                    { label: "This Month", value: formatCurrency(dashboard.thisMonthTotal), accent: true },
                    { label: "Collected", value: formatCurrency(dashboard.totalCollected) },
                    { label: "Pending", value: formatCurrency(dashboard.totalPending) },
                    { label: "Total Payments", value: `${dashboard.payments} entries` },
                    { label: "Active Groups", value: `${dashboard.groups} groups` },
                    { label: "Current Year", value: String(currentYear) },
                  ].map(({ label, value, accent }) => (
                    <div
                      key={label}
                      className={`flex items-center justify-between rounded-xl px-3.5 py-3 ${
                        accent ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/70"
                      }`}
                    >
                      <span className={`text-xs font-medium ${accent ? "text-primary-foreground/75" : "text-muted-foreground"}`}>{label}</span>
                      <span className="text-sm font-semibold tabular-nums">{value}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="clients" className="space-y-6">
            {/* Delete client confirmation */}
            <Dialog
              open={!!deleteClientConfirm}
              onOpenChange={(open) => { if (!open) setDeleteClientConfirm(null); }}
            >
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Delete Client</DialogTitle>
                </DialogHeader>
                {deleteClientConfirm && (
                  <div className="space-y-4 pt-1">
                    <div className="rounded-xl bg-stone-50 divide-y divide-stone-200 overflow-hidden text-sm">
                      {deleteClientConfirm.clientCode && (
                        <div className="flex justify-between px-4 py-2.5">
                          <span className="text-stone-500">Client Code</span>
                          <span className="font-mono font-bold">{deleteClientConfirm.clientCode}</span>
                        </div>
                      )}
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Name</span>
                        <span className="font-semibold">{deleteClientConfirm.name}</span>
                      </div>
                      {(deleteClientConfirm.phones?.length ? deleteClientConfirm.phones : [deleteClientConfirm.phone]).filter(Boolean).map((p, i) => (
                        <div key={i} className="flex justify-between px-4 py-2.5">
                          <span className="text-stone-500">{i === 0 ? "Phone" : `Phone ${i + 1}`}</span>
                          <span className="font-semibold">{p}</span>
                        </div>
                      ))}
                      {deleteClientConfirm.email && (
                        <div className="flex justify-between px-4 py-2.5">
                          <span className="text-stone-500">Email</span>
                          <span className="font-semibold">{deleteClientConfirm.email}</span>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-red-500 font-medium">
                      This will permanently delete the client. Payment records linked to this client will remain in the database.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1 rounded-xl"
                        onClick={() => setDeleteClientConfirm(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="destructive"
                        className="flex-1 rounded-xl"
                        onClick={async () => {
                          const id = deleteClientConfirm._id;
                          setDeleteClientConfirm(null);
                          await handleDeleteClient(id);
                        }}
                      >
                        Yes, Delete
                      </Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            {/* Edit client dialog */}
            <Dialog open={!!editClientDialog} onOpenChange={(open) => { if (!open) setEditClientDialog(null); }}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Edit Client</DialogTitle>
                </DialogHeader>
                {editClientForm && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <Label>Client Code</Label>
                      <Input value={editClientForm.clientCode} onChange={(e) => setEditClientForm({ ...editClientForm, clientCode: e.target.value })} />
                    </div>
                    <div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label>First Name <span className="text-red-500">*</span></Label>
                          <Input value={editClientForm.firstName} onChange={(e) => setEditClientForm({ ...editClientForm, firstName: e.target.value })} />
                        </div>
                        <div>
                          <Label>Last Name</Label>
                          <Input value={editClientForm.lastName} onChange={(e) => setEditClientForm({ ...editClientForm, lastName: e.target.value })} />
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">Receipts show the first name only.</p>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label>Phone Number(s)</Label>
                        {editClientForm.phones.length < 3 && (
                          <button type="button" className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                            onClick={() => setEditClientForm({ ...editClientForm, phones: [...editClientForm.phones, ""] })}>
                            + Add number
                          </button>
                        )}
                      </div>
                      <div className="space-y-2">
                        {editClientForm.phones.map((ph, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <Input
                              value={ph}
                              maxLength={10}
                              inputMode="numeric"
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                                const updated = [...editClientForm.phones];
                                updated[idx] = val;
                                setEditClientForm({ ...editClientForm, phones: updated });
                              }}
                              placeholder={idx === 0 ? "Primary (10 digits)" : `Alternate ${idx}`}
                              className={ph && ph.length !== 10 ? "border-red-400" : ""}
                            />
                            {ph.length > 0 && ph.length !== 10 && <span className="text-xs text-red-500 whitespace-nowrap">{ph.length}/10</span>}
                            {idx > 0 && (
                              <button type="button" className="text-stone-400 hover:text-red-500"
                                onClick={() => setEditClientForm({ ...editClientForm, phones: editClientForm.phones.filter((_, i) => i !== idx) })}>
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <Label>Email</Label>
                      <Input value={editClientForm.email} onChange={(e) => setEditClientForm({ ...editClientForm, email: e.target.value })} />
                    </div>
                    <div>
                      <Label>Address</Label>
                      <Input value={editClientForm.address} onChange={(e) => setEditClientForm({ ...editClientForm, address: e.target.value })} />
                    </div>
                    <div>
                      <Label>Notes</Label>
                      <Input value={editClientForm.notes} onChange={(e) => setEditClientForm({ ...editClientForm, notes: e.target.value })} />
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setEditClientDialog(null)}>Cancel</Button>
                      <Button className="flex-1 rounded-xl" onClick={handleSaveEditClient}>Save Changes</Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
              {canDo("clients","create") && (
              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader>
                  <CardTitle>Add Client</CardTitle>
                  <CardDescription>
                    Clients must be created here before adding to any group
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Client Code</Label>
                    <Input
                      value={clientForm.clientCode}
                      onChange={(e) =>
                        setClientForm({
                          ...clientForm,
                          clientCode: e.target.value,
                        })
                      }
                      placeholder="CL003"
                    />
                  </div>
                  <div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>First Name <span className="text-red-500">*</span></Label>
                        <Input
                          value={clientForm.firstName}
                          onChange={(e) =>
                            setClientForm({ ...clientForm, firstName: e.target.value })
                          }
                          placeholder="First name"
                        />
                      </div>
                      <div>
                        <Label>Last Name</Label>
                        <Input
                          value={clientForm.lastName}
                          onChange={(e) =>
                            setClientForm({ ...clientForm, lastName: e.target.value })
                          }
                          placeholder="Last name"
                        />
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Receipts show the first name only.</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Label>Phone Number(s)</Label>
                      {clientForm.phones.length < 3 && (
                        <button
                          type="button"
                          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
                          onClick={() =>
                            setClientForm({ ...clientForm, phones: [...clientForm.phones, ""] })
                          }
                        >
                          <span className="text-base leading-none">+</span> Add number
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {clientForm.phones.map((ph, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Input
                            value={ph}
                            maxLength={10}
                            inputMode="numeric"
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                              const updated = [...clientForm.phones];
                              updated[idx] = val;
                              setClientForm({ ...clientForm, phones: updated });
                            }}
                            placeholder={idx === 0 ? "Primary (10 digits)" : `Alternate ${idx}`}
                            className={ph && ph.length !== 10 ? "border-red-400 focus-visible:ring-red-400" : ""}
                          />
                          {ph.length > 0 && ph.length !== 10 && (
                            <span className="text-xs text-red-500 whitespace-nowrap">{ph.length}/10</span>
                          )}
                          {idx > 0 && (
                            <button
                              type="button"
                              className="text-stone-400 hover:text-red-500 transition-colors"
                              onClick={() => {
                                const updated = clientForm.phones.filter((_, i) => i !== idx);
                                setClientForm({ ...clientForm, phones: updated });
                              }}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label>Email</Label>
                    <Input
                      value={clientForm.email}
                      onChange={(e) =>
                        setClientForm({ ...clientForm, email: e.target.value })
                      }
                      placeholder="client@example.com"
                    />
                  </div>
                  <div>
                    <Label>Address</Label>
                    <Input
                      value={clientForm.address}
                      onChange={(e) =>
                        setClientForm({
                          ...clientForm,
                          address: e.target.value,
                        })
                      }
                      placeholder="City / Address"
                    />
                  </div>
                  <div>
                    <Label>Notes</Label>
                    <Textarea
                      value={clientForm.notes}
                      onChange={(e) =>
                        setClientForm({ ...clientForm, notes: e.target.value })
                      }
                      placeholder="Optional notes"
                    />
                  </div>
                  <Button
                    className="w-full rounded-xl"
                    onClick={handleAddClient}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Add Client
                  </Button>
                </CardContent>
              </Card>
              )}

              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <CardTitle>Client Database</CardTitle>
                    <CardDescription>
                      Search, review, and maintain all registered clients
                    </CardDescription>
                  </div>
                  <div className="relative w-full md:w-72">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-stone-400" />
                    <Input
                      className="pl-9"
                      placeholder="Search by name, code, phone"
                      value={searchClient}
                      onChange={(e) => setSearchClient(e.target.value)}
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-2xl border min-h-[1000px]">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Code</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Phone</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Address</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredClients.length > 0 ? (
                          filteredClients.map((client) => (
                            <TableRow key={client._id}>
                              <TableCell className="font-medium">
                                {client.clientCode}
                              </TableCell>
                              <TableCell>{client.name}</TableCell>
                              <TableCell>
                                <div className="space-y-0.5">
                                  {(client.phones?.length ? client.phones : [client.phone]).filter(Boolean).map((p, i) => (
                                    <div key={i} className="text-sm">
                                      {i > 0 && <span className="text-stone-400 text-xs mr-1">Alt:</span>}
                                      {p}
                                    </div>
                                  ))}
                                </div>
                              </TableCell>
                              <TableCell>{client.email || "-"}</TableCell>
                              <TableCell>{client.address || "-"}</TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  {canDo("clients","edit") && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => {
                                      setEditClientDialog(client);
                                      setEditClientForm({
                                        clientCode: client.clientCode || "",
                                        firstName: client.firstName ?? client.name ?? "",
                                        lastName: client.lastName ?? "",
                                        phones: client.phones?.length ? [...client.phones] : [client.phone || ""],
                                        email: client.email || "",
                                        address: client.address || "",
                                        notes: client.notes || "",
                                      });
                                    }}
                                  >
                                    <Pencil className="h-4 w-4 text-blue-500" />
                                  </Button>
                                  )}
                                  {canDo("clients","delete") && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setDeleteClientConfirm(client)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell
                              colSpan={6}
                              className="text-center text-stone-500"
                            >
                              No clients found.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="groups" className="space-y-6">
            {/* Remove client from group confirmation */}
            <Dialog
              open={!!removeClientConfirm}
              onOpenChange={(open) => { if (!open) setRemoveClientConfirm(null); }}
            >
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Remove Client from Group</DialogTitle>
                </DialogHeader>
                {removeClientConfirm && (
                  <div className="space-y-4 pt-1">
                    <div className="rounded-xl bg-stone-50 divide-y divide-stone-200 overflow-hidden text-sm">
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Client</span>
                        <span className="font-semibold">{removeClientConfirm.clientName}</span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Ticket No</span>
                        <span className="font-mono font-semibold">{removeClientConfirm.ticketNo}</span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Group</span>
                        <span className="font-semibold">{removeClientConfirm.groupName}</span>
                      </div>
                    </div>
                    <p className="text-sm text-stone-500">
                      This will remove the client from the group. Existing payment records will not be deleted.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1 rounded-xl"
                        onClick={() => setRemoveClientConfirm(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="destructive"
                        className="flex-1 rounded-xl"
                        onClick={async () => {
                          const { groupId, memberId } = removeClientConfirm;
                          setRemoveClientConfirm(null);
                          await handleRemoveClientFromGroup(groupId, memberId);
                        }}
                      >
                        Yes, Remove
                      </Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            {/* Delete group confirmation */}
            <Dialog
              open={!!deleteGroupConfirm}
              onOpenChange={(open) => { if (!open) setDeleteGroupConfirm(null); }}
            >
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Delete Group</DialogTitle>
                </DialogHeader>
                {deleteGroupConfirm && (
                  <div className="space-y-4 pt-1">
                    <div className="rounded-xl bg-stone-50 divide-y divide-stone-200 overflow-hidden text-sm">
                      {deleteGroupConfirm.groupNumber && (
                        <div className="flex justify-between px-4 py-2.5">
                          <span className="text-stone-500">Group Number</span>
                          <span className="font-mono font-bold text-blue-700">#{deleteGroupConfirm.groupNumber}</span>
                        </div>
                      )}
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Group Name</span>
                        <span className="font-semibold">{deleteGroupConfirm.name}</span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Monthly Amount</span>
                        <span className="font-semibold">{formatCurrency(deleteGroupConfirm.monthlyAmount)}</span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Duration</span>
                        <span className="font-semibold">{deleteGroupConfirm.durationMonths} months</span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-stone-500">Members</span>
                        <span className="font-semibold">{getGroupMembers(deleteGroupConfirm).length}</span>
                      </div>
                    </div>
                    <p className="text-sm text-red-500 font-medium">
                      This will permanently delete the group. Payment records linked to this group will remain in the database.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1 rounded-xl"
                        onClick={() => setDeleteGroupConfirm(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="destructive"
                        className="flex-1 rounded-xl"
                        onClick={async () => {
                          const id = deleteGroupConfirm._id;
                          setDeleteGroupConfirm(null);
                          await handleDeleteGroup(id);
                        }}
                      >
                        Yes, Delete
                      </Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            {/* Edit group dialog */}
            <Dialog open={!!editGroupDialog} onOpenChange={(open) => { if (!open) setEditGroupDialog(null); }}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Edit Group</DialogTitle>
                </DialogHeader>
                {editGroupForm && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <Label>Group Number</Label>
                      <Input className="font-mono" value={editGroupForm.groupNumber} onChange={(e) => setEditGroupForm({ ...editGroupForm, groupNumber: e.target.value })} />
                    </div>
                    <div>
                      <Label>Group Name</Label>
                      <Input value={editGroupForm.name} onChange={(e) => setEditGroupForm({ ...editGroupForm, name: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>Monthly Amount (₹)</Label>
                        <Input type="number" value={editGroupForm.monthlyAmount} onChange={(e) => setEditGroupForm({ ...editGroupForm, monthlyAmount: e.target.value })} />
                      </div>
                      <div>
                        <Label>Duration (months)</Label>
                        <Input type="number" value={editGroupForm.durationMonths} onChange={(e) => setEditGroupForm({ ...editGroupForm, durationMonths: e.target.value })} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>Start Month</Label>
                        <Select value={editGroupForm.startMonth} onValueChange={(v) => setEditGroupForm({ ...editGroupForm, startMonth: v })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>{MONTHS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Start Year</Label>
                        <Input type="number" value={editGroupForm.startYear} onChange={(e) => setEditGroupForm({ ...editGroupForm, startYear: e.target.value })} />
                      </div>
                    </div>
                    <div>
                      <Label>Admin Fee — 1st Month Only (₹)</Label>
                      <Input type="number" value={editGroupForm.adminFeeAmount} onChange={(e) => setEditGroupForm({ ...editGroupForm, adminFeeAmount: e.target.value })} placeholder="0" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>PSO No</Label>
                        <Input value={editGroupForm.psoNo || ""} onChange={(e) => setEditGroupForm({ ...editGroupForm, psoNo: e.target.value })} placeholder="e.g. 14/2026" />
                      </div>
                      <div>
                        <Label>Comm No</Label>
                        <Input value={editGroupForm.commNo || ""} onChange={(e) => setEditGroupForm({ ...editGroupForm, commNo: e.target.value })} placeholder="e.g. 16/2026" />
                      </div>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setEditGroupDialog(null)}>Cancel</Button>
                      <Button className="flex-1 rounded-xl" onClick={handleSaveEditGroup}>Save Changes</Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
              <div className="space-y-6">
                <Card className="rounded-2xl border-0 shadow-sm">
                  <CardHeader>
                    <CardTitle>Create Group</CardTitle>
                    <CardDescription>
                      Define monthly amount and one-year cycle
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* 1. Group Name */}
                    <div>
                      <Label>Group Name</Label>
                      <Input
                        value={groupForm.name}
                        onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                        placeholder="Silver Batch A"
                      />
                    </div>
                    {/* 2. Group Number */}
                    <div>
                      <Label>
                        Group Number{" "}
                        <span className="text-xs font-normal text-stone-400">(unique ID, e.g. 10001)</span>
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          value={groupForm.groupNumber}
                          onChange={(e) => setGroupForm({ ...groupForm, groupNumber: e.target.value })}
                          placeholder="e.g. 10001"
                          className="font-mono"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          onClick={() => {
                            const nums = data.groups
                              .map((g) => parseInt(g.groupNumber, 10))
                              .filter((n) => !isNaN(n));
                            const next = nums.length > 0 ? Math.max(...nums) + 1 : 10001;
                            setGroupForm({ ...groupForm, groupNumber: String(next) });
                          }}
                        >
                          Auto
                        </Button>
                      </div>
                    </div>
                    {/* 3. PSO No / Comm No */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label>PSO No <span className="text-red-500">*</span></Label>
                        <Input
                          value={groupForm.psoNo}
                          onChange={(e) => setGroupForm({ ...groupForm, psoNo: e.target.value })}
                          placeholder="e.g. 14/2026"
                        />
                      </div>
                      <div>
                        <Label>Comm No <span className="text-red-500">*</span></Label>
                        <Input
                          value={groupForm.commNo}
                          onChange={(e) => setGroupForm({ ...groupForm, commNo: e.target.value })}
                          placeholder="e.g. 16/2026"
                        />
                      </div>
                    </div>
                    {/* 4. Monthly Amount */}
                    <div>
                      <Label>Monthly Amount</Label>
                      <Input
                        type="number"
                        value={groupForm.monthlyAmount}
                        onChange={(e) => setGroupForm({ ...groupForm, monthlyAmount: e.target.value })}
                        placeholder="5000"
                      />
                    </div>
                    {/* 5. Duration */}
                    <div>
                      <Label>Duration in Months</Label>
                      <Input
                        type="number"
                        value={groupForm.durationMonths}
                        onChange={(e) => setGroupForm({ ...groupForm, durationMonths: e.target.value })}
                        placeholder="12"
                      />
                    </div>
                    {/* 6. Start Month / Start Year */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label>Start Month</Label>
                        <Select
                          value={groupForm.startMonth}
                          onValueChange={(value) => setGroupForm({ ...groupForm, startMonth: value })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {MONTHS.map((month) => (
                              <SelectItem key={month} value={month}>{month}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Start Year</Label>
                        <Input
                          type="number"
                          value={groupForm.startYear}
                          onChange={(e) => setGroupForm({ ...groupForm, startYear: e.target.value })}
                          placeholder={String(currentYear)}
                        />
                      </div>
                    </div>
                    {/* 7. Admin Fee */}
                    <div>
                      <Label>Admin Fee — 1st Month Only (₹)</Label>
                      <Input
                        type="number"
                        value={groupForm.adminFeeAmount}
                        onChange={(e) => setGroupForm({ ...groupForm, adminFeeAmount: e.target.value })}
                        placeholder="0"
                      />
                    </div>
                    <Button className="w-full rounded-xl" onClick={handleAddGroup}>
                      Create Group
                    </Button>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-0 shadow-sm">
                  <CardHeader>
                    <CardTitle>Add Existing Clients to Group</CardTitle>
                    <CardDescription>
                      Only clients from the client database can be assigned
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>Select Group</Label>
                      <Select
                        value={selectedGroupId}
                        onValueChange={setSelectedGroupId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Choose group" />
                        </SelectTrigger>
                        <SelectContent>
                          {data.groups.map((group) => (
                            <SelectItem key={group._id} value={group._id}>
                              {group.groupNumber ? `#${group.groupNumber} — ` : ""}{group.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                      <Input
                        className="pl-9"
                        placeholder="Search client by name or code…"
                        value={searchAssignClient}
                        onChange={(e) => setSearchAssignClient(e.target.value)}
                      />
                    </div>
                    <div className="h-[500px] space-y-3 overflow-auto rounded-2xl border p-4">
                      {data.clients.length > 0 ? (
                        data.clients
                          .filter((c) => {
                            const q = searchAssignClient.toLowerCase();
                            return !q ||
                              (c.name || "").toLowerCase().includes(q) ||
                              (c.clientCode || "").toLowerCase().includes(q);
                          })
                          .map((client) => (
                          <div
                            key={client._id}
                            className="flex items-center gap-3"
                          >
                            <Checkbox
                              checked={selectedClientIds.includes(client._id)}
                              onCheckedChange={(checked) => {
                                setSelectedClientIds((prev) =>
                                  checked
                                    ? [...prev, client._id]
                                    : prev.filter((id) => id !== client._id),
                                );
                              }}
                            />
                            <div>
                              <p className="text-sm font-medium">
                                {client.name}
                              </p>
                              <p className="text-xs text-stone-500">
                                {client.clientCode} • {client.phones?.[0] || client.phone || "—"}
                                {(() => {
                                  const held = getGroupMembers(data.groups.find((g) => g._id === selectedGroupId))
                                    .filter((m) => m.clientId === client._id).length;
                                  return held > 0 ? (
                                    <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                                      In group · {held} ticket{held > 1 ? "s" : ""}
                                    </span>
                                  ) : null;
                                })()}
                              </p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-sm text-stone-500">
                          Add clients first.
                        </p>
                      )}
                    </div>
                    {canDo("groups","manageMembers") && (
                    <Button
                      className="w-full rounded-xl"
                      onClick={assignClientsToGroup}
                    >
                      Assign Selected Clients
                    </Button>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <CardTitle>Group Management</CardTitle>
                    <CardDescription>
                      Track group structure and member count
                    </CardDescription>
                  </div>
                  <div className="relative w-full md:w-72">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-stone-400" />
                    <Input
                      className="pl-9"
                      placeholder="Search group name"
                      value={searchGroup}
                      onChange={(e) => setSearchGroup(e.target.value)}
                    />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {filteredGroups.map((group) => {
                    const members = resolveMembers(group, data.clients);
                    const groupCollected = data.payments
                      .filter((p) => p.groupId === group._id)
                      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
                    const expectedPerMonth = Number(group.monthlyAmount || 0) * members.length;
                    const totalExpectedGroup = expectedPerMonth * Number(group.durationMonths || 0);
                    const groupPending = totalExpectedGroup - groupCollected;
                    return (
                      <div key={group._id} className="rounded-2xl border p-5">
                        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-lg font-semibold">{group.name}</h3>
                              {group.groupNumber && (
                                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-mono font-bold text-blue-700 border border-blue-200">
                                  #{group.groupNumber}
                                </span>
                              )}
                              {group.psoNo && (
                                <span className="rounded-md bg-purple-50 px-2 py-0.5 text-xs font-mono font-semibold text-purple-700 border border-purple-200">
                                  PSO: {group.psoNo}
                                </span>
                              )}
                              {group.commNo && (
                                <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-mono font-semibold text-teal-700 border border-teal-200">
                                  Comm: {group.commNo}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Badge variant="secondary">
                                Monthly: {formatCurrency(group.monthlyAmount)}
                              </Badge>
                              <Badge variant="secondary">
                                Duration: {group.durationMonths} months
                              </Badge>
                              <Badge variant="secondary">
                                Members: {members.length}
                              </Badge>
                              <Badge className="rounded-full bg-green-100 text-green-800 hover:bg-green-100">
                                Collected: {formatCurrency(groupCollected)}
                              </Badge>
                              <Badge className="rounded-full bg-orange-100 text-orange-800 hover:bg-orange-100">
                                Pending: {formatCurrency(groupPending)}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            {canDo("groups","edit") && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setEditGroupDialog(group);
                                setEditGroupForm({
                                  groupNumber: group.groupNumber || "",
                                  name: group.name || "",
                                  monthlyAmount: String(group.monthlyAmount || ""),
                                  durationMonths: String(group.durationMonths || "12"),
                                  startMonth: group.startMonth || "January",
                                  startYear: String(group.startYear || currentYear),
                                  adminFeeAmount: String(group.adminFeeAmount || ""),
                                });
                              }}
                            >
                              <Pencil className="h-4 w-4 text-blue-500" />
                            </Button>
                            )}
                            {canDo("groups","delete") && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteGroupConfirm(group)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                            )}
                          </div>
                        </div>
                        <div className="mt-4">
                          <p className="mb-2 text-sm font-medium text-stone-700">Assigned Clients</p>
                          {members.length === 0 ? (
                            <p className="text-sm text-stone-400 py-3">No clients assigned yet.</p>
                          ) : (
                            <div className="overflow-x-auto rounded-xl border">
                              <Table>
                                <TableHeader>
                                  <TableRow className="bg-stone-50">
                                    <TableHead className="w-16 text-xs">S No</TableHead>
                                    <TableHead className="text-xs">Client Name</TableHead>
                                    <TableHead className="text-xs">Ticket No</TableHead>
                                    <TableHead className="text-xs">Phone</TableHead>
                                    <TableHead className="text-xs">Documents</TableHead>
                                    {canDo("groups","manageMembers") && <TableHead className="w-10 text-xs"></TableHead>}
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {members.map((member, mIdx) => {
                                    // Documents belong to the ticket; older ones (client only) show on the client's first ticket.
                                    const clientDocs = (group.clientDocs || []).filter((d) =>
                                      d.memberId
                                        ? d.memberId === member._id
                                        : d.clientId === member.clientId && members.find((x) => x.clientId === member.clientId)?._id === member._id
                                    );
                                    const isGrpDragOver = grpDragOver.groupId === group._id && grpDragOver.idx === mIdx;
                                    return (
                                      <TableRow
                                        key={member._id}
                                        draggable
                                        onDragStart={() => { grpDragRef.current = { groupId: group._id, fromIdx: mIdx }; }}
                                        onDragOver={(e) => { e.preventDefault(); setGrpDragOver({ groupId: group._id, idx: mIdx }); }}
                                        onDragLeave={() => setGrpDragOver({ groupId: null, idx: null })}
                                        onDrop={() => handleGroupClientDrop(group, mIdx)}
                                        onDragEnd={() => { setGrpDragOver({ groupId: null, idx: null }); grpDragRef.current = { groupId: null, fromIdx: null }; }}
                                        className={isGrpDragOver ? "bg-blue-50 border-t-2 border-blue-400" : ""}
                                      >
                                        <TableCell className="w-12 text-center select-none cursor-grab active:cursor-grabbing">
                                          <div className="flex items-center justify-center gap-0.5 text-stone-400">
                                            <GripVertical className="h-3 w-3" />
                                            <span className="font-mono text-sm font-semibold text-stone-600">{mIdx + 1}</span>
                                          </div>
                                        </TableCell>
                                        <TableCell className="font-medium text-sm">{member.client.name}</TableCell>
                                        <TableCell>
                                          <TicketCell
                                            value={member.ticketNo}
                                            canEdit={canDo("groups","editTicket")}
                                            onSave={(t) => handleSaveTicket(group._id, member._id, t)}
                                          />
                                        </TableCell>
                                        <TableCell className="text-sm text-stone-500">{(member.client.phones?.[0] || member.client.phone || "—")}</TableCell>
                                        <TableCell>
                                          <div className="flex flex-col gap-1">
                                            {clientDocs.map((doc) => (
                                              <div key={doc._id} className="flex items-center gap-1.5">
                                                <a
                                                  href={`${API}/uploads/${doc.filename}`}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="max-w-[140px] truncate text-xs text-blue-500 hover:underline"
                                                  title={doc.name}
                                                >
                                                  {doc.name}
                                                </a>
                                                {isSuperAdmin && (
                                                  <button
                                                    title="Delete document"
                                                    onClick={() => setDocDelete({ kind: "client", parentId: group._id, docId: doc._id, docName: doc.name })}
                                                  >
                                                    <X className="h-3 w-3 text-red-400 hover:text-red-600" />
                                                  </button>
                                                )}
                                              </div>
                                            ))}
                                            {isSuperAdmin && (
                                              <label className="flex cursor-pointer items-center gap-1 text-xs text-blue-500 hover:underline w-fit">
                                                <Plus className="h-3 w-3" />
                                                Upload
                                                <input
                                                  type="file"
                                                  multiple
                                                  className="hidden"
                                                  onChange={async (e) => {
                                                    const files = e.target.files;
                                                    if (!files || files.length === 0) return;
                                                    const fd = new FormData();
                                                    Array.from(files).forEach((f) => fd.append("documents", f));
                                                    const updated = await uploadGroupClientDocs(group._id, member, fd);
                                                    setData((prev) => ({ ...prev, groups: prev.groups.map((g) => g._id === group._id ? updated : g) }));
                                                    e.target.value = "";
                                                  }}
                                                />
                                              </label>
                                            )}
                                          </div>
                                        </TableCell>
                                        {canDo("groups","manageMembers") && (
                                          <TableCell className="text-center">
                                            <button
                                              title="Remove from group"
                                              onClick={() => setRemoveClientConfirm({ groupId: group._id, groupName: group.name, memberId: member._id, clientName: member.client.name, ticketNo: member.ticketNo || "—" })}
                                            >
                                              <X className="h-4 w-4 text-stone-300 hover:text-red-500 transition-colors" />
                                            </button>
                                          </TableCell>
                                        )}
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </div>

                        {/* Group Reference Documents */}
                        <div className="mt-4 border-t pt-4">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-sm font-medium text-stone-700">Group Documents</p>
                            {isSuperAdmin && (
                              <label className="flex cursor-pointer items-center gap-1 text-xs text-blue-500 hover:underline">
                                <Plus className="h-3 w-3" />
                                Upload
                                <input
                                  type="file"
                                  multiple
                                  className="hidden"
                                  onChange={async (e) => {
                                    const files = e.target.files;
                                    if (!files || files.length === 0) return;
                                    const fd = new FormData();
                                    Array.from(files).forEach((f) => fd.append("documents", f));
                                    const updated = await uploadGroupDocs(group._id, fd);
                                    setData((prev) => ({ ...prev, groups: prev.groups.map((g) => g._id === group._id ? updated : g) }));
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            )}
                          </div>
                          {(group.groupDocs || []).length === 0 ? (
                            <p className="text-xs text-stone-400">No documents uploaded yet.</p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {(group.groupDocs || []).map((doc) => (
                                <div key={doc._id} className="flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5">
                                  <a
                                    href={`${API}/uploads/${doc.filename}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="max-w-[180px] truncate text-xs text-blue-600 hover:underline"
                                    title={doc.name}
                                  >
                                    {doc.name}
                                  </a>
                                  {isSuperAdmin && (
                                    <button
                                      title="Delete document"
                                      onClick={() => setDocDelete({ kind: "group", parentId: group._id, docId: doc._id, docName: doc.name })}
                                    >
                                      <X className="h-3 w-3 text-red-400 hover:text-red-600" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredGroups.length === 0 && (
                    <div className="rounded-2xl border border-dashed p-10 text-center text-stone-500">
                      No groups found.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="payments" className="space-y-6">
            {/* Payment confirmation dialog */}
            <Dialog open={confirmPayDialog} onOpenChange={setConfirmPayDialog}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>{existingPayment ? "Confirm Payment Update" : "Confirm Payment"}</DialogTitle>
                </DialogHeader>
                {(() => {
                  const grp = data.groups.find((g) => g._id === paymentForm.groupId);
                  const cli = data.clients.find((c) => c._id === paymentForm.clientId);
                  const ticket = groupMembers.find((m) => m._id === paymentForm.memberId);
                  const snap = existingPayment;
                  const changed = (field) => snap && String(snap[field] || "") !== String(paymentForm[field] || "");
                  const Row = ({ label, before, after, highlight }) => (
                    <div className={`flex justify-between px-4 py-2.5 ${highlight ? "bg-amber-50" : ""}`}>
                      <span className="text-stone-500 shrink-0">{label}</span>
                      <div className="flex items-center gap-2 text-right">
                        {snap && highlight && <span className="text-xs line-through text-stone-400">{before}</span>}
                        <span className={`font-medium ${highlight ? "text-amber-700 font-semibold" : ""}`}>{after}</span>
                      </div>
                    </div>
                  );
                  return (
                    <div className="space-y-4 pt-1">
                      {snap && (
                        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 border border-amber-200">
                          Changed fields are highlighted with the old value crossed out.
                        </p>
                      )}
                      <div className="rounded-xl bg-stone-50 divide-y divide-stone-200 overflow-hidden text-sm">
                        {snap?.receiptNo && <Row label="Receipt No" after={snap.receiptNo} />}
                        <Row label="Client" after={cli?.name || "—"} />
                        <Row label="Ticket No" after={ticket?.ticketNo || "—"} />
                        <Row label="Group" after={grp?.name || "—"} />
                        <Row label="Installment" after={`${paymentForm.month} ${paymentForm.year}`} />
                        <Row label="Amount"
                          before={snap ? formatCurrency(Number(snap.amount)) : ""}
                          after={formatCurrency(Number(paymentForm.amount) || 0)}
                          highlight={changed("amount")} />
                        <Row label="Payment Mode"
                          before={snap?.mode}
                          after={paymentForm.mode}
                          highlight={changed("mode")} />
                        {(paymentForm.transactionId || snap?.transactionId) && (
                          <Row
                            label={paymentForm.mode === "Cheque" ? "Cheque No." : "Transaction ID"}
                            before={snap?.transactionId || "—"}
                            after={paymentForm.transactionId || "—"}
                            highlight={changed("transactionId")} />
                        )}
                        <Row label="Date"
                          before={snap?.paymentDate}
                          after={paymentForm.paymentDate}
                          highlight={changed("paymentDate")} />
                        {(paymentForm.remark || snap?.remark) && (
                          <Row label="Remark"
                            before={snap?.remark || "—"}
                            after={paymentForm.remark || "—"}
                            highlight={changed("remark")} />
                        )}
                      </div>
                      <div className="flex gap-2">
                        <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setConfirmPayDialog(false)}>
                          Cancel
                        </Button>
                        <Button
                          className={`flex-1 rounded-xl ${paymentAddMode === "balance" ? "bg-green-600 hover:bg-green-700" : snap ? "bg-amber-500 hover:bg-amber-600" : ""}`}
                          onClick={async () => {
                            // In balance mode always create a new record, never update
                            const ep = paymentAddMode === "balance" ? null : existingPayment;
                            setConfirmPayDialog(false);
                            await recordPayment(ep);
                            if (paymentAddMode === "balance") setPaymentAddMode("update");
                          }}
                        >
                          {paymentAddMode === "balance" ? "Confirm Balance Payment" : snap ? "Yes, Update" : "Confirm & Save"}
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </DialogContent>
            </Dialog>

            <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader>
                  <CardTitle>Record Monthly Payment</CardTitle>
                  <CardDescription>
                    Store month-wise payment details for each client
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Group</Label>
                    <Select
                      value={paymentForm.groupId}
                      onValueChange={(value) => {
                        const group = data.groups.find(g => g._id === value);
                        let firstMonth = "January", firstYear = String(currentYear);
                        if (group) {
                          firstMonth = group.startMonth || "January";
                          firstYear = String(group.startYear || currentYear);
                        }
                        setPaymentForm({
                          ...paymentForm,
                          groupId: value,
                          clientId: "",
                          memberId: "",
                          month: firstMonth,
                          year: firstYear,
                        })
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose group" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.groups.map((group) => (
                          <SelectItem key={group._id} value={group._id}>
                            {group.groupNumber ? `#${group.groupNumber} — ` : ""}{group.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {paymentForm.groupId && (() => {
                      const g = data.groups.find((x) => x._id === paymentForm.groupId);
                      return (
                        <button
                          type="button"
                          className="mt-1 text-xs text-blue-500 hover:underline"
                          onClick={() => {
                            setReportSearch(g?.name || "");
                            setActiveTab("reports");
                          }}
                        >
                          View Report for {g?.name} ↗
                        </button>
                      );
                    })()}
                  </div>
                  <div>
                    <Label>Client / Ticket</Label>
                    <Select
                      value={paymentForm.memberId}
                      onValueChange={(value) => {
                        const m = groupMembers.find((x) => x._id === value);
                        setPaymentForm({ ...paymentForm, memberId: value, clientId: m?.clientId || "" });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose client ticket" />
                      </SelectTrigger>
                      <SelectContent>
                        {groupMembers.map((m) => (
                          <SelectItem key={m._id} value={m._id}>
                            {m.client.name} · {ticketLabel(m)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Installment Period</Label>
                    <Select
                      value={paymentForm.month && paymentForm.year ? `${paymentForm.month}-${paymentForm.year}` : ""}
                      onValueChange={(value) => {
                        const [m, y] = value.split('-');
                        setPaymentForm({ ...paymentForm, month: m, year: y });
                      }}
                      disabled={!paymentForm.groupId}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={paymentForm.groupId ? "Select installment" : "Select a group first"} />
                      </SelectTrigger>
                      <SelectContent>
                        {selectedGroupTimeline.map((t, idx) => (
                          <SelectItem key={`${t.month}-${t.year}`} value={`${t.month}-${t.year}`}>
                            {`Installment ${idx + 1} (${t.label})`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Amount</Label>
                    <Input
                      type="number"
                      value={paymentForm.amount}
                      onChange={(e) =>
                        setPaymentForm({
                          ...paymentForm,
                          amount: e.target.value,
                        })
                      }
                      placeholder="5000"
                    />
                  </div>
                  <div>
                    <Label>Payment Date</Label>
                    <Input
                      type="date"
                      value={paymentForm.paymentDate}
                      onChange={(e) =>
                        setPaymentForm({
                          ...paymentForm,
                          paymentDate: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label>Mode</Label>
                    <Select
                      value={paymentForm.mode}
                      onValueChange={(value) =>
                        setPaymentForm({ ...paymentForm, mode: value, transactionId: "" })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Cash">Cash</SelectItem>
                        <SelectItem value="UPI">UPI</SelectItem>
                        <SelectItem value="Bank Transfer">
                          Bank Transfer
                        </SelectItem>
                        <SelectItem value="Cheque">Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {["UPI", "Bank Transfer", "Cheque"].includes(paymentForm.mode) && (
                    <div>
                      <Label>
                        {paymentForm.mode === "UPI" && "UPI Transaction ID"}
                        {paymentForm.mode === "Bank Transfer" && "Bank Reference / Transaction ID"}
                        {paymentForm.mode === "Cheque" && "Cheque Number"}
                        <span className="ml-1 text-red-500">*</span>
                      </Label>
                      <Input
                        value={paymentForm.transactionId}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, transactionId: e.target.value })
                        }
                        placeholder={
                          paymentForm.mode === "UPI"
                            ? "e.g. 123456789012"
                            : paymentForm.mode === "Bank Transfer"
                            ? "e.g. REF0012345"
                            : "e.g. 004521"
                        }
                      />
                    </div>
                  )}
                  <div>
                    <Label>Remark</Label>
                    <Textarea
                      value={paymentForm.remark}
                      onChange={(e) =>
                        setPaymentForm({
                          ...paymentForm,
                          remark: e.target.value,
                        })
                      }
                      placeholder="Optional remark"
                    />
                  </div>
                  {/* ── Payment status banners ── */}
                  {(() => {
                    const totalPaid = allSlotPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
                    const isPartial = allSlotPayments.length > 0 && selectedSlotScheduled && totalPaid < selectedSlotScheduled;
                    const balance = isPartial ? selectedSlotScheduled - totalPaid : 0;

                    if (paymentAddMode === "balance") {
                      return (
                        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold">Adding balance payment</span> — amount pre-filled with pending balance.
                            <br/>Total paid so far: <span className="font-semibold">{formatCurrency(totalPaid)}</span> · Balance: <span className="font-semibold">{formatCurrency(balance)}</span>
                          </div>
                          <button className="shrink-0 text-blue-600 underline font-medium" onClick={() => {
                            setPaymentAddMode("update");
                            setPaymentForm(prev => ({
                              ...prev,
                              amount: existingPayment ? String(existingPayment.amount) : "",
                              remark: existingPayment?.remark || "",
                            }));
                          }}>Cancel</button>
                        </div>
                      );
                    }

                    if (existingPayment && isSuperAdmin) {
                      return (
                        <div className="space-y-2">
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            <span className="font-semibold">
                              {editTargetPaymentId && allSlotPayments.length > 1
                                ? `Editing Payment ${allSlotPayments.findIndex(p => p._id === editTargetPaymentId) + 1} of ${allSlotPayments.length}.`
                                : "Existing payment found."}
                            </span>{" "}
                            Fields pre-filled — modify and save to update.
                            {allSlotPayments.length > 1 && (
                              <span className="ml-1">(total {formatCurrency(totalPaid)})</span>
                            )}
                          </div>
                          {isPartial && (
                            <button
                              className="w-full rounded-xl border border-green-300 bg-green-50 py-2 text-xs font-semibold text-green-800 hover:bg-green-100 transition-colors"
                              onClick={() => {
                                setPaymentAddMode("balance");
                                setPaymentForm(prev => ({ ...prev, amount: String(balance), remark: "" }));
                              }}
                            >
                              + Pay Balance — {formatCurrency(balance)} pending
                            </button>
                          )}
                        </div>
                      );
                    }

                    if (existingPayment && !isSuperAdmin) {
                      return (
                        <div className="space-y-2">
                          <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                            <span className="font-semibold">Payment already recorded</span> for this installment. Only super admin can edit existing payments.
                          </div>
                          {isPartial && canDo("payments","record") && (
                            <button
                              className="w-full rounded-xl border border-green-300 bg-green-50 py-2 text-xs font-semibold text-green-800 hover:bg-green-100 transition-colors"
                              onClick={() => {
                                setPaymentAddMode("balance");
                                setPaymentForm(prev => ({ ...prev, amount: String(balance), remark: "" }));
                              }}
                            >
                              + Pay Balance — {formatCurrency(balance)} pending
                            </button>
                          )}
                        </div>
                      );
                    }

                    return null;
                  })()}

                  {/* ── Save / Update button ── */}
                  {(paymentAddMode === "balance" || !existingPayment || isSuperAdmin) && (
                  <Button
                    className={`w-full rounded-xl ${paymentAddMode === "balance" ? "bg-green-600 hover:bg-green-700" : existingPayment && isSuperAdmin ? "bg-amber-500 hover:bg-amber-600" : ""}`}
                    disabled={!canDo("payments","record")}
                    onClick={() => {
                      if (!canDo("payments","record")) return;
                      if (!paymentForm.groupId || !paymentForm.memberId || !paymentForm.amount || !paymentForm.month) {
                        alert("Please fill in Group, Client / Ticket, Installment Period, and Amount.");
                        return;
                      }
                      if (["UPI", "Bank Transfer", "Cheque"].includes(paymentForm.mode) && !paymentForm.transactionId.trim()) {
                        alert(paymentForm.mode === "Cheque" ? "Please enter the Cheque Number." : `Please enter the ${paymentForm.mode} Transaction ID.`);
                        return;
                      }
                      if (existingPayment && paymentAddMode === "update") {
                        setPaymentForm((prev) => ({
                          ...prev,
                          amount: prev.amount || String(existingPayment.amount),
                          mode: prev.mode || existingPayment.mode,
                          transactionId: prev.transactionId || existingPayment.transactionId || "",
                          paymentDate: prev.paymentDate || existingPayment.paymentDate,
                          remark: prev.remark || existingPayment.remark || "",
                        }));
                      }
                      setConfirmPayDialog(true);
                    }}
                  >
                    <IndianRupee className="mr-2 h-4 w-4" />
                    {paymentAddMode === "balance" ? "Save Balance Payment" : existingPayment && isSuperAdmin ? "Update Payment" : "Save Payment"}
                  </Button>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-0 shadow-sm">
                <CardHeader>
                  <CardTitle>Payment Tracking Matrix</CardTitle>
                  {paymentForm.groupId && (() => {
                    const g = data.groups.find(gr => gr._id === paymentForm.groupId);
                    if (!g) return null;
                    return (
                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        <span className="text-base font-semibold text-stone-800">{g.name}</span>
                        {g.groupNumber && (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-mono font-bold text-blue-700 border border-blue-200">
                            #{g.groupNumber}
                          </span>
                        )}
                        {g.psoNo && (
                          <span className="rounded-md bg-purple-50 px-2 py-0.5 text-xs font-mono font-semibold text-purple-700 border border-purple-200">
                            PSO: {g.psoNo}
                          </span>
                        )}
                        {g.commNo && (
                          <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-mono font-semibold text-teal-700 border border-teal-200">
                            Comm: {g.commNo}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </CardHeader>
                <CardContent>
                  {paymentForm.groupId ? (() => {
                    const group = data.groups.find(g => g._id === paymentForm.groupId);
                    
                    const timeline = selectedGroupTimeline;

                    return (
                    <div className="overflow-x-auto rounded-2xl border min-h-[1000px]">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12 text-center text-xs">S No</TableHead>
                            <TableHead
                              className="min-w-[150px] cursor-pointer select-none hover:text-blue-600 transition-colors"
                              title="Click to expand/collapse all"
                              onClick={() => {
                                const allIds = groupMembers.map((m) => m._id);
                                const allExpanded = allIds.every((id) => expandedClientIds.includes(id));
                                setExpandedClientIds(allExpanded ? [] : allIds);
                              }}
                            >
                              Client ⇅
                            </TableHead>
                            <TableHead className="text-center text-xs whitespace-nowrap">Ticket No</TableHead>
                            {timeline.map((t, idx) => (
                              <TableHead key={idx} className="px-2 text-center text-xs whitespace-nowrap">
                                {t.label}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {groupMembers.length > 0 ? (
                            groupMembers.map((member, memberIdx) => {
                              const isExpanded = expandedClientIds.includes(member._id);
                              const isDragOver = dragOverIdx === memberIdx;
                              return (
                              <TableRow
                                key={member._id}
                                draggable
                                onDragStart={() => { draggedIdxRef.current = memberIdx; }}
                                onDragOver={(e) => { e.preventDefault(); setDragOverIdx(memberIdx); }}
                                onDragLeave={() => setDragOverIdx(null)}
                                onDrop={() => handleMemberDrop(memberIdx)}
                                onDragEnd={() => { setDragOverIdx(null); draggedIdxRef.current = null; }}
                                className={isDragOver ? "bg-blue-50 border-t-2 border-blue-400" : ""}
                              >
                                <TableCell className="w-12 text-center select-none cursor-grab active:cursor-grabbing">
                                  <div className="flex items-center justify-center gap-0.5 text-stone-400">
                                    <GripVertical className="h-3 w-3" />
                                    <span className="text-xs font-medium">{memberIdx + 1}</span>
                                  </div>
                                </TableCell>
                                <TableCell
                                  className="whitespace-nowrap font-medium text-sm cursor-pointer select-none hover:text-blue-600 transition-colors"
                                  onClick={() => {
                                    setExpandedClientIds(prev =>
                                      prev.includes(member._id)
                                        ? prev.filter(id => id !== member._id)
                                        : [...prev, member._id]
                                    )
                                  }}
                                  title="Click to toggle payment amounts"
                                >
                                  {member.client.name}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-center font-mono text-sm">
                                  {member.ticketNo || "—"}
                                </TableCell>
                                {timeline.map((t, idx) => {
                                  const cellPayments = data.payments
                                    .filter(
                                      (p) =>
                                        p.groupId === paymentForm.groupId &&
                                        paymentMemberId(p, group) === member._id &&
                                        p.month === t.month &&
                                        p.year.toString() === t.year.toString()
                                    )
                                    .sort((a, b) => {
                                      const da = new Date(a.paymentDate || 0);
                                      const db = new Date(b.paymentDate || 0);
                                      return da - db || (a._id < b._id ? -1 : 1);
                                    });
                                  const totalCellPaid = cellPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
                                  const installment = data.installments.find(
                                    (i) => i.groupId === paymentForm.groupId && i.installmentNo === t.installmentNo
                                  );
                                  const base = Number(group?.monthlyAmount || 0);
                                  const dividend = installment ? Number(installment.dividend || 0) : 0;
                                  const scheduledAmount = base > 0 ? base - dividend : null;
                                  const hasPaid = cellPayments.length > 0;
                                  const isPartial = hasPaid && scheduledAmount && totalCellPaid < scheduledAmount;
                                  const balance = isPartial ? scheduledAmount - totalCellPaid : 0;
                                  return (
                                    <TableCell key={idx} className="px-1 text-center align-top py-3">
                                      {hasPaid ? (
                                        <div
                                          className="flex flex-col items-center justify-start gap-0.5"
                                          title={!isExpanded ? `Total: ${formatCurrency(totalCellPaid)}${isPartial ? `\nBalance Due: ${formatCurrency(balance)}` : ""}` : undefined}
                                        >
                                          {isPartial ? (
                                            <AlertCircle className="mx-auto h-4 w-4 text-amber-500" />
                                          ) : (
                                            <CheckCircle2 className="mx-auto h-4 w-4 text-green-500" />
                                          )}
                                          {isExpanded && (
                                            <>
                                              <span className="text-[10px] text-stone-500 font-medium leading-tight whitespace-nowrap">
                                                {formatCurrency(totalCellPaid)}
                                              </span>
                                              {isPartial && (
                                                <span className="text-[10px] text-amber-600 font-semibold leading-tight whitespace-nowrap">
                                                  Bal: {formatCurrency(balance)}
                                                </span>
                                              )}
                                              {cellPayments.map((pmt, pi) => (
                                                <div key={pmt._id} className="flex items-center justify-center gap-1.5">
                                                  <button
                                                    className="text-[9px] text-blue-500 hover:text-blue-700 hover:underline whitespace-nowrap leading-tight"
                                                    title={`${pmt.receiptNo || `Receipt ${cellPayments.length > 1 ? pi + 1 : ""}`} — ${formatCurrency(pmt.amount)}`}
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      const ticketNo = member.ticketNo || "—";
                                                      const chitDueNo = idx + 1;
                                                      downloadReceipt({ payment: pmt, client: member.client, group, ticketNo, chitDueNo });
                                                    }}
                                                  >
                                                    ↓ Receipt{cellPayments.length > 1 ? ` ${pi + 1}` : ""}
                                                  </button>
                                                  {isSuperAdmin && (
                                                    <button
                                                      title={`Edit payment ${pi + 1}`}
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        setEditTargetPaymentId(pmt._id);
                                                        setPaymentAddMode("update");
                                                        setPaymentForm((prev) => ({
                                                          ...prev,
                                                          groupId: paymentForm.groupId,
                                                          clientId: member.clientId,
                                                          memberId: member._id,
                                                          month: t.month,
                                                          year: String(t.year),
                                                          amount: String(pmt.amount),
                                                          mode: pmt.mode || "Cash",
                                                          transactionId: pmt.transactionId || "",
                                                          paymentDate: pmt.paymentDate || "",
                                                          remark: pmt.remark || "",
                                                        }));
                                                      }}
                                                      className="text-[9px] text-stone-400 hover:text-amber-600 leading-tight"
                                                    >
                                                      <Pencil className="h-2.5 w-2.5" />
                                                    </button>
                                                  )}
                                                </div>
                                              ))}
                                            </>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="mx-auto h-4 w-4 mt-0.5 rounded-sm border-2 border-stone-200 bg-stone-50" />
                                      )}
                                    </TableCell>
                                  );
                                })}
                              </TableRow>
                            )})
                          ) : (
                            <TableRow>
                              <TableCell colSpan={timeline.length + 3} className="text-center text-stone-500">
                                No clients assigned to this group yet.
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                    );
                  })() : (
                    <div className="flex h-[1000px] flex-col items-center justify-center rounded-2xl border border-dashed text-stone-400">
                      <CalendarDays className="h-12 w-12 mb-4 opacity-50" />
                      <p>Select a group to display tracking matrix.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="reports" className="space-y-6">
            {/* Search bar */}
            <div className="flex items-center gap-3">
              <Input
                placeholder="Search group by name…"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                className="max-w-xs rounded-xl"
              />
              {reportSearch && (
                <Button variant="ghost" size="sm" onClick={() => setReportSearch("")}>
                  Clear
                </Button>
              )}
              <span className="text-sm text-stone-500">
                {data.groups.filter((g) =>
                  g.name.toLowerCase().includes(reportSearch.toLowerCase())
                ).length}{" "}
                group(s)
              </span>
              {canDo("reports", "exportExcel") && (
                <Button
                  variant="outline"
                  className="ml-auto rounded-xl"
                  disabled={exporting}
                  onClick={async () => {
                    setExporting(true);
                    await exportToExcel(data);
                    setExporting(false);
                  }}
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4 text-green-700" />
                  {exporting ? "Preparing…" : "Export to Excel"}
                </Button>
              )}
            </div>

            {/* Installment edit dialog */}
            <Dialog open={editInstDialog} onOpenChange={setEditInstDialog}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>
                    {editingSlot
                      ? `Installment ${editingSlot.installmentNo} — ${editingSlot.label}`
                      : "Edit Installment"}
                  </DialogTitle>
                </DialogHeader>
                {editingSlot && (() => {
                  const group = data.groups.find((g) => g._id === editingSlot.groupId);
                  const N = getGroupMembers(group).length;
                  const base = group ? Number(group.monthlyAmount) : 0;
                  const adminFee = group ? Number(group.adminFeeAmount || 0) : 0;
                  const isFirstInstallment = editingSlot.installmentNo === 1;
                  const effectiveAdminFee = isFirstInstallment ? adminFee : 0;
                  const divNum = Number(instEditForm.dividend) || 0;
                  const payNum = Number(instEditForm.payableAmount) || 0;
                  const calcPayable = N > 0 && instEditForm.dividend
                    ? N * base - effectiveAdminFee - divNum * N
                    : null;
                  const calcDividend = N > 0 && instEditForm.payableAmount
                    ? (N * base - effectiveAdminFee - payNum) / N
                    : null;
                  const members = resolveMembers(group, data.clients);
                  return (
                    <div className="space-y-4 pt-2">
                      <div>
                        <Label>Winner (Optional)</Label>
                        <Select
                          value={instEditForm.winnerMemberId}
                          onValueChange={(v) =>
                            setInstEditForm({ ...instEditForm, winnerMemberId: v })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select winner" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">— No winner yet —</SelectItem>
                            {members.map((m) => (
                              <SelectItem key={m._id} value={m._id}>
                                {m.client.name} · {ticketLabel(m)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Dividend (per member, ₹)</Label>
                        <Input
                          type="number"
                          value={instEditForm.dividend}
                          onChange={(e) =>
                            setInstEditForm({ ...instEditForm, dividend: e.target.value })
                          }
                          placeholder="15000"
                        />
                        {calcPayable !== null && (
                          <p className="mt-1 text-xs text-stone-500">
                            → Payable Amount = {formatCurrency(calcPayable)}
                          </p>
                        )}
                      </div>
                      <div>
                        <Label>Payable Amount (₹)</Label>
                        <Input
                          type="number"
                          value={instEditForm.payableAmount}
                          onChange={(e) =>
                            setInstEditForm({ ...instEditForm, payableAmount: e.target.value })
                          }
                          placeholder="650000"
                        />
                        {calcDividend !== null && (
                          <p className="mt-1 text-xs text-stone-500">
                            → Dividend per member = {formatCurrency(calcDividend)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl bg-stone-50 p-3 text-sm">
                        <p className="font-medium">
                          Net Monthly ={" "}
                          {formatCurrency(base - divNum)} per member
                        </p>
                        {N > 0 && (
                          <p className="mt-0.5 text-xs text-stone-400">
                            {N} members × {formatCurrency(base)} base −{" "}
                            {formatCurrency(divNum)} dividend
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          className="flex-1 rounded-xl"
                          onClick={handleSaveInstallment}
                        >
                          Save Installment
                        </Button>
                        {data.installments.some(
                          (i) => i.groupId === editingSlot.groupId && i.installmentNo === editingSlot.installmentNo
                        ) && (
                          <Button
                            variant="destructive"
                            className="rounded-xl"
                            onClick={handleDeleteInstallment}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </DialogContent>
            </Dialog>

            {data.groups.length === 0 && (
              <div className="rounded-2xl border border-dashed p-10 text-center text-stone-500">
                No groups created yet.
              </div>
            )}

            {data.groups
              .filter((g) =>
                g.name.toLowerCase().includes(reportSearch.toLowerCase())
              )
              .map((group) => {
              const timeline = getGroupTimeline(group);
              const groupInstallments = data.installments.filter(
                (i) => i.groupId === group._id
              );
              const N = getGroupMembers(group).length;
              const base = Number(group.monthlyAmount);
              const adminFee = Number(group.adminFeeAmount || 0);
              const members = resolveMembers(group, data.clients);

              const scheduleRows = timeline.map((slot) => {
                const inst = groupInstallments.find(
                  (i) => i.installmentNo === slot.installmentNo
                );
                const dividend = inst ? Number(inst.dividend) : null;
                const payable = inst ? Number(inst.payableAmount) : null;
                const monthlyNet = inst ? base - dividend : null;
                const legacyWinnerId = inst?.winnerId && inst.winnerId !== "__none__" ? inst.winnerId : null;
                const winnerMember = inst
                  ? members.find((m) => m._id === inst.winnerMemberId) ||
                    (legacyWinnerId ? members.find((m) => m.clientId === legacyWinnerId) : null) ||
                    null
                  : null;
                const winner = winnerMember?.client || (legacyWinnerId ? data.clients.find((c) => c._id === legacyWinnerId) : null);
                return { ...slot, inst, dividend, payable, monthlyNet, winner, winnerMember };
              });

              const filledRows = scheduleRows.filter((r) => r.inst);
              const totalMonthly = filledRows.reduce((s, r) => s + r.monthlyNet, 0);
              const totalDividend = filledRows.reduce((s, r) => s + r.dividend, 0);
              const totalPayable = filledRows.reduce((s, r) => s + r.payable, 0);
              const avgPayable =
                filledRows.length > 0 ? totalPayable / filledRows.length : 0;
              const avgDividend =
                filledRows.length > 0 ? totalDividend / filledRows.length : 0;
              const avgDividendPct = base > 0 ? (avgDividend / base) * 100 : 0;

              const groupPayments = data.payments.filter(
                (p) => p.groupId === group._id
              );

              return (
                <div key={group._id} className="space-y-4">
                  {/* Chit Schedule Table */}
                  <Card className="rounded-2xl border-0 shadow-sm">
                    <CardHeader>
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <CardTitle>{group.name} — Chit Schedule</CardTitle>
                          <CardDescription className="mt-1">
                            Chit Value:{" "}
                            {formatCurrency(base * Number(group.durationMonths || 0))} (
                            {group.durationMonths} Months) • Monthly {formatCurrency(base)}{" "}
                            • {N} Members
                            {adminFee > 0 &&
                              ` • Admin Fee ${formatCurrency(adminFee)} (1st month)`}
                          </CardDescription>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0 rounded-xl"
                          onClick={() => {
                            const g = data.groups.find((x) => x._id === group._id);
                            const firstMonth = g?.startMonth || "January";
                            const firstYear = String(g?.startYear || currentYear);
                            setPaymentForm((prev) => ({
                              ...prev,
                              groupId: group._id,
                              clientId: "",
                              memberId: "",
                              month: firstMonth,
                              year: firstYear,
                            }));
                            setActiveTab("payments");
                          }}
                        >
                          View Payments →
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto rounded-2xl border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-14">S.No.</TableHead>
                              <TableHead>Monthly</TableHead>
                              <TableHead>Dividend</TableHead>
                              <TableHead>Payable Amount</TableHead>
                              <TableHead>Winner Name</TableHead>
                              <TableHead>Document</TableHead>
                              <TableHead>Month</TableHead>
                              <TableHead className="text-right">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {scheduleRows.map((row) => (
                              <TableRow
                                key={row.installmentNo}
                                className={row.inst ? "" : "text-stone-400"}
                              >
                                <TableCell className="font-medium">
                                  {row.installmentNo}
                                </TableCell>
                                <TableCell>
                                  {row.monthlyNet !== null
                                    ? formatCurrency(row.monthlyNet)
                                    : "—"}
                                </TableCell>
                                <TableCell>
                                  {row.dividend !== null
                                    ? formatCurrency(row.dividend)
                                    : "—"}
                                </TableCell>
                                <TableCell>
                                  {row.payable !== null
                                    ? formatCurrency(row.payable)
                                    : "—"}
                                </TableCell>
                                <TableCell>
                                  {row.winner ? (
                                    <>
                                      {row.winner.name}
                                      {row.winnerMember?.ticketNo && (
                                        <span className="ml-1 text-xs text-muted-foreground">(Ticket {row.winnerMember.ticketNo})</span>
                                      )}
                                    </>
                                  ) : "—"}
                                </TableCell>
                                <TableCell className="min-w-[160px]">
                                  {row.inst ? (
                                    <div className="space-y-1">
                                      {(row.inst.documents || []).map((doc) => (
                                        <div key={doc._id} className="flex items-center gap-1">
                                          <a
                                            href={`${API}/uploads/${doc.filename}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="max-w-[120px] truncate text-xs text-blue-500 hover:underline"
                                            title={doc.name}
                                          >
                                            {doc.name}
                                          </a>
                                          {isSuperAdmin && (
                                          <button
                                            title="Delete document"
                                            onClick={() => setDocDelete({
                                              kind: "installment",
                                              parentId: row.inst._id,
                                              docId: doc._id,
                                              docName: doc.name,
                                            })}
                                          >
                                            <X className="h-3 w-3 text-red-400 hover:text-red-600" />
                                          </button>
                                          )}
                                        </div>
                                      ))}
                                      {isSuperAdmin && (
                                      <label className="flex cursor-pointer items-center gap-1 text-xs text-blue-500 hover:underline">
                                        <Plus className="h-3 w-3" />
                                        Upload
                                        <input
                                          type="file"
                                          multiple
                                          className="hidden"
                                          onChange={(e) => {
                                            handleDocUpload(row.inst._id, e.target.files);
                                            e.target.value = "";
                                          }}
                                        />
                                      </label>
                                      )}
                                    </div>
                                  ) : "—"}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  {row.label}
                                </TableCell>
                                <TableCell className="text-right">
                                  {canDo("reports","editSchedule") && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setEditingSlot({
                                        groupId: group._id,
                                        ...row,
                                      });
                                      setInstEditForm({
                                        winnerMemberId:
                                          row.winnerMember?._id || "__none__",
                                        dividend:
                                          row.inst?.dividend?.toString() || "",
                                        payableAmount:
                                          row.inst?.payableAmount?.toString() ||
                                          "",
                                      });
                                      setEditInstDialog(true);
                                    }}
                                  >
                                    {row.inst ? "Edit" : "Record"}
                                  </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                            {filledRows.length > 0 && (
                              <TableRow className="bg-stone-50 font-semibold">
                                <TableCell>TOTAL</TableCell>
                                <TableCell>{formatCurrency(totalMonthly)}</TableCell>
                                <TableCell>{formatCurrency(totalDividend)}</TableCell>
                                <TableCell>—</TableCell>
                                <TableCell>—</TableCell>
                                <TableCell>—</TableCell>
                                <TableCell>—</TableCell>
                                <TableCell />
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                      {filledRows.length > 0 && (
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="rounded-xl bg-green-50 p-3 text-center">
                            <p className="text-xs text-stone-500">
                              Total Profit (Dividends)
                            </p>
                            <p className="text-lg font-semibold text-green-700">
                              {formatCurrency(totalDividend)}
                            </p>
                          </div>
                          <div className="rounded-xl bg-blue-50 p-3 text-center">
                            <p className="text-xs text-stone-500">
                              Per Month Avg Payable
                            </p>
                            <p className="text-lg font-semibold text-blue-700">
                              {formatCurrency(avgPayable)}
                            </p>
                          </div>
                          <div className="rounded-xl bg-purple-50 p-3 text-center">
                            <p className="text-xs text-stone-500">
                              Per Month Avg Dividend
                            </p>
                            <p className="text-lg font-semibold text-purple-700">
                              {avgDividendPct.toFixed(2)}% ={" "}
                              {formatCurrency(avgDividend)}
                            </p>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Member Payment Status */}
                  <Card className="rounded-2xl border-0 shadow-sm">
                    <CardHeader>
                      <CardTitle>
                        {group.name} — Member Payment Status
                      </CardTitle>
                      <CardDescription>
                        Monthly {formatCurrency(base)} • {group.durationMonths}{" "}
                        months • Start {group.startMonth} {group.startYear}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto rounded-2xl border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Client</TableHead>
                              <TableHead>Ticket No</TableHead>
                              <TableHead>Paid Months</TableHead>
                              <TableHead>Pending Months</TableHead>
                              <TableHead>Paid Amount</TableHead>
                              <TableHead>Expected Amount</TableHead>
                              <TableHead>Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {members.length > 0 ? (
                              members.map((member) => {
                                const paid = groupPayments.filter(
                                  (p) => paymentMemberId(p, group) === member._id
                                );
                                const paidCount = paid.length;
                                const pendingCount = Math.max(
                                  Number(group.durationMonths) - paidCount,
                                  0
                                );
                                const paidAmount = paid.reduce(
                                  (s, p) => s + Number(p.amount || 0),
                                  0
                                );
                                const expectedAmount =
                                  base * Number(group.durationMonths);
                                return (
                                  <TableRow key={member._id}>
                                    <TableCell className="font-medium">
                                      {member.client.name}
                                    </TableCell>
                                    <TableCell className="font-mono">{member.ticketNo || "—"}</TableCell>
                                    <TableCell>{paidCount}</TableCell>
                                    <TableCell>{pendingCount}</TableCell>
                                    <TableCell>
                                      {formatCurrency(paidAmount)}
                                    </TableCell>
                                    <TableCell>
                                      {formatCurrency(expectedAmount)}
                                    </TableCell>
                                    <TableCell>
                                      {pendingCount === 0 ? (
                                        <Badge className="rounded-full">
                                          <CheckCircle2 className="mr-1 h-3 w-3" />{" "}
                                          Completed
                                        </Badge>
                                      ) : (
                                        <Badge
                                          variant="secondary"
                                          className="rounded-full"
                                        >
                                          Pending
                                        </Badge>
                                      )}
                                    </TableCell>
                                  </TableRow>
                                );
                              })
                            ) : (
                              <TableRow>
                                <TableCell
                                  colSpan={7}
                                  className="text-center text-stone-500"
                                >
                                  No members in this group yet.
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </TabsContent>
        </Tabs>
        </main>
        {/* Remounts for each document so the fields start empty. */}
        <DeleteDocumentDialog
          key={docDelete?.docId || "none"}
          target={docDelete}
          onClose={() => setDocDelete(null)}
          onDelete={handleDeleteDoc}
        />
      </div>
    </div>
  );
}

export default App;
