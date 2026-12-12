"use client";

import { AirportTime, ErrorState, LoadingState, SelectField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { draftDepartureInvoices, type Invoice } from "@/mocks/invoices";
import { Facts, Screen, Section, Split } from "@/screens/kit";
import { InvoiceFacts, InvoiceLines, Totals } from "@/screens/invoice-parts";
import { usePreviewQuery, usePreviewState, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const tz = activeAirport.timezone;
const [shortStay, overnight, unpaired] = draftDepartureInvoices as [Invoice, Invoice, Invoice];
const DEFAULT_DRAFT = { draft: "short" };
const drafts = [
  { value: "short", label: `${shortStay.flightNumber}, short stay`, invoice: shortStay },
  { value: "overnight", label: `${overnight.flightNumber}, overnight`, invoice: overnight },
  { value: "unpaired", label: `${unpaired.flightNumber}, no Arrival`, invoice: unpaired },
];

function Stay({ invoice }: { invoice: Invoice }) {
  if (!invoice.stay) {
    return (
      <p className={styles.note}>
        No Arrival was recorded for {invoice.registration}, so there is no stay to price and no Parking charge. The departure is billed for its own charges only.
      </p>
    );
  }
  return (
    <Facts
      label={`${invoice.flightNumber} stay`}
      items={[
        ["Arrival", invoice.stay.arrivalFlight],
        ["Arrived", <AirportTime key="in" value={invoice.stay.arrivedAt} timeZone={tz} />],
        ["Departed", <AirportTime key="out" value={invoice.movementAt} timeZone={tz} />],
        ["Stay", `${invoice.stay.hours} hours`],
        ["Local nights", invoice.stay.localNights === 0 ? "None" : `${invoice.stay.localNights}, counted in ${tz}`],
      ]}
    />
  );
}

function Draft({ invoice }: { invoice: Invoice }) {
  const lines = useRows(invoice.lines);
  const preview = usePreviewState();
  return (
    <div className={styles.stack}>
      <Section title={`Draft for ${invoice.flightNumber}`} description="Parking is priced on the stay from Arrival to departure, with the Tariff version in force when the departure happened.">
        <InvoiceLines invoice={invoice} state={lines} />
        {preview === "full" && <Totals invoice={invoice} />}
      </Section>
      <Split
        main={
          <Section title="Billing details">
            <InvoiceFacts invoice={invoice} />
          </Section>
        }
        aside={
          <Section title="Stay">
            <Stay invoice={invoice} />
          </Section>
        }
      />
    </div>
  );
}

export default function DraftDepartureScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const [{ draft }, setDraft] = usePreviewQuery(DEFAULT_DRAFT);
  const selected = drafts.find(({ value }) => value === draft) ?? drafts[0]!;
  return (
    <Screen
      title="Draft departure Invoices"
      description="Recording a departure makes one draft for it. A departure paired with its Arrival carries the Parking charge; overnight Parking counts the Airport's local nights; an unpaired departure has none."
      crumbs={[{ label: "Invoices", href: "/screens/invoices" }, { label: "Departure drafts" }]}
    >
      {preview === "loading" ? (
        <LoadingState label="Loading the drafts…" lines={6} />
      ) : preview === "error" ? (
        <ErrorState title="Could not load the drafts" message="The API did not answer. Check your connection, then retry." onRetry={retry} />
      ) : (
        <>
          <SelectField label="Departure draft" value={selected.value} options={drafts}
            onChange={(event) => setDraft({ draft: event.currentTarget.value })} />
          <Draft invoice={selected.invoice} />
        </>
      )}
    </Screen>
  );
}
