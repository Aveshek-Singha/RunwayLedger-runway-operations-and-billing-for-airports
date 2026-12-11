"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, type Column, ConfirmDialog, DataTable, EmptyState, ErrorState, LoadingState, SelectField, TextField, useToast } from "@runwayledger/ui";
import { Screen, Section } from "../../screen";
import styles from "../../screen.module.css";
import {
  type AirportMember,
  type AirportRole,
  addAirportMemberSchema,
  AIRPORT_ADMIN_ROLE,
  AIRPORT_ROLES,
  changeAirportMemberRoleSchema,
} from "@runwayledger/contracts";
import { api, type ApiResult, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

const roleLabels: Record<AirportRole, string> = {
  airport_admin: "Airport Admin",
  atc: "ATC",
  finance: "Finance",
  management: "Management",
};

export default function AirportUsersPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <Screen title="Airport users">
      {session.isPending || airport.isPending || role.isPending ? (
        <LoadingState label="Loading Airport access…" />
      ) : session.data && airport.data && role.data?.role === AIRPORT_ADMIN_ROLE ? (
        <AirportUsers
          key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id}
          airportName={airport.data.name}
          viewerId={session.data.user.id}
          onAccessChanged={() => void role.refetch()}
        />
      ) : (
        <p>Only an Airport Admin can manage users at the active Airport.</p>
      )}
    </Screen>
  );
}

