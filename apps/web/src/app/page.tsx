import { ApiStatusBadge } from "./api-status-badge";
import { SessionPanel } from "./session-panel";

export default function HomePage() {
  return (
    <main>
      <h1>RunwayLedger</h1>
      <p>Runway operations and billing for airports.</p>
      <ApiStatusBadge />
      <SessionPanel />
    </main>
  );
}
