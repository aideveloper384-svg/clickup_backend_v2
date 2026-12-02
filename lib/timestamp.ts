/**
 * A small, dependency-free Timestamp value compatible with the existing UI
 * value that the existing UI used for formatting and optimistic updates.
 * Supabase stores real timestamptz values; this class only preserves the
 * legacy TypeScript/form shape while data is being edited in the browser.
 */
export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds = 0) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    return Timestamp.fromDate(new Date());
  }

  static fromDate(date: Date): Timestamp {
    const millis = date.getTime();
    return new Timestamp(
      Math.floor(millis / 1000),
      (millis % 1000) * 1_000_000
    );
  }

  static fromMillis(milliseconds: number): Timestamp {
    return Timestamp.fromDate(new Date(milliseconds));
  }

  toDate(): Date {
    return new Date(this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000));
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000);
  }

  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }
}

export function toTimestamp(value: string | Date | number | null | undefined): Timestamp {
  if (!value) return Timestamp.now();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return Timestamp.now();
  return Timestamp.fromDate(date);
}

export function toDateOrNull(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
