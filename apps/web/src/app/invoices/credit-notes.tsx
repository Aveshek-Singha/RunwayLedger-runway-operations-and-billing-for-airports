import { type FormEvent, useState } from "react";
import {
  type CreditNote, type DraftInvoice, type InvoicePricing, type IssueCreditNoteInput,
  creditableInvoiceLines, issueCreditNoteSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { formatMinor, parseMinor } from "./invoice-money";

type Mode = IssueCreditNoteInput["mode"];

export function CreditNotes({ invoice, pricing, path, onIssued }: {
  invoice: DraftInvoice;
  pricing: InvoicePricing;
  path: string;
  onIssued: () => Promise<void>;
}) {
  const [notes, setNotes] = useState<CreditNote[]>();
  const [mode, setMode] = useState<Mode>("full");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const money = (minor: number) => formatMinor(minor, invoice.currency);

  async function load() {
    setLoadError("");
    try {
      const result = await api<CreditNote[]>(path);
      if (!result.ok) throw new Error(result.message);
      setNotes(result.data);
    } catch (issue) {
      setNotes(undefined);
      setLoadError(issue instanceof Error ? issue.message : "Could not load Credit Notes.");
    }
  }

  async function refresh() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const reason = values.get("reason");
    const parsed = issueCreditNoteSchema.safeParse(
      mode === "amount" ? { mode, reason, amountMinor: parseMinor(values.get("amount")) }
        : mode === "lines" ? { mode, reason, lineKeys: values.getAll("lines") }
          : { mode, reason },
    );
    setNotice("");
    if (!parsed.success) {
      setFormError(issueMessages(parsed.error.issues));
      return;
    }

    setBusy(true);
    setFormError("");
    try {
      const result = await api<CreditNote>(path, { method: "POST", body: parsed.data });
      if (!result.ok) {
        setFormError(result.message);
        if (result.status === 409) await load();
        return;
      }
      setNotice(`Credit Note ${result.data.creditNoteNumber} issued.`);
      form.reset();
      setMode("full");
      await Promise.all([load(), onIssued()]);
    } catch (problem) {
      setFormError(problem instanceof Error ? problem.message : "Could not issue the Credit Note.");
    } finally {
      setBusy(false);
    }
  }

  const remaining = notes?.reduce((amount, note) => amount - note.amountMinor, pricing.totalMinor);
  const creditedLines = new Set(notes?.flatMap((note) => note.lineKeys));
  const lines = creditableInvoiceLines(pricing, invoice.manualLines).filter(({ key }) => !creditedLines.has(key));

  return <details onToggle={(event) => {
    if (event.currentTarget.open && !notes && !busy && !loadError) void refresh();
  }}>
    <summary>Credit Notes</summary>
    {notice && <p role="status">{notice}</p>}
    {busy && !notes && <p role="status">Loading Credit Notes…</p>}
    {loadError && <p role="alert">{loadError}{" "}
      <button type="button" disabled={busy} onClick={() => void refresh()}>Retry</button>
    </p>}
    {notes?.length === 0 && <p>No Credit Notes issued.</p>}
    {!!notes?.length && <ul>
      {notes.map((note) => <li key={note.id}>
        Credit Note {note.creditNoteNumber} · {money(note.amountMinor)} · {note.reason}{" "}
        <a href={apiUrl(`${path}/${note.id}/pdf`)}>Download Credit Note {note.creditNoteNumber} PDF</a>
      </li>)}
    </ul>}
    {remaining !== undefined && <p>Remaining amount available to credit: {money(remaining)}</p>}
    {formError && <p role="alert">{formError}</p>}
    {remaining !== undefined && remaining > 0 && <form onSubmit={issue}>
      <fieldset disabled={busy}>
        <legend>Issue Credit Note</legend>
        <label>Credit method
          <select value={mode} onChange={(event) => setMode(event.currentTarget.value as Mode)}>
            <option value="full">Full remaining amount</option>
            <option value="amount">Partial amount</option>
            <option value="lines" disabled={lines.length === 0}>Selected lines</option>
          </select>
        </label>
        {mode === "amount" && <label>Amount in {invoice.currency} <input name="amount" required inputMode="decimal" /></label>}
        {mode === "lines" && <div>
          <p>Select charges at their billed amounts. VAT is listed separately on the Invoice.</p>
          {lines.map((line) => <label key={line.key}>
            <span><input type="checkbox" name="lines" value={line.key} /> {line.label} · {money(line.amountMinor)}</span>
          </label>)}
        </div>}
        <label>Reason <input name="reason" required maxLength={500} /></label>
        <button type="submit">Issue Credit Note</button>
      </fieldset>
    </form>}
  </details>;
}
