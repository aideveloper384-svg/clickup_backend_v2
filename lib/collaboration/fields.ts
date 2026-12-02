export const CUSTOM_FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "money",
  "dropdown",
  "labels",
  "date",
  "checkbox",
  "people",
  "email",
  "phone",
  "website",
  "location",
  "rating",
  "progress_manual",
  "progress_auto",
  "files",
  "voting",
  "signature",
  "relationship",
  "tasks",
  "formula",
  "rollup",
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Text",
  long_text: "Long Text",
  number: "Number",
  money: "Money",
  dropdown: "Dropdown",
  labels: "Labels",
  date: "Date",
  checkbox: "Checkbox",
  people: "People",
  email: "Email",
  phone: "Phone",
  website: "Website",
  location: "Location",
  rating: "Rating",
  progress_manual: "Progress (Manual)",
  progress_auto: "Progress (Auto)",
  files: "Files",
  voting: "Voting",
  signature: "Signature",
  relationship: "Relationship",
  tasks: "Tasks",
  formula: "Formula",
  rollup: "Rollup",
};

export function isCustomFieldType(value: string): value is CustomFieldType {
  return (CUSTOM_FIELD_TYPES as readonly string[]).includes(value);
}

export function numericFieldValue(type: CustomFieldType, value: unknown): number | null {
  if (value == null || value === "") return null;
  if (type === "checkbox") return value === true ? 1 : 0;
  if (type === "money" && value && typeof value === "object" && "amount" in value) {
    const amount = Number((value as { amount: unknown }).amount);
    return Number.isFinite(amount) ? amount : null;
  }
  if (
    type === "number" ||
    type === "rating" ||
    type === "progress_manual" ||
    type === "progress_auto"
  ) {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
  }
  if (type === "voting" && Array.isArray(value)) return value.length;
  return null;
}
