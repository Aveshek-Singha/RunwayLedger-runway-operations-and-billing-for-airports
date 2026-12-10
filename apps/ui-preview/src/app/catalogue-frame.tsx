"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AirportSwitcher, AppShell, type LinkComponent, SignedInUser, ToastProvider, useToast } from "@runwayledger/ui";
import { airports } from "@/mocks/airports";
import { signedInUser } from "@/mocks/users";
import { useState } from "react";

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
      <Frame>{children}</Frame>
    </ToastProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const toast = useToast();
  const [activeId, setActiveId] = useState(airports[0]!.id);

  return (
    <AppShell
      linkComponent={NextLink}
      navigation={[{ label: "Catalogue", items: PAGES.map((page) => ({ ...page, current: page.href === pathname })) }]}
      airportSwitcher={<AirportSwitcher state={{ status: "ready", airports }} activeId={activeId} onChange={setActiveId} />}
      user={
        <SignedInUser
          name={signedInUser.name}
          roleLabel="ATC"
          onSignOut={() => toast.show({ title: "The preview has no sign-in", description: "Sign out works in the web app." })}
        />
      }
    >
      {children}
    </AppShell>
  );
}
