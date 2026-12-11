"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, type Column, DataTable, ErrorState, LoadingState, useToast } from "@runwayledger/ui";
import { Screen, Section } from "../screen";
import { type Airport, AIRPORT_ADMIN_ROLE, type AirportMember, type TariffVersion } from "@runwayledger/contracts";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "../screen.module.css";
import { RuleSummary, TariffEditor } from "./tariff-editor";

export default function TariffsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <Screen title="Tariff versions">
      {session.isPending || airport.isPending || role.isPending ? (
        <LoadingState label="Loading Airport access…" />
      ) : session.data && airport.data && role.data?.role === AIRPORT_ADMIN_ROLE ? (
        <TariffVersions key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id} actorId={session.data.user.id} />
      ) : (
        <p>Only an Airport Admin can manage Tariff versions at the active Airport.</p>
      )}
    </Screen>
  );
}

async function read<T>(path: string): Promise<T> {
  const result = await api<T>(path);
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

function TariffVersions({ airportId, actorId }: { airportId: string; actorId: string }) {
  const airportPath = `/airports/${airportId}`;
  const path = `${airportPath}/tariff-versions`;
  const [airport, setAirport] = useState<Airport>();
  const [members, setMembers] = useState<AirportMember[]>([]);
  const [versions, setVersions] = useState<TariffVersion[]>();
  const [editor, setEditor] = useState<"new" | TariffVersion>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const notice = useRef<number>(undefined);
  const toast = useToast();

  function setNotice(message?: string) {
    if (notice.current !== undefined) toast.dismiss(notice.current);
    notice.current = message === undefined ? undefined : toast.show({ title: message });
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      read<Airport>(airportPath), read<AirportMember[]>(`${airportPath}/members`), read<TariffVersion[]>(path),
    ]).then(([details, people, rows]) => {
      if (!cancelled) {
        setAirport(details);
        setMembers(people);
        setVersions(rows);
      }
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load Tariff versions.");
    });
    return () => { cancelled = true; };
  }, [airportPath, path, attempt]);

  async function save(body: object, versionId?: string) {
    const response = await api<TariffVersion>(versionId ? `${path}/${versionId}` : path, {
      method: versionId ? "PATCH" : "POST", body,
    });
    if (!response.ok) throw new Error(response.message);
    try {
      setVersions(await read<TariffVersion[]>(path));
      setError(undefined);
    } catch {
      setError("The version was saved. Refresh the page to reload the Tariff timeline.");
    } finally {
      setEditor(undefined);
      setNotice("Tariff version saved.");
    }
  }

  function retry() {
    setError(undefined);
    setAttempt((value) => value + 1);
  }

  if (!airport || !versions) {
    return error
      ? <ErrorState title="Could not load Tariff versions" message={error} onRetry={retry} />
      : <LoadingState label="Loading Tariff versions…" />;
  }

  const mayWrite = airport.baseCurrency === "BDT";
  const columns: Column<TariffVersion>[] = [
    { key: "effective", header: "Effective from", rowHeader: true, cell: (version) => version.effectiveFrom },
    { key: "end", header: "End date", cell: (version) => version.effectiveTo ? `Ends before ${version.effectiveTo}` : "Open-ended" },
    { key: "approver", header: "Approved by", cell: (version) => <span className={styles.wrap}>{version.approvedByName}</span> },
    { key: "status", header: "Status", cell: (version) => version.usedAt ? "Locked after pricing a Movement" : null },
    { key: "rules", header: "Rules", cell: (version) => (
      <details>
        <summary className={styles.disclosure}>View rules ({version.rules.length})</summary>
        <DataTable
          caption={`Rules effective from ${version.effectiveFrom}`}
          columns={[{ key: "rule", header: "Rule", rowHeader: true, cell: (row) => <RuleSummary rule={row.rule} /> }]}
          state={{ status: "ready", rows: version.rules.map((rule, index) => ({ rule, index })) }}
          rowKey={(row) => String(row.index)}
          empty={{ title: "No rules", description: "A Tariff version lists its pricing rules here." }}
        />
      </details>
    ) },
  ];
  return (
    <>
      <div className={styles.meta}>
        <span>{airport.name}</span>
        <span>{airport.baseCurrency}</span>
        <span>{airport.timezone}</span>
        <Link href="/configuration#audit-log">Airport audit log</Link>
      </div>
      {!mayWrite && <p>Tariff version creation is available for BDT Airports.</p>}
      {error && <ErrorState title="Could not reload the Tariff timeline" message={error} onRetry={retry} />}
      {editor ? (
        <TariffEditor
          key={editor === "new" ? "new" : editor.id}
          members={members} actorId={actorId} latestDate={versions[0]?.effectiveFrom}
          version={editor === "new" ? undefined : editor} save={save} cancel={() => setEditor(undefined)}
        />
      ) : mayWrite && (
        <div><Button type="button" variant="primary" onClick={() => { setNotice(undefined); setEditor("new"); }}>New Tariff version</Button></div>
      )}
      <Section title="Tariff timeline">
        <DataTable
          caption="Tariff timeline"
          columns={columns}
          rowKey={(version) => version.id}
          state={{ status: "ready", rows: versions }}
          empty={{ title: "No Tariff versions yet.", description: mayWrite ? "Create a Tariff version to set the Airport’s charges." : "Tariff version creation is available for BDT Airports." }}
          rowActions={mayWrite && !editor ? (version) => (
            !version.usedAt && <Button type="button" size="small" onClick={() => { setNotice(undefined); setEditor(version); }}>Edit version</Button>
          ) : undefined}
        />
      </Section>
    </>
  );
}
