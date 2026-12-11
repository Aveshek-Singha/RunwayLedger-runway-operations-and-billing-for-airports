import type { PrismaService } from "../prisma/prisma.service";

/**
 * A BEFORE INSERT trigger that refuses one audit entry, so a test can prove that a
 * write rolls back when its audit entry cannot be written.
 *
 * The refusal is scoped to one resource type and one value, so a trigger in one spec
 * file never rejects another file's audit entry.
 *
 * Creating the trigger still takes a SHARE ROW EXCLUSIVE lock on `audit_entries`,
 * which conflicts with the ROW EXCLUSIVE lock ordinary writes take, so a write in
 * another spec file can briefly wait for it. The test timeout has to allow for that;
 * see the `testTimeout` in `apps/api/vitest.config.mts`.
 */
export async function refuseAuditEntry(
  prisma: PrismaService,
  name: string,
  resourceType: string,
  field: string,
  value: string,
): Promise<() => Promise<void>> {
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger AS $$
    BEGIN
      IF NEW.resource_type = '${resourceType}' AND NEW."after" ->> '${field}' = '${value}' THEN
        RAISE EXCEPTION 'refused by test %', '${name}' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER ${name}_trigger BEFORE INSERT ON audit_entries
    FOR EACH ROW EXECUTE FUNCTION ${name}()
  `);
  return async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name}_trigger ON audit_entries`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
  };
}
