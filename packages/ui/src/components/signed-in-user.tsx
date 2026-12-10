import styles from "./signed-in-user.module.css";

export type SignedInUserProps = {
  name: string;
  /** The role at the active Airport, or Super Admin: `ATC`, `Finance`. */
  roleLabel?: string;
  onSignOut: () => void;
  signingOut?: boolean;
};

/** The signed-in user's slot in the top bar. */
export function SignedInUser({ name, roleLabel, onSignOut, signingOut = false }: SignedInUserProps) {
  return (
    <div className={styles.user}>
      <p className={styles.who}>
        <span className={styles.name}>{name}</span>
        {roleLabel && <span className={styles.role}>{roleLabel}</span>}
      </p>
      <button type="button" className={styles.signOut} disabled={signingOut} onClick={onSignOut}>
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
