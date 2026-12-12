"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { AirportSwitcher, type AirportListState, AppShell, EmptyState, type LinkComponent, type NavGroup, PageHeader, SignedInUser, ToastProvider, useToast } from "@runwayledger/ui";
import { activeAirport, airports } from "@/mocks/airports";
import { GROUP_ORDER, SAMPLE_USERS, SCREENS, screenFor } from "@/screens/registry";
import { PreviewStateProvider, PreviewStrip, usePreviewState } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

export const PAGES = [
  { label: "Overview", href: "/" },
  { label: "Foundations", href: "/foundations" },
  { label: "Navigation", href: "/navigation" },
  { label: "Tables", href: "/tables" },
  { label: "Forms", href: "/forms" },
  { label: "Feedback", href: "/feedback" },
];

const NextLink: LinkComponent = ({ href, ...rest }) => <Link href={href} {...rest} />;

export function CatalogueFrame({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <PreviewStateProvider>
        <Frame>{children}</Frame>
      </PreviewStateProvider>
    </ToastProvider>
  );
}

function catalogueNav(pathname: string): NavGroup[] {
  return [
    { label: "Catalogue", items: PAGES.map((page) => ({ ...page, current: page.href === pathname })) },
    { label: "Screens", items: [{ label: "Every screen", href: "/screens", current: pathname === "/screens" }] },
  ];
}

function screensNav(pathname: string): NavGroup[] {
  const groups: NavGroup[] = GROUP_ORDER.map((group) => ({
    label: group,
    items: SCREENS.filter((screen) => screen.group === group).map((screen) => ({ label: screen.nav, href: screen.href, current: screen.href === pathname })),
  }));
  return [...groups, { label: "Preview", items: [{ label: "Every screen", href: "/screens" }, { label: "Components", href: "/" }] }];
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const toast = useToast();
  const preview = usePreviewState();
  const [activeId, setActiveId] = useState<string | null>(airports[0]!.id);
  const screen = screenFor(pathname);
  const inScreens = pathname.startsWith("/screens");
  const selectedAirport = airports.find(({ id }) => id === activeId);
  const missingFixtures = screen && screen.role !== "super_admin" && screen.href !== "/screens/home"
    && screen.href !== "/screens/aircraft-types" && selectedAirport && selectedAirport.id !== activeAirport.id;

  if (screen?.role === "signed_out") {
    return (
      <main id="main-content" tabIndex={-1} className={styles.bare}>
        <div className={styles.bareInner}>
          <PreviewStrip pathname={pathname} />
          {children}
        </div>
      </main>
    );
  }

  const user = SAMPLE_USERS[screen?.role ?? "atc"];
  // The home screen shows the switcher in each of its states; every other screen has an Airport chosen.
  const switcherState: AirportListState =
    screen?.href === "/screens/home" && preview !== "full"
      ? preview === "loading"
        ? ({ status: "loading" })
        : preview === "error"
          ? ({ status: "error", message: "Could not load your Airports." })
          : ({ status: "ready", airports: [] })
      : ({ status: "ready", airports });

  return (
    <AppShell
      linkComponent={NextLink}
      navigation={inScreens ? screensNav(pathname) : catalogueNav(pathname)}
      airportSwitcher={
        screen?.role === "super_admin" ? undefined : (
          <AirportSwitcher state={switcherState} activeId={activeId} onChange={setActiveId} />
        )
      }
      user={
        <SignedInUser
          name={user.name}
          roleLabel={user.roleLabel}
          onSignOut={() => toast.show({ title: "The preview has no sign-in", description: "Sign out works in the web app." })}
        />
      }
    >
      {inScreens && <PreviewStrip pathname={pathname} />}
      {missingFixtures ? (
        <div className={styles.screen}>
          <PageHeader title={screen.title} meta={selectedAirport.name} />
          <EmptyState title={`No sample records for ${selectedAirport.iataCode}`} description={`Choose ${activeAirport.iataCode} to explore the sample records for this screen.`} />
        </div>
      ) : children}
    </AppShell>
  );
}
