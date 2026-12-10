import type { AirportMember } from "@runwayledger/contracts";
import { id } from "./ids";

export const signedInUser: AirportMember = { userId: id(601), name: "Sample Controller", email: "atc@example.com", role: "atc" };
