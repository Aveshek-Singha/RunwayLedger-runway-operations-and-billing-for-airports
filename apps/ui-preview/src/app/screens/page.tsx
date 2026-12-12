"use client";

import Link from "next/link";
import { type Column, DataTable } from "@runwayledger/ui";
import { GROUP_ORDER, SCREENS, type ScreenEntry } from "@/screens/registry";
import styles from "@/screens/screens.module.css";
import { Screen, Section } from "@/screens/kit";

const columns: Column<ScreenEntry>[] = [
  { key: "screen", header: "Screen", rowHeader: true, cell: (screen) => <Link className={styles.cellLink} href={screen.href}>{screen.title}</Link> },
  { key: "seenBy", header: "Seen by", cell: (screen) => screen.seenBy },
  { key: "source", header: "Drawn from", cell: (screen) => screen.source },
];

export default function ScreensIndexPage() {
  return (
    <Screen
      title="Every screen"
      description="Each RunwayLedger screen, drawn from @runwayledger/ui on sample data. Screens that exist match their page in apps/web; the rest match their ticket. Nothing here calls the API."
      meta={<span>{SCREENS.length} screens. On each one, the bar above the title switches its data between full, loading, empty and error.</span>}
    >
      {GROUP_ORDER.map((group) => (
        <Section key={group} title={group}>
          <DataTable
            caption={`${group} screens`}
            columns={columns}
            state={{ status: "ready", rows: SCREENS.filter((screen) => screen.group === group) }}
            rowKey={(screen) => screen.href}
          />
        </Section>
      ))}
    </Screen>
  );
}
