"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type Airport, AIRPORT_ADMIN_ROLE, type AirportMember, type TariffVersion } from "@runwayledger/contracts";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import layout from "../configuration/configuration.module.css";
import { RuleSummary, TariffEditor } from "./tariff-editor";
import styles from "./tariffs.module.css";

export default function TariffsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={layout.page}>
      <Link href="/">Home</Link>
      <h1>Tariff versions</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && role.data?.role === AIRPORT_ADMIN_ROLE ? (
        <TariffVersions key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id} actorId={session.data.user.id} />
      ) : (
        <p>Only an Airport Admin can manage Tariff versions at the active Airport.</p>
      )}
    </main>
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
  const [notice, setNotice] = useState<string>();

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
  }, [airportPath, path]);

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

  if (!airport || !versions) {
    return error ? <p role="alert">{error}</p> : <p>Loading Tariff versions…</p>;
  }

  const mayWrite = airport.baseCurrency === "BDT";
  return (
    <>
      <p>{airport.name} · {airport.baseCurrency} · {airport.timezone} · <Link href="/configuration#audit-log">Airport audit log</Link></p>
      {!mayWrite && <p>Tariff version creation is available for BDT Airports.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor ? (
        <TariffEditor
          key={editor === "new" ? "new" : editor.id}
          members={members} actorId={actorId} latestDate={versions[0]?.effectiveFrom}
          version={editor === "new" ? undefined : editor} save={save} cancel={() => setEditor(undefined)}
        />
      ) : mayWrite && (
        <button type="button" onClick={() => { setNotice(undefined); setEditor("new"); }}>New Tariff version</button>
      )}
      <section className={layout.section} aria-label="Tariff timeline">
        {versions.length === 0 && <p>No Tariff versions yet.</p>}
        {versions.map((version) => (
          <article key={version.id} className={styles.version}>
            <h2>Effective from {version.effectiveFrom}</h2>
            <p>
              {version.effectiveTo ? `Ends before ${version.effectiveTo}` : "Open-ended"}
              {" · Approved by "}{version.approvedByName}
              {version.usedAt && " · Locked after pricing a Movement"}
            </p>
            {mayWrite && !version.usedAt && !editor && (
              <button type="button" onClick={() => { setNotice(undefined); setEditor(version); }}>Edit version</button>
            )}
            <details>
              <summary>View rules ({version.rules.length})</summary>
              <ol>
                {version.rules.map((rule, index) => <li key={index}><RuleSummary rule={rule} /></li>)}
              </ol>
            </details>
          </article>
        ))}
      </section>
    </>
  );
}
