"use client";

import Link from "next/link";
import { useState } from "react";
import type { TariffRuleInput, TariffVersion } from "@runwayledger/contracts";
import { Button, type Column, DataTable, formatMoney, SelectField, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { members, tariffVersions } from "@/mocks/setup";
import { FormPanel, Screen, Section } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";
import { BASIS_LABELS, RuleFields } from "@/screens/tariff-rule-fields";
import styles from "@/screens/screens.module.css";

function rate(rule: TariffRuleInput) {
  if (rule.basis === "percentage") return `${rule.rateBps / 100}% ${rule.effect}`;
  if ("slabs" in rule && rule.slabs) return `${rule.slabs.length} slabs`;
  return "rateMinor" in rule && rule.rateMinor !== undefined ? formatMoney(rule.rateMinor, "BDT") : "";
}

function conditions(rule: TariffRuleInput) {
  const parts = Object.entries(rule.conditions ?? {}).map(([key, value]) => (typeof value === "boolean" ? `${key} ${value ? "yes" : "no"}` : `${key} ${value}`));
  return parts.length ? parts.join(", ") : "Every Movement";
}

const ruleColumns: Column<TariffRuleInput>[] = [
  { key: "charge", header: "Charge type", rowHeader: true, cell: (rule) => rule.chargeType },
  { key: "basis", header: "Basis", cell: (rule) => BASIS_LABELS[rule.basis] + ("time" in rule && rule.time ? `, ${rule.time}` : "") },
  { key: "rate", header: "Rate", numeric: true, cell: rate },
  { key: "conditions", header: "Movement conditions", cell: conditions },
];

const latest = tariffVersions.at(-1)!;

export default function TariffsScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const versions = useRows(tariffVersions);
  const [viewing, setViewing] = useState<TariffVersion>(tariffVersions[1]!);
  const [editor, setEditor] = useState<"new" | TariffVersion | null>(null);
  const [rules, setRules] = useState([1]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const versionColumns: Column<TariffVersion>[] = [
    { key: "from", header: "Effective from", rowHeader: true, cell: (version) => version.effectiveFrom },
    { key: "to", header: "Ends", cell: (version) => (version.effectiveTo ? `Before ${version.effectiveTo}` : "Open-ended") },
    { key: "approver", header: "Approver", cell: (version) => version.approvedByName },
    { key: "rules", header: "Rules", numeric: true, cell: (version) => version.rules.length },
    { key: "use", header: "Use", cell: (version) => (version.usedAt ? "Priced Movements; read-only" : "Not used yet") },
  ];

  const editing = editor && editor !== "new" ? editor : null;

  return (
    <Screen
      title="Tariff versions"
      description="Each version is one dated edition of the Tariff, in BDT. A Movement is priced by the version in force when it happened; a version that has priced a Movement can no longer change."
      meta={<span className={styles.meta}><span>{activeAirport.name}, BDT, {activeAirport.timezone}</span><Link href="/screens/configuration#audit-log">Airport audit log</Link></span>}
      actions={<Button variant="primary" onClick={() => { setEditor("new"); setRules([1]); }}>New Tariff version</Button>}
    >
      <Section title="Tariff timeline">
        <DataTable
          caption="Tariff timeline"
          columns={versionColumns}
          state={versions}
          rowKey={(version) => version.id}
          rowActions={(version) => (
            <span className={styles.inline}>
              <Button size="small" aria-label={`View rules from ${version.effectiveFrom}`} aria-pressed={viewing.id === version.id} onClick={() => setViewing(version)}>
                Rules
              </Button>
              {!version.usedAt && (
                <Button size="small" aria-label={`Edit version from ${version.effectiveFrom}`} onClick={() => { setEditor(version); setRules(version.rules.map((_, index) => index + 1)); }}>
                  Edit
                </Button>
              )}
            </span>
          )}
          empty={{ title: "No Tariff versions yet", description: "Movements cannot be priced until one is in force.", action: <Button size="small" onClick={() => setEditor("new")}>New Tariff version</Button> }}
          onRetry={retry}
        />
      </Section>
      {versions.status === "ready" && versions.rows.length > 0 && (
        <Section title={`Rules from ${viewing.effectiveFrom}`} description={viewing.usedAt ? "Read-only: this version has priced Movements." : undefined}>
          <DataTable caption={`Rules from ${viewing.effectiveFrom}`} columns={ruleColumns} state={{ status: "ready", rows: viewing.rules }} rowKey={(rule) => rule.chargeType} />
        </Section>
      )}
      {editor && (
        <Section title={editing ? `Edit version from ${editing.effectiveFrom}` : "New Tariff version"}>
          <FormPanel
            label={editing ? `Edit version from ${editing.effectiveFrom}` : "New Tariff version"}
            description={editing ? undefined : `Choose a date after ${latest.effectiveFrom}. The previous version ends on the new date.`}
            onSubmit={(data) => {
              const next: Record<string, string> = {};
              if (!editing && !(String(data.get("effective-from") ?? "") > latest.effectiveFrom)) next.from = `Choose a date after ${latest.effectiveFrom}.`;
              if (!data.get("approver")) next.approver = "Choose the Airport member who approved it.";
              rules.forEach((key) => {
                if (!String(data.get(`rule-${key}-charge`) ?? "").trim()) next[`rule-${key}-charge`] = "Name the charge.";
                if (data.has(`rule-${key}-rate`) && !data.get(`rule-${key}-rate`)) next[`rule-${key}-rate`] = "Enter the rate.";
              });
              setErrors(next);
              if (Object.keys(next).length === 0) notSent("Save version");
            }}
            actions={
              <>
                <Button type="submit" variant="primary">Save version</Button>
                <Button onClick={() => setRules((list) => [...list, Math.max(...list) + 1])}>Add rule</Button>
                <Button variant="quiet" onClick={() => { setEditor(null); setErrors({}); }}>Cancel</Button>
              </>
            }
          >
            {!editing && <TextField label="Effective from" name="effective-from" type="date" required error={errors.from} />}
            <SelectField label="Approver" name="approver" placeholder="Choose an Airport member" required error={errors.approver} defaultValue={editing?.approvedById} options={members.map((member) => ({ value: member.userId, label: member.name }))} />
            {rules.map((key, index) => (
              <RuleFields
                key={key}
                id={key}
                number={index + 1}
                initial={editing?.rules[index]}
                errors={errors}
                onRemove={rules.length > 1 ? () => setRules((list) => list.filter((item) => item !== key)) : undefined}
              />
            ))}
          </FormPanel>
        </Section>
      )}
    </Screen>
  );
}
