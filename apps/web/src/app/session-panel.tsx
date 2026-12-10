"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { authClient } from "@/lib/auth-client";
import { AirportSwitcher } from "./airport-switcher";

export function SessionPanel() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

  if (isPending) return null;
  if (!session) {
    return (
      <p>
        <Link href="/sign-in">Sign in</Link>
      </p>
    );
  }

  const isSuperAdmin = session.user.role === SUPER_ADMIN_ROLE;
  return (
    <section>
      <p>
        Signed in as {session.user.name} ({session.user.email}){" "}
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            router.refresh();
          }}
        >
          Sign out
        </button>
      </p>
      {isSuperAdmin ? (
        <p>
          <Link href="/admin/airports">Manage Airports</Link>
        </p>
      ) : (
        <AirportSwitcher />
      )}
    </section>
  );
}
