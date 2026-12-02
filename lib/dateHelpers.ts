export function formatRelativeDate(date: Date | null | undefined): {
  label: string;
  tone: "overdue" | "today" | "upcoming" | "none";
} {
  if (!date || Number.isNaN(date.getTime())) {
    return { label: "—", tone: "none" };
  }

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const diffDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / 86_400_000
  );

  if (diffDays === 0) return { label: "Today", tone: "today" };
  if (diffDays === 1) return { label: "Tomorrow", tone: "upcoming" };
  if (diffDays === -1) return { label: "Yesterday", tone: "overdue" };
  if (diffDays < -1) return { label: `${Math.abs(diffDays)}d overdue`, tone: "overdue" };
  if (diffDays <= 7) {
    return {
      label: date.toLocaleDateString("en-US", { weekday: "short" }),
      tone: "upcoming",
    };
  }
  return {
    label: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    tone: "upcoming",
  };
}

export function formatMinutesLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function relativeDateFromOffset(days: number): Date {
  const d = new Date();
  d.setHours(17, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}
