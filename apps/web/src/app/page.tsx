import { ApiStatusBadge } from "./api-status-badge";

export default function HomePage() {
  return (
    <main>
      <h1>RunwayLedger</h1>
      <p>Runway operations and billing for airports.</p>
      <ApiStatusBadge />
    </main>
  );
}
