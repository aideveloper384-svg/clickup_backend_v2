export type ColumnOp = "sum" | "avg" | "min" | "max" | "count";

export function columnCalculation(values: unknown[], op: ColumnOp): number | null {
  const present = values.filter((value) => value !== null && value !== undefined && value !== "");
  if (op === "count") return present.length;
  const nums = present
    .map((value) => {
      if (typeof value === "number") return value;
      if (typeof value === "string" && value.trim() !== "") return Number(value);
      if (value && typeof value === "object" && "amount" in value) {
        return Number((value as { amount: unknown }).amount);
      }
      return Number.NaN;
    })
    .filter((value) => Number.isFinite(value));
  if (nums.length === 0) return null;
  if (op === "sum") return nums.reduce((sum, value) => sum + value, 0);
  if (op === "avg") return nums.reduce((sum, value) => sum + value, 0) / nums.length;
  if (op === "min") return Math.min(...nums);
  return Math.max(...nums);
}

export function evaluateRollup(values: unknown[], aggregation: ColumnOp): number | null {
  return columnCalculation(values, aggregation);
}
