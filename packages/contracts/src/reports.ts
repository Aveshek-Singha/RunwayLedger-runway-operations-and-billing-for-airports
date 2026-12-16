import { z } from "zod";
import { AIRPORT_ADMIN_ROLE } from "./airports";

export const OPERATIONS_REPORT_ROLES = [AIRPORT_ADMIN_ROLE, "atc", "management"] as const;
export const operationsReportKind = z.enum(["live-queue", "holding", "movements", "clearances", "peak-traffic"]);
export type OperationsReportKind = z.infer<typeof operationsReportKind>;
export const REVENUE_REPORT_ROLES = ["finance", "management"] as const;
export const revenueReportKind = z.enum(["daily-revenue", "date-range-revenue", "operator-revenue", "aircraft-billing"]);
export type RevenueReportKind = z.infer<typeof revenueReportKind>;
export type ReportOptions = {
  operators: { id: string; name: string }[];
  runways: { id: string; designator: string }[];
};

export const reportFilterFields = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  operatorId: z.uuid().optional(),
  runwayId: z.uuid().optional(),
};

export const reportExportFormat = z.enum(["csv", "xlsx", "pdf"]);
export const reportQuerySchema = z.strictObject({
  ...reportFilterFields,
  format: reportExportFormat.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: "End date must be on or after start date.", path: ["to"],
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportCell = string | number | null;
export type ReportTable = { title: string; columns: string[]; rows: ReportCell[][] };
export type AirportReport = {
  title: string;
  timezone: string;
  /** Resolved Airport day for Daily revenue, including when the request omitted a date. */
  airportDate?: string;
  tables: ReportTable[];
};
