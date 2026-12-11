import { AIRPORT_ROLES, type AirportRole } from "@runwayledger/contracts";

export const demoAirportMetadata = JSON.stringify({ publicDemo: true });

export const demoAirports = [
  { id: "20000000-0000-4000-8000-000000000001", iataCode: "DAC", icaoCode: "VGHS", name: "Dhaka" },
  { id: "20000000-0000-4000-8000-000000000002", iataCode: "CXB", icaoCode: "VGCB", name: "Cox's Bazar" },
] as const;

export function demoRoles(iataCode: string) {
  return AIRPORT_ROLES.map((role: AirportRole) => ({
    role,
    email: `${iataCode.toLowerCase()}.${role}@demo.runwayledger.example`,
  }));
}
