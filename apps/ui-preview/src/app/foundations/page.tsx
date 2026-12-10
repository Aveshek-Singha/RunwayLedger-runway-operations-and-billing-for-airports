"use client";

import { PageHeader } from "@runwayledger/ui";
import { Specimen, State } from "@/components/specimen";
import styles from "./foundations.module.css";

const colours = [
  ["--color-paper", "The page"],
  ["--color-paper-2", "Wells, the sidebar, the filter bar, skeletons"],
  ["--color-paper-3", "Inputs and dialogs"],
  ["--color-ink", "Text, 2px borders, the top bar, the board, the chosen item"],
  ["--color-ink-2", "Secondary text"],
  ["--color-muted", "Hints, table heads, captions"],
  ["--color-rule", "Row dividers"],
  ["--color-accent", "Cobalt: what is live, the primary action, focus"],
  ["--color-accent-2", "Amber: figures on ink, and waiting states under ink text"],
  ["--color-error", "Field errors, failed loads, the danger action"],
] as const;

const typeSteps = [
  ["--text-display", "Page title, h1"],
  ["--text-section", "Section head, h2"],
  ["--text-lg", "Board figures"],
  ["--text-md", "Body, inputs"],
  ["--text-sm", "Tables, labels, buttons"],
  ["--text-xs", "Badges, group labels"],
] as const;

const spaceSteps = ["--space-2xs", "--space-xs", "--space-sm", "--space-md", "--space-lg", "--space-xl", "--space-2xl"] as const;

export default function FoundationsPage() {
  return (
    <>
      <PageHeader title="Foundations" description="Tokens every component reads. Change a value in tokens.css, never in a component." />
      <Specimen title="Colour roles" intro="Cool grey paper and blue-black ink. Cobalt marks what is live; amber marks figures and waiting." wide>
        <dl className={styles.swatches}>
          {colours.map(([token, role]) => (
            <div key={token} className={styles.swatch}>
              <span className={styles.chip} style={{ background: `var(${token})` }} aria-hidden="true" />
              <dt className={styles.token}>{token}</dt>
              <dd className={styles.role}>{role}</dd>
            </div>
          ))}
        </dl>
      </Specimen>
      <Specimen title="Type" intro="Chivo Mono throughout, three weights: 400 to read, 500 for labels, 800 for heads and figures. Every figure is tabular." wide>
        <div className={styles.scale}>
          {typeSteps.map(([token, role]) => (
            <div key={token} className={styles.step}>
              <span className={styles.stepName}>{token}</span>
              <span style={{ fontSize: `var(${token})`, fontWeight: token === "--text-display" || token === "--text-section" || token === "--text-lg" ? 800 : 400 }}>
                {role}: BDT 1,250.00 at 09:30
              </span>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen title="Spacing" intro="One scale for padding, margin and gap.">
        <State name="Scale">
          <div className={styles.scale}>
            {spaceSteps.map((token) => (
              <div key={token} className={styles.step}>
                <span className={styles.stepName}>{token}</span>
                <span className={styles.bar} style={{ inlineSize: `var(${token})` }} aria-hidden="true" />
              </div>
            ))}
          </div>
        </State>
        <State name="Controls">
          <p>Controls are 40px tall, 32px in dense rows, and always reach a 44px hit target. On touch screens they grow to 44px.</p>
        </State>
      </Specimen>
    </>
  );
}