function AirportUsers({
  airportId,
  airportName,
  viewerId,
  onAccessChanged,
}: {
  airportId: string;
  airportName: string;
  viewerId: string;
  onAccessChanged: () => void;
}) {
  const path = `/airports/${airportId}/members`;
  const [members, setMembers] = useState<AirportMember[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [changing, setChanging] = useState<AirportMember | null>(null);
  const [removing, setRemoving] = useState<AirportMember | null>(null);
  const [actionError, setActionError] = useState<string>();
  const roleForm = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const member = changing;

  useEffect(() => {
    let cancelled = false;
    void api<AirportMember[]>(path)
      .then((result) => {
        if (cancelled) return;
        if (result.ok) setMembers(result.data);
        else setLoadError(result.message);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Could not load Airport users.");
      });
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  async function save<T>(request: () => Promise<ApiResult<T>>, onSuccess: (data: T) => string) {
    setPending(true);
    setActionError(undefined);
    function reportError(message: string) {
      if (changing || removing) setActionError(message);
      else toast.show({ tone: "error", title: message });
    }
    try {
      const result = await request();
      if (result.ok) toast.show({ title: onSuccess(result.data) });
      else reportError(result.message);
      if (!result.ok && result.status === 403) onAccessChanged();
    } catch {
      reportError("Could not save the change. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = addAirportMemberSchema.safeParse({
      name: data.get("name"),
      email: data.get("email"),
      password: data.get("password") || undefined,
      role: data.get("role"),
    });
    if (!parsed.success) {
      toast.show({ tone: "error", title: issueMessages(parsed.error.issues) });
      return;
    }
    await save(() => api<AirportMember>(path, { method: "POST", body: parsed.data }), (member) => {
      setMembers((current) => [...(current ?? []), member]);
      form.reset();
      return `Added ${member.email} as ${roleLabels[member.role]}.`;
    });
  }

  async function changeRole(event: FormEvent<HTMLFormElement>, userId: string) {
    event.preventDefault();
    const parsed = changeAirportMemberRoleSchema.safeParse({ role: new FormData(event.currentTarget).get("role") });
    if (!parsed.success) {
      setActionError(issueMessages(parsed.error.issues));
      return;
    }
    await save(() => api<AirportMember>(`${path}/${userId}`, { method: "PATCH", body: parsed.data }), (updated) => {
      setMembers((current) => current?.map((member) => (member.userId === userId ? updated : member)) ?? null);
      setChanging(null);
      if (userId === viewerId) onAccessChanged();
      return `Changed ${updated.email} to ${roleLabels[updated.role]}.`;
    });
  }

  function removeMember(member: AirportMember) {
    setActionError(undefined);
    setRemoving(member);
  }

  async function confirmRemoval(member: AirportMember) {
    await save(() => api<void>(`${path}/${member.userId}`, { method: "DELETE" }), () => {
      setMembers((current) => current?.filter((item) => item.userId !== member.userId) ?? null);
      setRemoving(null);
      if (member.userId === viewerId) onAccessChanged();
      return `Removed ${member.email} from ${airportName}.`;
    });
  }

  const canManage = members?.some((member) => member.userId === viewerId && member.role === AIRPORT_ADMIN_ROLE);

  const columns: Column<AirportMember>[] = [
    { key: "name", header: "Name", rowHeader: true, cell: (member) => <span className={styles.wrap}>{member.name}</span> },
    { key: "email", header: "Email", cell: (member) => <span className={styles.wrap}>{member.email}</span> },
    {
      key: "role",
      header: "Airport role",
      cell: (member) => (
        <div className={styles.actionGroup}>
          <span>{roleLabels[member.role]}</span>
          <Button size="small" disabled={pending} onClick={() => {
            setActionError(undefined);
            setChanging(member);
          }} aria-label={`Change role for ${member.email}`}>
            Change role
          </Button>
        </div>
      ),
    },
    {
      key: "access",
      header: "Remove access",
      cell: (member) => (
        <div>
          <Button
            type="button"
            size="small"
            disabled={pending}
            aria-label={`Remove ${member.email}`}
            onClick={() => void removeMember(member)}
          >
            Remove
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <Section title={airportName}>
        {loadError ? (
          <ErrorState title="Could not load Airport users" message={loadError} onRetry={() => {
            setLoadError(null);
            setAttempt((value) => value + 1);
          }} />
        ) : !members ? (
          <LoadingState label="Loading users…" />
        ) : members.length === 0 ? (
          <EmptyState title="No Airport users" description="Only an Airport Admin can manage users at the active Airport." />
        ) : !canManage ? (
          <p>Only an Airport Admin can manage users at the active Airport.</p>
        ) : (
          <DataTable
            caption="Airport users"
            columns={columns}
            state={{ status: "ready", rows: members }}
            rowKey={(member) => member.userId}
          />
        )}
      </Section>
      {canManage && (
        <Section title="Add user">
          <form className={styles.form} onSubmit={(event) => void addMember(event)}>
            <fieldset className={styles.fields} disabled={pending}>
              <TextField label="Name" name="name" autoComplete="off" maxLength={120} required />
              <TextField label="Email" type="email" name="email" autoComplete="off" required />
              <TextField label="Password (new users only)" type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} />
              <SelectField label="Airport role" name="role" defaultValue="" required placeholder="Choose a role" options={roleOptions} />
            </fieldset>
            <div><Button type="submit" variant="primary" disabled={pending}>Add user</Button></div>
          </form>
        </Section>
      )}
      <ConfirmDialog
        open={changing !== null}
        title={`Change the role for ${changing?.email ?? ""}?`}
        confirmLabel="Save role"
        busy={pending}
        error={actionError}
        onCancel={() => setChanging(null)}
        onConfirm={() => roleForm.current?.requestSubmit()}
      >
        {member && (
          <form key={member.userId} ref={roleForm} onSubmit={(event) => void changeRole(event, member.userId)}>
            <SelectField
              key={member.role}
              name="role"
              label={`Airport role for ${member.email}`}
              defaultValue={member.role}
              aria-label={`Airport role for ${member.email}`}
              disabled={pending}
              options={roleOptions}
            />
            <button type="submit" hidden aria-label={`Save role for ${member.email}`}>Save role</button>
          </form>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.email ?? ""} from ${airportName}?`}
        confirmLabel="Remove access"
        tone="danger"
        busy={pending}
        error={actionError}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { if (removing) void confirmRemoval(removing); }}
      >
        <p>Removes access to this Airport. The user keeps access to their other Airports.</p>
      </ConfirmDialog>
    </>
  );
}

const roleOptions = AIRPORT_ROLES.map((role) => ({ value: role, label: roleLabels[role] }));
