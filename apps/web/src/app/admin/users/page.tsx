"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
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
    <main>
      <p>
        <Link href="/">Home</Link>
      </p>
      <h1>Airport users</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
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
    </main>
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
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<AirportMember[]>(path)
      .then((result) => {
        if (cancelled) return;
        if (result.ok) setMembers(result.data);
        else setFeedback({ text: result.message, error: true });
      })
      .catch(() => {
        if (!cancelled) setFeedback({ text: "Could not load Airport users.", error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  async function save<T>(request: () => Promise<ApiResult<T>>, onSuccess: (data: T) => string) {
    setPending(true);
    setFeedback(null);
    try {
      const result = await request();
      setFeedback(result.ok ? { text: onSuccess(result.data) } : { text: result.message, error: true });
      if (!result.ok && result.status === 403) onAccessChanged();
    } catch {
      setFeedback({ text: "Could not save the change. Try again.", error: true });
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
      setFeedback({ text: issueMessages(parsed.error.issues), error: true });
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
      setFeedback({ text: issueMessages(parsed.error.issues), error: true });
      return;
    }
    await save(() => api<AirportMember>(`${path}/${userId}`, { method: "PATCH", body: parsed.data }), (updated) => {
      setMembers((current) => current?.map((member) => (member.userId === userId ? updated : member)) ?? null);
      if (userId === viewerId) onAccessChanged();
      return `Changed ${updated.email} to ${roleLabels[updated.role]}.`;
    });
  }

  async function removeMember(member: AirportMember) {
    await save(() => api<void>(`${path}/${member.userId}`, { method: "DELETE" }), () => {
      setMembers((current) => current?.filter((item) => item.userId !== member.userId) ?? null);
      if (member.userId === viewerId) onAccessChanged();
      return `Removed ${member.email} from ${airportName}.`;
    });
  }

  const canManage = members?.some((member) => member.userId === viewerId && member.role === AIRPORT_ADMIN_ROLE);

  return (
    <section>
      <h2>{airportName}</h2>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {!members && !feedback && <p>Loading users…</p>}
      {members && !canManage && <p>Only an Airport Admin can manage users at the active Airport.</p>}
      {canManage && (
        <>
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Airport role</th>
                <th scope="col">Remove access</th>
              </tr>
            </thead>
            <tbody>
              {members?.map((member) => (
                <tr key={member.userId}>
                  <td>{member.name}</td>
                  <td>{member.email}</td>
                  <td>
                    <form onSubmit={(event) => void changeRole(event, member.userId)}>
                      <select
                        key={member.role}
                        name="role"
                        defaultValue={member.role}
                        aria-label={`Airport role for ${member.email}`}
                        disabled={pending}
                      >
                        <RoleOptions />
                      </select>{" "}
                      <button type="submit" disabled={pending} aria-label={`Save role for ${member.email}`}>
                        Save role
                      </button>
                    </form>
                  </td>
                  <td>
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={`Remove ${member.email}`}
                      onClick={() => void removeMember(member)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form onSubmit={(event) => void addMember(event)}>
            <h2>Add user</h2>
            <fieldset disabled={pending}>
              <p>
                <label>
                  Name <input name="name" autoComplete="off" maxLength={120} required />
                </label>
              </p>
              <p>
                <label>
                  Email <input type="email" name="email" autoComplete="off" required />
                </label>
              </p>
              <p>
                <label>
                  Password (new users only){" "}
                  <input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} />
                </label>
              </p>
              <p>
                <label>
                  Airport role{" "}
                  <select name="role" defaultValue="" required>
                    <option value="" disabled>
                      Choose a role
                    </option>
                    <RoleOptions />
                  </select>
                </label>
              </p>
              <button type="submit">Add user</button>
            </fieldset>
          </form>
        </>
      )}
    </section>
  );
}

function RoleOptions() {
  return AIRPORT_ROLES.map((role) => (
    <option key={role} value={role}>{roleLabels[role]}</option>
  ));
}
