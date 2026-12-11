import type { PrismaService } from "../prisma/prisma.service";

/**
 * A BEFORE INSERT trigger that refuses one audit entry, so a test can prove that a
 * write rolls back when its audit entry cannot be written.
 *
 * A CHECK constraint would need `ALTER TABLE`, which takes an ACCESS EXCLUSIVE lock on
 * the whole table. Two spec files that do that at once block each other's requests
 * until they time out. A trigger takes only a SHARE ROW EXCLUSIVE lock, which ordinary
 * writes do not block, so parallel spec files stay independent.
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
