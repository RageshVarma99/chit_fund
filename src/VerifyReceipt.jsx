import React, { useEffect, useState } from "react";
import { LoaderCircle, Mail, Phone, RotateCw, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { verifyReceipt } from "@/lib/db";

// Public page opened by the QR code on a receipt (?verify=CODE). No login:
// it only shows what is printed on that receipt, read from the database.

const OFFICE_PHONE = "9444207983";
const OFFICE_EMAIL = "aknithchits@gmail.com";

function cleanCode(raw) {
  const s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 12 ? `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}` : s;
}

function formatDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  if (!m) return value || "—";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const formatAmount = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

export default function VerifyReceiptPage({ initialCode }) {
  const [code, setCode] = useState(() => cleanCode(initialCode));
  const [draft, setDraft] = useState(() => cleanCode(initialCode));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null); // { key, status: "found" | "notfound" | "error", data }
  const [slowKey, setSlowKey] = useState(null);
  const key = `${code}#${attempt}`;

  useEffect(() => {
    if (!code) return undefined;
    const k = `${code}#${attempt}`;
    let cancelled = false;
    const timer = setTimeout(() => { if (!cancelled) setSlowKey(k); }, 4000);
    verifyReceipt(code)
      .then(
        (data) => { if (!cancelled) setResult({ key: k, status: data ? "found" : "notfound", data }); },
        () => { if (!cancelled) setResult({ key: k, status: "error" }); }
      )
      .finally(() => clearTimeout(timer));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [code, attempt]);

  const current = result?.key === key ? result : null;
  const loading = !!code && !current;

  const check = (e) => {
    e.preventDefault();
    const next = cleanCode(draft);
    if (!next) return;
    window.history.replaceState(null, "", `${window.location.pathname}?verify=${encodeURIComponent(next)}`);
    setDraft(next);
    setCode(next);
    setAttempt((a) => a + 1);
  };

  const d = current?.data;
  const rows = d ? [
    ["Receipt No.", d.receiptNo],
    ["Customer Name", d.customerName || "—"],
    ["Group", [d.groupName, d.groupNumber && `(No. ${d.groupNumber})`].filter(Boolean).join(" ") || "—"],
    ["Ticket No.", d.ticketNo || "—"],
    ["Payment For", [d.month, d.year].filter(Boolean).join(" ") || "—"],
    ["Amount", formatAmount(d.amount)],
    ["Payment Date", formatDate(d.paymentDate)],
    ["Payment Mode", d.mode || "—"],
  ] : [];

  return (
    <div className="min-h-screen bg-stone-100 px-4 py-8 text-stone-800">
      <div className="mx-auto w-full max-w-md space-y-5">
        <header className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}logo.jpg`} alt="" className="h-14 w-14 rounded-full bg-white object-contain p-1 shadow-sm" />
          <div>
            <p className="text-lg font-bold leading-tight text-primary">Aknith Chits Private Limited</p>
            <p className="text-sm text-stone-500">Receipt verification</p>
          </div>
        </header>

        <section className="overflow-hidden rounded-2xl border bg-white shadow-sm" aria-live="polite">
          {!code && (
            <div className="p-6 text-sm text-stone-600">
              Enter the verification code printed below the QR code on your receipt.
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <LoaderCircle className="h-9 w-9 animate-spin text-primary" />
              <p className="font-medium">Checking receipt…</p>
              {slowKey === key && (
                <p className="text-sm text-stone-500">The server is waking up. This can take up to a minute.</p>
              )}
            </div>
          )}

          {current?.status === "found" && (
            <>
              <div className="flex items-center gap-3 bg-green-50 px-5 py-4 text-green-800">
                <ShieldCheck className="h-9 w-9 shrink-0" />
                <div>
                  <p className="text-lg font-bold">Genuine receipt</p>
                  <p className="text-sm">Issued by Aknith Chits. Check that these details match your receipt.</p>
                </div>
              </div>
              <dl className="divide-y px-5">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2.5 text-sm">
                    <dt className="text-stone-500">{label}</dt>
                    <dd className={`text-right font-semibold ${label === "Amount" ? "text-base text-primary" : ""}`}>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="border-t bg-stone-50 px-5 py-3 text-xs text-stone-500">
                If the amount or any detail on your receipt is different, please contact the office.
              </p>
            </>
          )}

          {current?.status === "notfound" && (
            <div className="flex items-start gap-3 bg-red-50 px-5 py-5 text-red-800">
              <ShieldX className="h-9 w-9 shrink-0" />
              <div>
                <p className="text-lg font-bold">Receipt not found</p>
                <p className="text-sm">
                  Code <span className="font-mono font-semibold">{code}</span> does not match any receipt issued by
                  Aknith Chits. Check the code, or contact the office before trusting this receipt.
                </p>
              </div>
            </div>
          )}

          {current?.status === "error" && (
            <div className="flex items-start gap-3 bg-amber-50 px-5 py-5 text-amber-900">
              <ShieldAlert className="h-9 w-9 shrink-0" />
              <div className="space-y-3">
                <div>
                  <p className="text-lg font-bold">Could not check right now</p>
                  <p className="text-sm">The server could not be reached. Check your internet connection and try again.</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAttempt((a) => a + 1)}>
                  <RotateCw className="mr-1.5 h-4 w-4" /> Try again
                </Button>
              </div>
            </div>
          )}
        </section>

        <form onSubmit={check} className="space-y-2 rounded-2xl border bg-white p-4 shadow-sm">
          <label htmlFor="verify-code" className="text-sm font-medium">
            {code ? "Check another receipt" : "Verification code"}
          </label>
          <div className="flex gap-2">
            <Input
              id="verify-code"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
            <Button type="submit" disabled={!cleanCode(draft)}>Check</Button>
          </div>
        </form>

        <footer className="space-y-1 text-center text-xs text-stone-500">
          <p className="flex items-center justify-center gap-4">
            <a href={`tel:${OFFICE_PHONE}`} className="inline-flex items-center gap-1 hover:text-primary">
              <Phone className="h-3.5 w-3.5" /> {OFFICE_PHONE}
            </a>
            <a href={`mailto:${OFFICE_EMAIL}`} className="inline-flex items-center gap-1 hover:text-primary">
              <Mail className="h-3.5 w-3.5" /> {OFFICE_EMAIL}
            </a>
          </p>
          <p>No. 10, Abdul Kalam Street, Nagalkeni, Chromepet, Chennai - 600 044.</p>
        </footer>
      </div>
    </div>
  );
}
