import { type FormEvent, useState } from "react";
import { recordPaymentSchema, type RecordedPayment, type RecordPaymentInput } from "@runwayledger/contracts";
import { Button, ErrorState, TextField } from "@runwayledger/ui";
import { issueMessages } from "@/lib/api";
import screenStyles from "../screen.module.css";
import { formatMinor, parseMinor } from "./invoice-money";

export function balanceLabel(balanceMinor: number | bigint, currency: string): string {
  const amount = BigInt(balanceMinor);
  return amount < 0n
    ? `Credit owed to the Operator: ${formatMinor(-amount, currency)}`
    : `Outstanding balance: ${formatMinor(amount, currency)}`;
}

export function PaymentForm({ currency, busy, record }: {
  currency: RecordedPayment["currency"];
  busy: boolean;
  record: (input: RecordPaymentInput) => Promise<boolean>;
}) {
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const parsed = recordPaymentSchema.safeParse({
      amountMinor: parseMinor(fields.get("amount")),
      method: fields.get("method"),
      reference: fields.get("reference"),
    });
    if (!parsed.success) {
      setError(issueMessages(parsed.error.issues));
      return;
    }
    setError("");
    if (await record(parsed.data)) form.reset();
  }

  return <form className={screenStyles.form} aria-label="Record payment" onSubmit={submit}>
    {error && <ErrorState title="Payment not recorded" message={error} />}
    <fieldset className={screenStyles.fields} disabled={busy}>
      <legend>Record payment</legend>
      <TextField label={`Amount in ${currency}`} name="amount" required inputMode="decimal" />
      <TextField label="Method" name="method" required maxLength={80} />
      <TextField label="Reference" name="reference" required maxLength={160} />
      <div><Button type="submit" busy={busy}>Record payment</Button></div>
    </fieldset>
  </form>;
}
