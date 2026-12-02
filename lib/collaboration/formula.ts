export class FormulaError extends Error {
  constructor(message = "Invalid formula") {
    super(message);
    this.name = "FormulaError";
  }
}

const FUNCTIONS = new Set([
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "IF",
  "ROUND",
  "ABS",
  "LEN",
]);

export type FormulaValue = number | string | boolean;
export type FormulaContext = Record<string, FormulaValue | null | undefined>;

type FieldFormula = { name: string; expression: string };

function isIdentStart(char: string) {
  return /[A-Za-z_]/.test(char);
}

function isIdentChar(char: string) {
  return /[A-Za-z0-9_]/.test(char);
}

function asNumber(value: FormulaValue, label = "value"): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  throw new FormulaError(`Invalid formula (${label} is not a number)`);
}

function truthy(value: FormulaValue) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return value.trim() !== "";
}

export function extractFormulaRefs(expression: string): string[] {
  const refs = new Set<string>();
  const braces = expression.matchAll(/\{([^{}]+)\}/g);
  for (const match of braces) refs.add(match[1].trim().toLowerCase());

  const stripped = expression
    .replace(/\{[^{}]+\}/g, " ")
    .replace(/'[^']*'|"[^"]*"/g, " ");
  const idents = stripped.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g) ?? [];
  for (const ident of idents) {
    if (FUNCTIONS.has(ident.toUpperCase())) continue;
    refs.add(ident.toLowerCase());
  }
  return [...refs];
}

