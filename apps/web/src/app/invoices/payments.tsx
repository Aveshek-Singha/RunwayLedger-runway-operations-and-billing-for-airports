import { type FormEvent, useEffect, useRef, useState } from "react";
import { recordPaymentSchema, type RecordedPayment, type RecordPaymentInput } from "@runwayledger/contracts";
import { Button, ErrorState, TextField } from "@runwayledger/ui";
import { issueMessages } from "@/lib/api";
import screenStyles from "../screen.module.css";
import { formatMinor, parseMinor } from "./invoice-money";
import { invoiceSubmissionKey } from "./submission-key";

export function balanceLabel(balanceMinor: number | bigint, currency: string): string {
  const amount = BigInt(balanceMinor);
  return amount < 0n
    ? `Credit owed to the Operator: ${formatMinor(-amount, currency)}`
    : `Outstanding balance: ${formatMinor(amount, currency)}`;
}

export function PaymentForm({ invoiceId, currency, busy, record }: {
  invoiceId: string;
  currency: RecordedPayment["currency"];
  busy: boolean;
  record: (input: RecordPaymentInput) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  const [key, setKey] = useState<string>();
  const [completed, setCompleted] = useState(false);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let current = true;
    void invoiceSubmissionKey("payment", invoiceId).then((value) => {
      if (current) setKey(value);
    }).catch(() => {
      if (current) setError("Could not prepare the Payment. Start a new Payment to try again.");
    });
    return () => { current = false; };
  }, [invoiceId]);

  async function startPayment(form: HTMLFormElement) {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const value = await invoiceSubmissionKey("payment", invoiceId, true);
      form.reset();
      setKey(value);
      setCompleted(false);
    } catch {
      setError("Could not start a new Payment.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!key || completed || busy || inFlight.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const parsed = recordPaymentSchema.safeParse({
      amountMinor: parseMinor(fields.get("amount")),
      method: fields.get("method"),
      reference: fields.get("reference"),
      idempotencyKey: key,
    });
    if (!parsed.success) {
      setError(issueMessages(parsed.error.issues));
      return;
    }
    setError("");
    inFlight.current = true;
    setPending(true);
    try {
      if (await record(parsed.data)) {
        form.reset();
        setCompleted(true);
        try {
          setKey(await invoiceSubmissionKey("payment", invoiceId, true, key));
          setCompleted(false);
        } catch {
          setError("The Payment was recorded. Start a new Payment to continue.");
        }
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <form className={screenStyles.form} aria-label="Record payment" onSubmit={submit}>
    {error && <ErrorState title="Payment not recorded" message={error} />}
    <fieldset className={screenStyles.fields} disabled={busy || pending || completed}>
      <legend>Record payment</legend>
      <TextField label={`Amount in ${currency}`} name="amount" required inputMode="decimal" />
      <TextField label="Method" name="method" required maxLength={80} />
      <TextField label="Reference" name="reference" required maxLength={160} />
      <div><Button type="submit" busy={pending} disabled={!key}>Record payment</Button></div>
    </fieldset>
    <Button type="button" disabled={busy || pending} onClick={(event) => {
      const form = event.currentTarget.form;
      if (form) void startPayment(form);
    }}>Start a new Payment</Button>
  </form>;
}
