"use client";

import { Button, DataTable } from "@runwayledger/ui";
import { landingQueue, takeoffQueue } from "@/mocks/movements";
import { AirportMeta, Screen, Section } from "@/screens/kit";
import { arrivalColumns, departureColumns } from "@/screens/movement-columns";
import { usePreviewState, useRetry, useRows } from "@/screens/preview-state";

export default function LiveBoardScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const landing = landingQueue();
  const takeoff = takeoffQueue();
  const landingRows = useRows(landing);
  const takeoffRows = useRows(takeoff);

  return (
    <Screen
      title="Live clearance board"
      description="Both clearance queues for the active Airport. A change ATC records anywhere reaches this board without a refresh; a client signed in to another Airport receives nothing."
      meta={<AirportMeta extra={<span role="status">{preview === "error" ? "Live updates paused" : "Live"}</span>} />}
      actions={<Button onClick={retry}>Refresh board</Button>}
    >
      <Section title="Landing clearance queue" description="Emergency first, then priority, then request time. The row that just changed is marked.">
        <DataTable
          caption="Landing clearance queue"
          variant="board"
          columns={arrivalColumns}
          state={landingRows}
          rowKey={(arrival) => arrival.id}
          highlightKey={landing[0]?.id}
          empty={{ title: "No aircraft awaiting landing clearance" }}
          errorTitle="Board disconnected"
          onRetry={retry}
        />
      </Section>
      <Section title="Take-off clearance queue">
        <DataTable
          caption="Take-off clearance queue"
          variant="board"
          columns={departureColumns}
          state={takeoffRows}
          rowKey={(departure) => departure.id}
          empty={{ title: "No aircraft awaiting take-off clearance" }}
          errorTitle="Board disconnected"
          onRetry={retry}
        />
      </Section>
    </Screen>
  );
}
