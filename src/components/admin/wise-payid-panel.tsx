"use client";
import { useEffect, useState } from "react";
import { AUCKLAND_TIME_ZONE } from "@/domain/auckland-time";
import styles from "./admin.module.css";
type Snapshot = { enabled: boolean; autoMatch?: boolean;
  receipts?: { id: string; transactionId: string; digest: string; amountCents: number | null; currency: string; reference: string | null; payerName: string | null; receivedAt: string; reason: string | null; eligible: boolean; status: string; intentId: string | null }[];
  intents?: { intent: { id: string; reference: string; amountCents: number; merchantReference: string } }[];
  audit?: { id: string; actorId: string; action: string; reason: string; createdAt: string }[];
};
const dateTime = new Intl.DateTimeFormat("en-NZ", { dateStyle: "medium", timeStyle: "medium", timeZone: AUCKLAND_TIME_ZONE });
const endpoint = "/api/admin/payments/wise-payid";
async function load(): Promise<Snapshot> {
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) throw new Error("Wise reconciliation unavailable");
  return response.json();
}
export function WisePayIdPanel() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void load().then((value) => { if (active) setSnapshot(value); }).catch(() => { if (active) setError("Wise reconciliation unavailable"); });
    return () => { active = false; };
  }, []);
  async function submit(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Review was not confirmed");
      setSnapshot(await load());
      return result;
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Review was not confirmed"); return null; }
    finally { setBusy(false); }
  }
  async function syncConfirmedReceipt() {
    const result = await submit({ action: "sync_confirmed_receipt" });
    if (!result) return;
    if (result.skipped === "cooldown") setNotice("A Wise sync just ran. Please wait 30 seconds before trying again.");
    else if (result.skipped === "no_pending") setNotice("No pending PayID orders need synchronization.");
    else {
      const applied = typeof result.applied === "number" ? result.applied : 0;
      setNotice(applied === 1 ? "Sync complete. 1 payment was automatically confirmed."
        : applied > 1 ? `Sync complete. ${applied} payments were automatically confirmed.`
          : "Sync complete. No exact Wise receipt matched a pending order.");
    }
  }
  return <>
    {error ? <p role="alert">{error}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {!snapshot ? <p>Loading reconciliation…</p> : !snapshot.enabled ? <p>Wise PayID is disabled. Configure the server securely after verification and database approval.</p> : <>
      <section className={styles.panel}><h2>Statement reconciliation</h2>
        <p>Automatic confirmation: {snapshot.autoMatch ? "enabled" : "disabled — manual review required"}. Statement checks run at most once per hour.</p>
        <div className={styles.headerActions}>
          <button type="button" disabled={busy} className={styles.secondaryAdminButton} onClick={() => void submit({ action: "poll" })}>Check AUD statement</button>
          <button type="button" disabled={busy} className={styles.primaryAdminButton} onClick={() => void syncConfirmedReceipt()}>Confirmed in Wise — sync now</button>
        </div>
      </section>
      <section className={styles.panel}><h2>Receipts requiring review</h2>
        {!snapshot.receipts?.length ? <p>No receipts require review.</p> : snapshot.receipts.map((receipt) => <section key={receipt.id} className={styles.panel}>
          <h3>{receipt.currency} {receipt.amountCents === null ? "Unknown amount" : (receipt.amountCents / 100).toFixed(2)}</h3>
          <dl><dt>Transaction</dt><dd>{receipt.transactionId}</dd><dt>Reference</dt><dd>{receipt.reference ?? "Missing"}</dd><dt>Payer</dt><dd>{receipt.payerName ?? "Unavailable"}</dd><dt>Received</dt><dd>{dateTime.format(new Date(receipt.receivedAt))}</dd><dt>Review reason</dt><dd>{receipt.reason}</dd></dl>
          <form className={styles.formGrid} onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const action = form.get("action");
            const reason = String(form.get("reason") ?? "");
            if (action === "approve" && form.get("verified") !== "on") { setError("Confirm the receipt and selected order before approving."); return; }
            void submit(action === "ignore" ? { action, receiptId: receipt.id, reason } : { action: "approve", receiptId: receipt.id, intentId: form.get("intentId"), expectedDigest: receipt.digest, reason });
          }}>
            <p><label>Decision <select name="action" disabled={busy} defaultValue={receipt.status === "reserved" ? "approve" : "ignore"}>{receipt.status !== "reserved" ? <option value="ignore">Leave unallocated and record review</option> : null}{receipt.eligible ? <option value="approve">Confirm payment for a matching order</option> : null}</select></label></p>
            <p><label>Pending order <select name="intentId" disabled={busy} defaultValue={receipt.intentId ?? ""}><option value="">Choose an order</option>{snapshot.intents?.filter(({ intent }) => intent.amountCents === receipt.amountCents && receipt.currency === "AUD").map(({ intent }) => <option key={intent.id} value={intent.id}>{intent.merchantReference} · {intent.reference} · AUD {(intent.amountCents / 100).toFixed(2)}</option>)}</select></label></p>
            <p><label>Review note <input name="reason" required minLength={5} maxLength={500} disabled={busy} /></label></p>
            <p><label><input type="checkbox" name="verified" disabled={busy} /> I verified the actual receipt and selected order. Confirming marks the order paid.</label></p>
            <button type="submit" disabled={busy} className={styles.primaryAdminButton}>Save review decision</button>
          </form>
        </section>)}
      </section>
      <section className={styles.panel}><h2>Recent audit history</h2><p>Latest 100 entries. The database retains the full history.</p>
        <ul>{snapshot.audit?.map((entry) => <li key={entry.id}>{dateTime.format(new Date(entry.createdAt))} · {entry.action} · {entry.reason} · {entry.actorId}</li>)}</ul>
      </section>
    </>}
  </>;
}
