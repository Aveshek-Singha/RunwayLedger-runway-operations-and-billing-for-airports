-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" TEXT,
    "banned" BOOLEAN DEFAULT false,
    "ban_reason" TEXT,
    "ban_expires" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,
    "impersonated_by" TEXT,
    "active_airport_id" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airports" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "metadata" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "icao_code" TEXT NOT NULL,
    "iata_code" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "base_currency" TEXT NOT NULL,
    "vat_rate_basis_points" INTEGER NOT NULL,

    CONSTRAINT "airports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airport_members" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "airport_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airport_invitations" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviter_id" TEXT NOT NULL,

    CONSTRAINT "airport_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "airports_slug_key" ON "airports"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "airports_icao_code_key" ON "airports"("icao_code");

-- CreateIndex
CREATE UNIQUE INDEX "airports_iata_code_key" ON "airports"("iata_code");

-- CreateIndex
CREATE INDEX "airport_members_user_id_idx" ON "airport_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "airport_members_airport_id_user_id_key" ON "airport_members"("airport_id", "user_id");

-- CreateIndex
CREATE INDEX "airport_invitations_airport_id_idx" ON "airport_invitations"("airport_id");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_members" ADD CONSTRAINT "airport_members_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_members" ADD CONSTRAINT "airport_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_invitations" ADD CONSTRAINT "airport_invitations_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_invitations" ADD CONSTRAINT "airport_invitations_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Tenant isolation (ADR-0006).
--
-- The API reads and writes per-Airport data as runwayledger_app, switching to it with
-- SET LOCAL ROLE inside each request's transaction and setting app.airport_id to the session's
-- active Airport. That role is not a table owner and has no BYPASSRLS, so the policies below
-- always apply to it. Better Auth and Super Admin work run as the connecting (owner) role, which
-- RLS does not restrict.
--
-- current_setting('app.airport_id', true) is NULL when unset, so a missing tenant sees nothing.
-- ---------------------------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'runwayledger_app') THEN
    CREATE ROLE runwayledger_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;

-- Lets the migrating (and API) login role SET ROLE to it. On Postgres 16 the creator of a role
-- holds ADMIN on it but may not SET to it until granted.
GRANT runwayledger_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO runwayledger_app;

-- An Airport sees only its own row.
ALTER TABLE "airports" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "airports"
  USING ("id" = current_setting('app.airport_id', true))
  WITH CHECK ("id" = current_setting('app.airport_id', true));
GRANT SELECT, UPDATE ON "airports" TO runwayledger_app;

ALTER TABLE "airport_members" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "airport_members"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "airport_members" TO runwayledger_app;

ALTER TABLE "airport_invitations" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "airport_invitations"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "airport_invitations" TO runwayledger_app;

-- Users are not per-Airport, but an Airport may see only the users who are its members.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_members_only ON "users"
  USING (EXISTS (
    SELECT 1 FROM "airport_members" m
    WHERE m."user_id" = "users"."id"
      AND m."airport_id" = current_setting('app.airport_id', true)
  ));
GRANT SELECT ON "users" TO runwayledger_app;

-- sessions, accounts and verifications hold credentials: Better Auth only, no grants.
