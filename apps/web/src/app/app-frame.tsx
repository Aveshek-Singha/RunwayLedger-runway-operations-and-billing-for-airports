"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode } from "react";
import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { AirportSwitcher, type AirportListState, AppShell, Button, type LinkComponent, SignedInUser, ToastProvider } from "@runwayledger/ui";
import { authClient } from "@/lib/auth-client";
import { navLinks } from "./nav-links";
import styles from "./app-frame.module.css";

const ShellLink: LinkComponent = ({ href, ...props }) => <Link href={href} {...props} />;
const roleLabels: Record<string, string> = {
  airport_admin: "Airport Admin",
  atc: "ATC",
  finance: "Finance",
  management: "Management",
};

export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return children;
  if (pathname === "/sign-in") {
    return (
      <main id="main-content" className={styles.bare}>
        <div className={styles.bareInner}>
          <p className={styles.wordmark}>RunwayLedger</p>
          {children}
        </div>
      </main>
    );
  }
  return <ToastProvider><SessionFrame pathname={pathname}>{children}</SessionFrame></ToastProvider>;
}

function SessionFrame({ children, pathname }: { children: ReactNode; pathname: string }) {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();

  async function signOut() {
    await authClient.signOut();
    router.refresh();
  }

  if (!session) {
    return <AppShell linkComponent={ShellLink} navigation={isPending ? [] : navLinks(pathname, null)}>{children}</AppShell>;
  }
  if (session.user.role === SUPER_ADMIN_ROLE) {
    return (
      <AppShell linkComponent={ShellLink} navigation={navLinks(pathname, SUPER_ADMIN_ROLE)} user={<SignedInUser name={session.user.name} roleLabel="Super Admin" onSignOut={signOut} />}>
        {children}
      </AppShell>
    );
  }
  return <AirportFrame pathname={pathname} name={session.user.name} onSignOut={signOut}>{children}</AirportFrame>;
}

function AirportFrame({ children, pathname, name, onSignOut }: { children: ReactNode; pathname: string; name: string; onSignOut: () => void }) {
  const { data: airports, isPending, error, refetch } = authClient.useListOrganizations();
  const { data: active } = authClient.useActiveOrganization();
  const { data: activeRole } = authClient.useActiveMemberRole();
  const role = activeRole?.role ?? "";
  const state: AirportListState = isPending
    ? { status: "loading" }
    : error
      ? { status: "error", message: "Could not load your Airports." }
      : { status: "ready", airports: airports ?? [] };

  return (
    <AppShell
      linkComponent={ShellLink}
      navigation={navLinks(pathname, "user", role)}
      airportSwitcher={(
        <>
          <AirportSwitcher state={state} activeId={active?.id ?? null} onChange={(organizationId) => void authClient.organization.setActive({ organizationId })} />
          {state.status === "error" && <Button onClick={() => void refetch()}>Retry</Button>}
        </>
      )}
      user={<SignedInUser name={name} roleLabel={roleLabels[role]} onSignOut={onSignOut} />}
    >
      {children}
    </AppShell>
  );
}
