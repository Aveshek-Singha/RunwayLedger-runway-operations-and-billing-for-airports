"use client";

import { useEffect, useState } from "react";
import {
  ARRIVAL_BADGE_LABELS,
  Button,
  ConfirmDialog,
  DEPARTURE_BADGE_LABELS,
  EmptyState,
  ErrorState,
  INVOICE_BADGE_LABELS,
  LoadingState,
  PageHeader,
  StatusBadge,
  useToast,
} from "@runwayledger/ui";
import { InkBand, Row, Specimen, State } from "@/components/specimen";

type DialogDemo = "issue" | "busy" | "error" | "retire" | null;

const keys = <T extends object>(labels: T) => Object.keys(labels) as Array<keyof T>;

export default function FeedbackPage() {
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogDemo>(null);
  const close = () => setDialog(null);

  // The busy state holds both actions, so the demo lets go by itself.
  useEffect(() => {
    if (dialog !== "busy") return;
    const timer = setTimeout(() => setDialog(null), 3000);
    return () => clearTimeout(timer);
  }, [dialog]);
  const confirmed = () => {
    setDialog(null);
    toast.show({ title: "Confirmed in the preview", description: "Nothing was sent: the preview has no API." });
  };

  return (
    <>
      <PageHeader
        title="Feedback"
        description="One cobalt primary action a screen. Danger only inside the dialog that confirms it. Toasts for results the screen does not already show."
      />
      <Specimen title="Buttons" intro="Square, 2px borders, the verb of the action as the label. Small buttons sit in dense table rows and still reach a 44px hit target.">
        <State name="Variants">
          <Row>
            <Button variant="primary">Issue Invoice</Button>
            <Button>Re-price draft</Button>
            <Button variant="quiet">Cancel</Button>
          </Row>
        </State>
        <State name="Danger, inside a confirm only">
          <Row>
            <Button variant="danger">Retire stand</Button>
          </Row>
        </State>
        <State name="Small, for table rows">
          <Row>
            <Button size="small">Edit</Button>
            <Button size="small">Retire</Button>
          </Row>
        </State>
        <State name="Busy and disabled">
          <Row>
            <Button variant="primary" busy>Issue Invoice</Button>
            <Button disabled title="An issued Invoice never changes">Edit lines</Button>
          </Row>
        </State>
        <State name="On the ink band">
          <InkBand>
            <Row>
              <Button size="small">Clear to land</Button>
              <Button size="small" disabled>Record landing</Button>
            </Row>
          </InkBand>
        </State>
      </Specimen>
      <Specimen title="Status badges" intro="Movement and Invoice states in the glossary's words. Amber asks for attention, cobalt is live, ink is settled, dashed is done and off the board. The label always carries the meaning.">
        <State name="Arrival">
          <Row>{keys(ARRIVAL_BADGE_LABELS).map((state) => <StatusBadge key={state} kind="arrival" state={state} />)}</Row>
        </State>
        <State name="Departure">
          <Row>{keys(DEPARTURE_BADGE_LABELS).map((state) => <StatusBadge key={state} kind="departure" state={state} />)}</Row>
        </State>
        <State name="Invoice">
          <Row>{keys(INVOICE_BADGE_LABELS).map((state) => <StatusBadge key={state} kind="invoice" state={state} />)}</Row>
        </State>
        <State name="On the ink band">
          <InkBand>
            <Row>{keys(ARRIVAL_BADGE_LABELS).map((state) => <StatusBadge key={state} kind="arrival" state={state} />)}</Row>
          </InkBand>
        </State>
      </Specimen>
      <Specimen title="Confirm dialog" intro="For what cannot be undone. Cancel takes first focus, Escape and the backdrop cancel, and retiring a record asks for its name.">
        <State name="Default">
          <Row><Button onClick={() => setDialog("issue")}>Open the issue confirm</Button></Row>
        </State>
        <State name="Type to confirm">
          <Row><Button onClick={() => setDialog("retire")}>Open the retire confirm</Button></Row>
        </State>
        <State name="Busy">
          <Row><Button onClick={() => setDialog("busy")}>Open while busy (closes in 3s)</Button></Row>
        </State>
        <State name="Error">
          <Row><Button onClick={() => setDialog("error")}>Open with an error</Button></Row>
        </State>
      </Specimen>
      <Specimen title="Toast" intro="Bottom right. A status leaves after six seconds unless the pointer or focus is on it; an error stays until dismissed.">
        <State name="Status">
          <Row>
            <Button onClick={() => toast.show({ title: "Exchange rate added", description: "From 1 Dec 2026: 120.00 BDT per USD (sample)." })}>Show a status</Button>
          </Row>
        </State>
        <State name="Error">
          <Row>
            <Button onClick={() => toast.show({ tone: "error", title: "Could not issue Invoice 0042", description: "No Exchange rate covers 10 Dec 2026." })}>Show an error</Button>
          </Row>
        </State>
      </Specimen>
      <Specimen title="Loading, empty and error" intro="For any region that loads data. Tables carry these built in.">
        <State name="Loading">
          <LoadingState label="Loading the Movement history…" lines={4} />
        </State>
        <State name="Empty">
          <EmptyState
            title="No Exchange rates yet"
            description="USD Invoices cannot be issued until a rate covers their issue day."
            action={<Button variant="primary">Add Exchange rate</Button>}
          />
        </State>
        <State name="Error">
          <ErrorState title="Could not load the Movement history" message="The API did not answer. Check your connection, then retry." onRetry={() => {}} />
        </State>
      </Specimen>

      <ConfirmDialog
        open={dialog === "issue" || dialog === "busy" || dialog === "error"}
        title="Issue Invoice 0042?"
        confirmLabel="Issue Invoice"
        busy={dialog === "busy"}
        error={dialog === "error" ? "No Exchange rate covers 10 Dec 2026. Add one, then issue." : undefined}
        onConfirm={confirmed}
        onCancel={close}
      >
        It gets the next Invoice number and never changes again. Corrections need a Credit Note.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "retire"}
        title="Retire stand A01?"
        confirmLabel="Retire stand"
        tone="danger"
        confirmText="A01"
        onConfirm={confirmed}
        onCancel={close}
      >
        A01 leaves the stand list. Its history and old Invoices keep it.
      </ConfirmDialog>
    </>
  );
}
