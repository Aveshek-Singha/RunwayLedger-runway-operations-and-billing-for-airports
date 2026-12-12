"use client";

import { useState } from "react";
import { addAirportMemberSchema, AIRPORT_ROLES, type AirportMember } from "@runwayledger/contracts";
import { Button, type Column, ConfirmDialog, DataTable, RadioGroup, SelectField, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { members } from "@/mocks/setup";
import { SAMPLE_USERS } from "@/screens/registry";
import { FormPanel, Screen, Section } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const roleLabel = (role: AirportMember["role"]) => SAMPLE_USERS[role].roleLabel;
const ROLE_OPTIONS = AIRPORT_ROLES.map((role) => ({ value: role, label: roleLabel(role) }));

const columns: Column<AirportMember>[] = [
  { key: "name", header: "Name", rowHeader: true, cell: (member) => member.name },
  { key: "email", header: "Email", cell: (member) => member.email },
  { key: "role", header: "Airport role", cell: (member) => roleLabel(member.role) },
];

type Errors = Partial<Record<"name" | "email" | "password" | "role", string>>;

export default function UsersScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const rows = useRows(members);
  const [errors, setErrors] = useState<Errors>({});
  const [changing, setChanging] = useState<AirportMember | null>(null);
  const [newRole, setNewRole] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AirportMember | null>(null);

  return (
    <Screen
      title="Airport users"
      description={`Who can work at ${activeAirport.name}, and as what. A user can hold a different role at each Airport they belong to.`}
    >
      <Section title={activeAirport.name}>
        <DataTable
          caption={`Users at ${activeAirport.iataCode}`}
          columns={columns}
          state={rows}
          rowKey={(member) => member.userId}
          rowActions={(member) => (
            <span className={styles.inline}>
              <Button size="small" aria-label={`Change role for ${member.email}`} onClick={() => { setChanging(member); setNewRole(member.role); }}>
                Change role
              </Button>
              <Button size="small" aria-label={`Remove ${member.email}`} onClick={() => setRemoving(member)}>
                Remove
              </Button>
            </span>
          )}
          empty={{ title: "No users at this Airport", description: "Add the first one below." }}
          onRetry={retry}
        />
      </Section>
      <Section title="Add user" description="An existing RunwayLedger user is added with their own password; a new user gets the password set here.">
        <FormPanel
          label="Add user"
          onSubmit={(data, form) => {
            const parsed = addAirportMemberSchema.safeParse({ name: data.get("name"), email: data.get("email"), password: data.get("password") || undefined, role: data.get("role") });
            const next: Errors = {};
            if (!parsed.success) {
              for (const issue of parsed.error.issues) {
                const key = issue.path[0];
                if (key === "name" || key === "email" || key === "password") next[key] = issue.message;
                if (key === "role") next.role = "Choose a role.";
              }
            }
            setErrors(next);
            if (parsed.success) {
              notSent("Add user");
              form.reset();
            }
          }}
          actions={<Button type="submit" variant="primary">Add user</Button>}
        >
          <TextField label="Name" name="name" autoComplete="off" maxLength={120} required error={errors.name} />
          <TextField label="Email" name="email" type="email" autoComplete="off" required error={errors.email} />
          <TextField label="Password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} hint="New users only. At least 8 characters." error={errors.password} />
          <SelectField label="Airport role" name="role" placeholder="Choose a role" required error={errors.role} options={ROLE_OPTIONS} />
        </FormPanel>
      </Section>
      <ConfirmDialog
        open={changing !== null}
        title={changing ? `Change the role for ${changing.email}?` : ""}
        confirmLabel="Save role"
        onCancel={() => setChanging(null)}
        onConfirm={() => {
          notSent("Save role");
          setChanging(null);
        }}
      >
        <p>The new role decides what they can open at {activeAirport.iataCode}.</p>
        <RadioGroup legend="Airport role" name="new-role" value={newRole} onChange={setNewRole} options={ROLE_OPTIONS} />
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        title={removing ? `Remove ${removing.email} from ${activeAirport.name}?` : ""}
        confirmLabel="Remove access"
        tone="danger"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          notSent("Remove access");
          setRemoving(null);
        }}
      >
        <p>They lose access to this Airport at once. Their other Airports, and everything they recorded here, stay as they are.</p>
      </ConfirmDialog>
    </Screen>
  );
}
