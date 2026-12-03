import type { DateRange } from "@/lib/date-range";

export type WaiterRevenuePreset = "today" | "week" | "month";

export type WaiterRevenueFilter =
  | { period: WaiterRevenuePreset }
  | { period: "custom"; startDate: string; endDate: string };

export type WaiterRevenue = {
  range: DateRange;
  totalCents: number;
  serviceCents: number;
  orderCount: number;
  averageCents: number;
};