export function detectFormulaCycles(fields: FieldFormula[]): string | null {
  const byName = new Map<string, FieldFormula>();
  for (const field of fields) {
    const key = field.name.trim().toLowerCase();
    if (!key) continue;
    byName.set(key, field);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (name: string): boolean => {
    if (visiting.has(name)) return true;
    if (visited.has(name)) return false;
    visiting.add(name);
    const field = byName.get(name);
    if (field) {
      for (const ref of extractFormulaRefs(field.expression)) {
        if (byName.has(ref) && visit(ref)) return true;
      }
    }
    visiting.delete(name);
    visited.add(name);
    return false;
  };

  for (const name of byName.keys()) {
    if (visit(name)) return "Circular formula";
  }
  return null;
}

export function evaluateFormula(
  expression: string,
  context: FormulaContext = {}
): FormulaValue {
  const src = String(expression ?? "");
  if (!src.trim()) throw new FormulaError();
  if (/\b(eval|function|constructor)\b|=>|javascript:/i.test(src)) {
    throw new FormulaError();
  }

  const lookup = new Map<string, FormulaValue | null | undefined>();
  for (const [key, value] of Object.entries(context)) {
    lookup.set(key.trim().toLowerCase(), value);
  }

  let index = 0;

  const skip = () => {
    while (src[index] === " " || src[index] === "\n" || src[index] === "\t") index += 1;
  };

  const parseComparison = (): FormulaValue => {
    let left = parseAdditive();
    skip();
    const operators = ["==", "!=", "<=", ">=", "<", ">"];
    const op = operators.find((candidate) => src.startsWith(candidate, index));
    if (!op) return left;
    index += op.length;
    const right = parseAdditive();
    if (typeof left === "number" || typeof right === "number") {
      const a = asNumber(left as FormulaValue);
      const b = asNumber(right as FormulaValue);
      if (op === "==") return a === b;
      if (op === "!=") return a !== b;
      if (op === "<") return a < b;
      if (op === ">") return a > b;
      if (op === "<=") return a <= b;
      return a >= b;
    }
    const a = String(left);
    const b = String(right);
    if (op === "==") return a === b;
    if (op === "!=") return a !== b;
    if (op === "<") return a < b;
    if (op === ">") return a > b;
    if (op === "<=") return a <= b;
    return a >= b;
  };

  const parseAdditive = (): FormulaValue => {
    let left = parseTerm();
    for (;;) {
      skip();
      const op = src[index];
      if (op !== "+" && op !== "-") break;
      index += 1;
      const right = asNumber(parseTerm() as FormulaValue);
      const base = asNumber(left as FormulaValue);
      left = op === "+" ? base + right : base - right;
    }
    return left;
  };

  const parseTerm = (): FormulaValue => {
    let left = parseUnary();
    for (;;) {
      skip();
      const op = src[index];
      if (op !== "*" && op !== "/") break;
      index += 1;
      const right = asNumber(parseUnary() as FormulaValue);
      const base = asNumber(left as FormulaValue);
      if (op === "/" && right === 0) throw new FormulaError("Invalid formula (division by zero)");
      left = op === "*" ? base * right : base / right;
    }
    return left;
  };

  const parseUnary = (): FormulaValue => {
    skip();
    if (src[index] === "-") {
      index += 1;
      return -asNumber(parseUnary() as FormulaValue);
    }
    if (src[index] === "+") {
      index += 1;
      return asNumber(parseUnary() as FormulaValue);
    }
    return parsePrimary();
  };

  const readNumber = (): number => {
    const start = index;
    if (src[index] === ".") index += 1;
    while (/[0-9]/.test(src[index] ?? "")) index += 1;
    if (src[index] === ".") {
      index += 1;
      while (/[0-9]/.test(src[index] ?? "")) index += 1;
    }
    const text = src.slice(start, index);
    const value = Number(text);
    if (!Number.isFinite(value) || text === "." || text === "") throw new FormulaError();
    return value;
  };

  const readString = (): string => {
    const quote = src[index];
    index += 1;
    let value = "";
    while (index < src.length && src[index] !== quote) {
      if (src[index] === "\\") index += 1;
      value += src[index] ?? "";
      index += 1;
    }
    if (src[index] !== quote) throw new FormulaError();
    index += 1;
    return value;
  };

  const readIdent = (): string => {
    const start = index;
    index += 1;
    while (isIdentChar(src[index] ?? "")) index += 1;
    return src.slice(start, index);
  };

  const callFunction = (name: string): FormulaValue => {
    const fn = name.toUpperCase();
    if (!FUNCTIONS.has(fn)) throw new FormulaError();
    if (src[index] !== "(") throw new FormulaError();
    index += 1;
    const args: FormulaValue[] = [];
    skip();
    if (src[index] !== ")") {
      for (;;) {
        args.push(parseComparison());
        skip();
        if (src[index] === ",") {
          index += 1;
          continue;
        }
        break;
      }
    }
    if (src[index] !== ")") throw new FormulaError();
    index += 1;

    if (fn === "COUNT") return args.length;
    if (fn === "IF") {
      if (args.length !== 3) throw new FormulaError();
      return truthy(args[0]) ? args[1] : args[2];
    }
    if (fn === "LEN") {
      if (args.length !== 1) throw new FormulaError();
      return String(args[0]).length;
    }
    if (fn === "ABS") {
      if (args.length !== 1) throw new FormulaError();
      return Math.abs(asNumber(args[0]));
    }
    if (fn === "ROUND") {
      if (args.length < 1 || args.length > 2) throw new FormulaError();
      const digits = args.length === 2 ? asNumber(args[1]) : 0;
      const factor = 10 ** digits;
      return Math.round(asNumber(args[0]) * factor) / factor;
    }
    const nums = args.map((arg) => asNumber(arg));
    if (nums.length === 0) throw new FormulaError();
    if (fn === "SUM") return nums.reduce((sum, value) => sum + value, 0);
    if (fn === "MIN") return Math.min(...nums);
    if (fn === "MAX") return Math.max(...nums);
    return nums.reduce((sum, value) => sum + value, 0) / nums.length;
  };

  const parsePrimary = (): FormulaValue => {
    skip();
    const char = src[index];
    if (char == null) throw new FormulaError();
    if (/[0-9.]/.test(char)) return readNumber();
    if (char === "'" || char === '"') return readString();
    if (char === "(") {
      index += 1;
      const value = parseComparison();
      skip();
      if (src[index] !== ")") throw new FormulaError();
      index += 1;
      return value;
    }
    if (char === "{") {
      const end = src.indexOf("}", index + 1);
      if (end < 0) throw new FormulaError();
      const name = src.slice(index + 1, end).trim().toLowerCase();
      index = end + 1;
      if (!lookup.has(name) || lookup.get(name) == null) throw new FormulaError();
      return lookup.get(name) as FormulaValue;
    }
    if (isIdentStart(char)) {
      const ident = readIdent();
      skip();
      if (src[index] === "(") return callFunction(ident);
      const key = ident.toLowerCase();
      if (!lookup.has(key) || lookup.get(key) == null) throw new FormulaError();
      return lookup.get(key) as FormulaValue;
    }
    throw new FormulaError();
  };

  const value = parseComparison();
  skip();
  if (index < src.length) throw new FormulaError();
  return value;
}
