export type DateRange = { start: string; end: string };
type Preset = "today" | "week" | "lastWeek" | "month" | "lastMonth";

function formatDateInput(date: Date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getMonthRange(year: number, month: number): DateRange {
  return {
    start: formatDateInput(new Date(year, month - 1, 1)),
    end: formatDateInput(new Date(year, month, 0)),
  };
}

export function getPresetRange(preset: Preset, now = new Date()): DateRange {
  if (preset === "today") {
    const today = formatDateInput(now);
    return { start: today, end: today };
  }

  if (preset === "week" || preset === "lastWeek") {
    const monday = now.getDate() - (now.getDay() + 6) % 7;
    const weekStart = monday - (preset === "lastWeek" ? 7 : 0);
    return {
      start: formatDateInput(new Date(now.getFullYear(), now.getMonth(), weekStart)),
      end: formatDateInput(new Date(now.getFullYear(), now.getMonth(), weekStart + 6)),
    };
  }

  const month = now.getMonth() + (preset === "lastMonth" ? 0 : 1);
  return getMonthRange(now.getFullYear(), month);
}

export function parseDateInput(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  if (date.getFullYear() < 1 || formatDateInput(date) !== value) return null;
  return date;
}
