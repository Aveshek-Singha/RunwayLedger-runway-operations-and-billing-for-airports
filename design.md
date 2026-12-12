# Design: RunwayLedger

The locked system for every RunwayLedger screen. Pages share it; change it on purpose, because this file is the rule. The code lives in `packages/ui` (`@runwayledger/ui`), and every component can be seen in every state in `apps/ui-preview` (`pnpm --filter @runwayledger/ui-preview dev`, then http://localhost:3003).

## System

- Genre: modern-minimal.
- Shape: app screen. An ink top bar holds the Airport switcher and the signed-in user. Below it, a grouped sidebar folds into a menu under 60rem.
- Theme: Wayfind. Cool grey paper, blue-black ink, one mono face, square edges and 2px rules. Cobalt marks what is live or primary. Amber marks figures on ink.
- Axes: light paper, mono display, cool accent. Posture: committed, so ink is used as a surface (the top bar, the Movement board, toasts) and not only for text.
- Signature: the Movement board, a table on the ink band with its key figures in amber.

## Tokens

`packages/ui/src/styles/tokens.css` is the source of truth. App roles are added on top of it in `packages/ui/src/styles/index.css`.

```css
:root {
  --color-paper: oklch(95.5% 0.006 250);  --color-paper-2: oklch(91% 0.009 250);  --color-paper-3: oklch(99.5% 0.005 250);
  --color-ink: oklch(16% 0.014 262);  --color-ink-2: oklch(29% 0.014 262);  --color-muted: oklch(47% 0.016 260);
  --color-rule: oklch(80% 0.011 250);  --color-ink-rule: oklch(34% 0.014 262);
  --color-accent: oklch(51% 0.22 264);  --color-accent-2: oklch(81% 0.16 82);  --color-accent-ink: oklch(99.5% 0.003 250);
  --color-focus: oklch(51% 0.22 264);  --color-error: oklch(52% 0.19 27);  --color-success: oklch(50% 0.12 150);
  --font-display: "Chivo Mono", ui-monospace, monospace;  --font-body: var(--font-display);
  --radius-card: 0;  --rule-hair: 1px;  --rule-bar: 2px;
}
```

- **Colour roles.** Paper is the page, paper-2 is a well or a hover, and paper-3 is a raised field. Ink is text and the ink band. Muted is secondary text. Cobalt (`--color-accent`) is the primary action, the selected state and focus. Amber (`--color-accent-2`, also exposed as `--color-attention`) is for figures on ink, or a fill with ink text on it. It is never used for text on paper. Error red is for errors only; on ink it is the lighter `--color-error-on-ink`, drawn as text and a 2px rule beside the message.
- **Surface roles.** Components read `--surface`, `--on-surface`, `--surface-hover` and `--ring`, not paper and ink directly. An ink surface flips all four once: add the `surface-ink` class, as the shell bar, the board and toasts already do. Buttons, fields and badges placed inside then come out correct with no extra work.
- **Type scale** (app scale, rem): `--text-xs` 0.75, `--text-sm` 0.875, `--text-md` 1 (body), `--text-lg` 1.2 (section heads and board figures), `--text-xl` 1.44, `--text-display` 1.728 (the page title, one per screen). There is one face, Chivo Mono, served from the package through `@fontsource/chivo-mono` (latin 400, 500 and 800), so no font CDN is involved. Use 400 for body, 500 for labels and 800 for heads. Numerals are always tabular.
- **Spacing.** `--space-2xs` 4px through `--space-3xl` 96px. Use 8px (`--space-xs`) inside a control group, 16px between fields, 24px inside a panel and 40px between sections.
- **Sizes.** Controls are `--control-h` 40px, or `--control-h-s` 32px in table rows and pagination. Every control's hit area reaches `--hit` 44px. On a touch screen (`pointer: coarse`), controls are 44px tall.

## Controls

- **Primary:** a cobalt fill with white text, square, 40px. Use one per screen or dialog, for the action the screen exists for.
- **Secondary:** a 2px outline in the surface's ink. Use it for every other action.
- **Danger:** an error-red fill. Use it only on the confirm button of a dialog for an action that destroys or retires something. The row or page button that opens that dialog is Secondary (Quiet for a page-level retire), so a table never shows a column of red.
- **Quiet:** text only. Use it for "Clear filters", "Dismiss" and similar low-stakes actions.
- **Busy:** the label stays and a spinner is added. The button is `aria-disabled`, keeps its focus, and ignores clicks.
- **Focus:** a 2px `--ring` outline, shown instantly on `:focus-visible`. It is cobalt on paper and amber on ink.

## Components and when to use each

- **AppShell** wraps every signed-in screen. Use its slots for **AirportSwitcher** (the "Working in" select) and **SignedInUser** (name, Role and Sign out). Group nav links with **NavSection**. The shell provides "Skip to content" and the main landmark.
- **PageHeader** heads each screen: one title, an optional description, **Breadcrumbs** above it when the screen sits below another, and its own actions at the right. Use **Tabs** only to switch between views of one record, never as navigation between screens.
- **DataTable** is for any list of records. It has dense rows, tabular figures, sortable heads that set `aria-sort`, row actions in a pinned last column, and **Pagination** in its footer. Use `variant="board"` only for the live Movement board, and use `highlightKey` to mark the row that just changed. Under 40rem of width, each row restacks as a labelled block.
- **FilterBar** sits above a table. Apply hands the values to the page, which puts them in the URL. On a phone it folds behind a toggle that counts the filters that are on.
- **Fields:** TextField, NumberField (with a unit), MoneyField (BDT or USD; typed in major units, handed on in minor units), DateTimeField (typed and shown in the Airport's time zone, handed on in UTC; once set, its hint repeats the value day first, because the browser decides the picker's order), SelectField, Checkbox and RadioGroup. Each field has a visible label and a hint line, and an error replaces the hint in the same line so nothing moves. On submit, focus the first invalid field.
- **StatusBadge** shows a Movement or Invoice state. Cobalt means a live step, amber means it is waiting on someone, an ink fill means settled, and a dashed outline means draft or quiet. The label is always text, never colour alone.
- **ConfirmDialog** is for an action that cannot be undone, such as issuing an Invoice or retiring a stand. Focus starts on Cancel, Escape cancels, and `confirmText` makes the user type a name before a destructive confirm unlocks.
- **Toast** is for an effect the screen does not already show, and for failures. A status toast dismisses itself after 6 seconds, unless the pointer or focus is on it. An error toast stays until it is dismissed.
- **States:** every data region has four states. **LoadingState** is a skeleton plus a live "Loading…" line. **EmptyState** explains why the region is empty and what to do next. **ErrorState** says what failed and offers Retry. Full is the data itself. DataTable and AirportSwitcher take a `state` and draw all four.
- **Invoice totals** (a pattern, not yet a component) sit on a small ink plate under its lines: subtotal and VAT in paper text, the total a step larger in amber. A PDF layout prints the same figures without the plate.
- **Money** and **AirportTime** display values: an amount with its currency code, and a time in the Airport's time zone with the zone in its title.

## Motion

- Character: stiff. Changes snap in with `steps(1)` instead of easing. The updated board row blinks its marker once. Pressing a button moves it down 1px. Nothing slides or fades in.
- Under `prefers-reduced-motion: reduce`, every animation and transition ends at once. The busy spinner is the only motion that stays, because it carries meaning.

## Rules every screen keeps

- WCAG AA contrast, visible focus, full keyboard use, and 44px hit targets. Screens must work at 360px wide with no sideways scroll on the page.
- Labels, table heads and nav links use sentence case and are never letter-spaced capitals. Do not join items with middle dots.
- Write terms from `GLOSSARY.md` (Airport, Operator, Movement, Arrival, Invoice). Do not invent figures, logos or quotes; sample data says it is sample data.
- No Tailwind, no CSS-in-JS and no component library: CSS modules and the tokens above.

## Exports

`tokens.css` in `packages/ui/src/styles`. Import `@runwayledger/ui/styles.css` once in an app's root layout. The package is consumed from source through Next's `transpilePackages`.
