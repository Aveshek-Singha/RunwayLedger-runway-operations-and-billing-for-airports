import { z } from "zod";

export const createAircraftTypeSchema = z.strictObject({
  icaoCode: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9]{2,4}$/, "ICAO code must be 2 to 4 letters or digits"),
  category: z.string().trim().min(1, "Category is required").max(80),
  mtowKg: z.number().positive("MTOW must be greater than zero"),
  seats: z.int32().nonnegative("Seats must be zero or greater"),
});

export const changeAircraftTypeSchema = createAircraftTypeSchema.partial()
  .refine((input) => Object.keys(input).length > 0, "Enter at least one field to change");

export type CreateAircraftTypeInput = z.infer<typeof createAircraftTypeSchema>;
export type ChangeAircraftTypeInput = z.infer<typeof changeAircraftTypeSchema>;
export type AircraftType = CreateAircraftTypeInput & { id: string };
