import { type FormEvent, useRef, useState } from "react";
import {
  type CreditNote, type DraftInvoice, type InvoicePricing, type IssueCreditNoteInput,
  creditableInvoiceLines, issueCreditNoteSchema,
} from "@runwayledger/contracts";
import { AirportTime, Button, Checkbox, type Column, ConfirmDialog, DataTable, ErrorState, SelectField, TextField } from "@runwayledger/ui";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import screenStyles from "../screen.module.css";
import { formatMinor, parseMinor } from "./invoice-money";
import { invoiceSubmissionKey } from "./submission-key";
import styles from "./invoices.module.css";

type Mode = IssueCreditNoteInput["mode"];

export function CreditNotes({ invoice, pricing, path, timezone, onIssued }: {
  invoice: DraftInvoice;
  pricing: InvoicePricing;
  path: string;
  timezone: string;
  onIssued: () => Promise<void>;
}) {
  const [notes, setNotes] = useState<CreditNote[]>();
  const [mode, setMode] = useState<Mode>("full");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<IssueCreditNoteInput | null>(null);
  const [preparing, setPreparing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmInFlight = useRef(false);
  const prepareInFlight = useRef(false);
  const nextDialogNeedsNewKey = useRef(false);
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

  async function prepareCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!notes || busy || prepareInFlight.current || confirmInFlight.current || confirming) return;
    const values = new FormData(event.currentTarget);
    const reason = values.get("reason");
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const separate = submitter?.getAttribute("value") === "separate";
    const startNew = nextDialogNeedsNewKey.current || separate;
    const expectedLatestCreditNoteNumber = separate ? undefined : (notes.at(-1)?.creditNoteNumber ?? null);
    prepareInFlight.current = true;
    setPreparing(true);
    try {
      const idempotencyKey = await invoiceSubmissionKey("credit-note", invoice.id, startNew);
      const submission = { reason, idempotencyKey, expectedLatestCreditNoteNumber };
      const parsed = issueCreditNoteSchema.safeParse(
        mode === "amount" ? { mode, ...submission, amountMinor: parseMinor(values.get("amount")) }
          : mode === "lines" ? { mode, ...submission, lineKeys: values.getAll("lines") }
            : { mode, ...submission },
      );
      setNotice("");
      if (!parsed.success) {
        setFormError(issueMessages(parsed.error.issues));
        return;
      }
      nextDialogNeedsNewKey.current = false;
      setFormError("");
      setConfirming(parsed.data);
    } catch {
      setFormError("Could not prepare the Credit Note. Try again.");
    } finally {
      prepareInFlight.current = false;
      setPreparing(false);
    }
  }

  async function issue() {
    if (!confirming || busy || confirmInFlight.current) return;
    confirmInFlight.current = true;
    setBusy(true);
    setFormError("");
    try {
      const result = await api<CreditNote>(path, { method: "POST", body: confirming });
      if (!result.ok) {
        setFormError(result.message);
        if (result.status === 409) await load();
        return;
      }
      setNotice(`Credit Note ${result.data.creditNoteNumber} issued.`);
      formRef.current?.reset();
      setMode("full");
      nextDialogNeedsNewKey.current = true;
      setConfirming(null);
      try {
        await invoiceSubmissionKey("credit-note", invoice.id, true, confirming.idempotencyKey);
        nextDialogNeedsNewKey.current = false;
      } catch {
        // The Credit Note was issued. Generate a fresh key when the next dialog opens.
      }
      await Promise.all([load(), onIssued()]);
    } catch (problem) {
      setFormError(problem instanceof Error ? problem.message : "Could not issue the Credit Note.");
    } finally {
      confirmInFlight.current = false;
      setBusy(false);
    }
  }

  const remaining = notes?.reduce((amount, note) => amount - note.amountMinor, pricing.totalMinor);
  const creditedLines = new Set(notes?.flatMap((note) => note.lineKeys));
  const lines = creditableInvoiceLines(pricing, invoice.manualLines).filter(({ key }) => !creditedLines.has(key));
  const columns: Column<CreditNote>[] = [
    { key: "number", header: "Credit Note", rowHeader: true, cell: (note) => note.creditNoteNumber },
    { key: "issued", header: "Issued", cell: (note) => <AirportTime value={note.issuedAt} timeZone={timezone} style="date" /> },
    { key: "amount", header: "Amount", numeric: true, cell: (note) => money(note.amountMinor) },
    { key: "reason", header: "Reason", cell: (note) => <span className={screenStyles.wrap}>{note.reason}</span> },
  ];

  return <details className={styles.creditNotes} onToggle={(event) => {
    if (event.currentTarget.open && !notes && !busy && !loadError) void refresh();
  }}>
    <summary>Credit Notes</summary>
    <div className={styles.creditNotesBody}>
      {notice && <p role="status">{notice}</p>}
      {remaining !== undefined && <dl className={styles.facts}>
        <div><dt>Invoice total</dt><dd className="num">{money(pricing.totalMinor)}</dd></div>
        <div><dt>Credited so far</dt><dd className="num">{money(pricing.totalMinor - remaining)}</dd></div>
        <div><dt>Remaining amount available to credit</dt><dd className="num">{money(remaining)}</dd></div>
      </dl>}
      <DataTable
        caption={`Credit Notes for Invoice ${invoice.invoiceNumber}`}
        columns={columns}
        rowKey={(note) => note.id}
        state={loadError ? { status: "error", message: loadError } : notes ? { status: "ready", rows: notes } : { status: "loading" }}
        empty={{ title: "No Credit Notes issued." }}
        errorTitle="Could not load Credit Notes"
        onRetry={() => void refresh()}
        rowActions={(note) => (
          <a className={styles.tableLink} href={apiUrl(`${path}/${note.id}/pdf`)}>Download Credit Note {note.creditNoteNumber} PDF</a>
        )}
      />
      {formError && !confirming && <ErrorState title="Credit Note not issued" message={formError} />}
      {remaining !== undefined && remaining > 0 && <form ref={formRef} onSubmit={prepareCredit} aria-label="Issue Credit Note">
        <fieldset className={screenStyles.fieldset} disabled={busy || preparing}>
          <legend>Issue Credit Note</legend>
          <div className={screenStyles.fields}>
            <SelectField label="Credit method" value={mode} onChange={(event) => setMode(event.currentTarget.value as Mode)} options={[
              { value: "full", label: "Full remaining amount" },
              { value: "amount", label: "Partial amount" },
              { value: "lines", label: "Selected lines", disabled: lines.length === 0 },
            ]} />
            {mode === "amount" && <TextField label={`Amount in ${invoice.currency}`} name="amount" required inputMode="decimal" />}
            <TextField label="Reason" name="reason" required maxLength={500} />
          </div>
          {mode === "lines" && <div className={screenStyles.cellStack}>
            <p>Select charges at their billed amounts. VAT is listed separately on the Invoice.</p>
            {lines.map((line) => <Checkbox key={line.key} name="lines" value={line.key} label={`${line.label}, ${money(line.amountMinor)}`} />)}
          </div>}
          <div>
            <Button type="submit" busy={preparing}>Issue Credit Note</Button>
            <Button type="submit" value="separate" disabled={preparing}>Start a separate Credit Note</Button>
          </div>
        </fieldset>
      </form>}
      <ConfirmDialog
        open={confirming !== null}
        title={`Issue a Credit Note for Invoice ${invoice.invoiceNumber}?`}
        confirmLabel="Issue Credit Note"
        busy={busy}
        error={formError || undefined}
        onCancel={() => {
          nextDialogNeedsNewKey.current = true;
          setFormError("");
          setConfirming(null);
        }}
        onConfirm={() => void issue()}
      >
        <p>{confirming?.mode === "amount" ? `Credit ${money(confirming.amountMinor)}.`
          : confirming?.mode === "lines" ? "Credit the selected charges."
            : "Credit the full remaining amount."} An issued Credit Note cannot be changed.</p>
      </ConfirmDialog>
    </div>
  </details>;
}
