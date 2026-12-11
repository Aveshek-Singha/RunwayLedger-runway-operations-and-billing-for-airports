"use client";

import { useState } from "react";
import { AirportSwitcher, Breadcrumbs, Button, PageHeader, SignedInUser, Tabs } from "@runwayledger/ui";
import { InkBand, Specimen, State } from "@/components/specimen";
import { activeAirport, airports } from "@/mocks/airports";
import { signedInUser } from "@/mocks/users";

const statusTabs = [
  { id: "draft", label: "Draft", content: <p>Drafts Finance can still change.</p> },
  { id: "issued", label: "Issued", content: <p>Issued Invoices: final, numbered, never changed.</p> },
  { id: "credit-notes", label: "Credit Notes", content: <p>Credit Notes against issued Invoices.</p>, disabled: true },
];

export default function NavigationPage() {
  const [tab, setTab] = useState("draft");
  const [activeId, setActiveId] = useState<string | null>(activeAirport.id);

  return (
    <>
      <PageHeader
        title="Navigation"
        description="The frame around this page is the app shell: the ink top bar with the Airport switcher and the signed-in user, and a sidebar that folds into a menu under 60rem."
      />
      <Specimen title="Page header" intro="One per screen: the h1 in the glossary's words, a line on what the screen is for, the Airport context, and the screen's main action.">
        <State name="With breadcrumbs, context and actions">
          <PageHeader
            level={4}
            title="Arrivals"
            breadcrumbs={<Breadcrumbs items={[{ label: "Operations", href: "/navigation" }, { label: "Arrivals" }]} />}
            meta={`${activeAirport.iataCode}, ${activeAirport.timezone} time`}
            actions={<Button variant="primary">Request landing</Button>}
          />
        </State>
        <State name="Title and description only">
          <PageHeader level={4} title="Exchange rates" description="Dated USD-to-BDT rates. A USD Invoice keeps the rate in force on its issue day." />
        </State>
      </Specimen>
      <Specimen title="Breadcrumbs" intro="For screens below a list: an Invoice under Invoices, a Tariff version under Tariffs.">
        <State name="Two levels">
          <Breadcrumbs items={[{ label: "Invoices", href: "/navigation" }, { label: "Invoice 0042" }]} />
        </State>
        <State name="Three levels">
          <Breadcrumbs items={[{ label: "Configuration", href: "/navigation" }, { label: "Tariff versions", href: "/navigation" }, { label: "From 1 Dec 2026" }]} />
        </State>
      </Specimen>
      <Specimen title="Tabs" intro="Views of one list. Arrow keys move between tabs, Home and End jump, Tab moves into the panel. Keep the tab in the URL." wide>
        <State name="Default, with a disabled tab">
          <Tabs label="Invoice status" tabs={statusTabs} value={tab} onChange={setTab} />
        </State>
      </Specimen>
      <Specimen title="Airport switcher" intro="Lives in the top bar's slot, on the ink band. Switching changes every screen's data.">
        <State name="Full">
          <InkBand>
            <AirportSwitcher state={{ status: "ready", airports }} activeId={activeId} onChange={setActiveId} />
          </InkBand>
        </State>
        <State name="No Airport chosen yet">
          <InkBand>
            <AirportSwitcher state={{ status: "ready", airports }} activeId={null} onChange={setActiveId} />
          </InkBand>
        </State>
        <State name="Loading">
          <InkBand>
            <AirportSwitcher state={{ status: "loading" }} activeId={null} onChange={() => {}} />
          </InkBand>
        </State>
        <State name="Empty">
          <InkBand>
            <AirportSwitcher state={{ status: "ready", airports: [] }} activeId={null} onChange={() => {}} />
          </InkBand>
        </State>
        <State name="Error">
          <InkBand>
            <AirportSwitcher state={{ status: "error", message: "Could not load your Airports. Reload to try again." }} activeId={null} onChange={() => {}} />
          </InkBand>
        </State>
        <State name="Disabled while switching">
          <InkBand>
            <AirportSwitcher state={{ status: "ready", airports }} activeId={activeId} onChange={() => {}} disabled />
          </InkBand>
        </State>
      </Specimen>
      <Specimen title="Signed-in user" intro="The other top-bar slot: who is working, in which role, and the way out.">
        <State name="Default">
          <InkBand>
            <SignedInUser name={signedInUser.name} roleLabel="ATC" onSignOut={() => {}} />
          </InkBand>
        </State>
        <State name="Signing out">
          <InkBand>
            <SignedInUser name={signedInUser.name} roleLabel="ATC" onSignOut={() => {}} signingOut />
          </InkBand>
        </State>
      </Specimen>
    </>
  );
}
