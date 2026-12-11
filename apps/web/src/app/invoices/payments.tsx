import { type FormEvent, useState } from "react";
import { recordPaymentSchema, type RecordedPayment, type RecordPaymentInput } from "@runwayledger/contracts";
import { issueMessages } from "@/lib/api";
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

  return <form onSubmit={submit}>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={busy}>
      <legend>Record payment</legend>
      <label>Amount in {currency} <input name="amount" required inputMode="decimal" /></label>
      <label>Method <input name="method" required maxLength={80} /></label>
      <label>Reference <input name="reference" required maxLength={160} /></label>
      <button type="submit">Record payment</button>
    </fieldset>
  </form>;
}
