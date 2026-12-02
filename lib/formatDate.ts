import { Timestamp } from "@/lib/timestamp";

type DateLike = Timestamp | { seconds: number } | Date | string | number;

export function formatDate(
  value: DateLike | null | undefined,
  locale = "en-US",
  options: { year?: boolean; month?: boolean; day?: boolean } = {}
): string {
  if (!value) return "unknown date";

  let date: Date;
  if (value instanceof Timestamp) {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === "string" || typeof value === "number") {
    date = new Date(value);
  } else {
    date = new Date(value.seconds * 1000);
  }

  if (Number.isNaN(date.getTime())) return "unknown date";

  const dateOptions: Intl.DateTimeFormatOptions = {};
  if (options.year) dateOptions.year = "numeric";
  if (options.month) dateOptions.month = "short";
  if (options.day) dateOptions.day = "numeric";

  return date.toLocaleDateString(locale, dateOptions);
}
