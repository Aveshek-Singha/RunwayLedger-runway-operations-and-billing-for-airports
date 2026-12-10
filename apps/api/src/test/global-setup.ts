import { PrismaPg } from "@prisma/adapter-pg";
import { loadDotenvForLocalDev } from "../config/load-dotenv";
import { PrismaClient } from "../generated/prisma/client";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Before the HTTP tests run, empty the tables they write to, so unique codes (ICAO, IATA) never
 * collide with rows left by earlier runs. Refuses to touch anything but a database on this machine
 * (local Docker Compose, or CI's service container).
 */
export default async function setup(): Promise<void> {
  loadDotenvForLocalDev();
  const url = process.env.DATABASE_URL;
  if (!url) return;
  if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error("Refusing to reset a database that is not on localhost; point DATABASE_URL at Compose Postgres");
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await prisma.$executeRaw`TRUNCATE "users", "airports", "verifications", "aircraft_types" CASCADE`;
  } finally {
    await prisma.$disconnect();
  }
}
