// Deterministic normalization. No AI is used here by design.

export interface NormalizedMoney {
  value: number;
  currency?: string;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  "€": "EUR",
  $: "USD",
  "£": "GBP",
};

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  m: 1_000_000,
  mn: 1_000_000,
  million: 1_000_000,
  bn: 1_000_000_000,
  b: 1_000_000_000,
  billion: 1_000_000_000,
};

/** "€125m", "EUR 125 million", "125,000,000 EUR", "0.125bn EUR" -> 125000000 EUR */
export function normalizeMoney(raw: string): NormalizedMoney | null {
  const text = raw.trim().toLowerCase();
  let currency: string | undefined;

  for (const [symbol, code] of Object.entries(CURRENCY_SYMBOLS)) {
    if (text.includes(symbol)) currency = code;
  }
  const codeMatch = text.match(/\b(eur|usd|gbp|chf|sek)\b/);
  if (codeMatch?.[1]) currency = codeMatch[1].toUpperCase();

  const numMatch = text.match(/-?\d[\d\s.,]*/);
  if (!numMatch?.[0]) return null;

  const value = parseLocalizedNumber(numMatch[0]);
  if (value === null) return null;

  const rest = text.slice((numMatch.index ?? 0) + numMatch[0].length).trim();
  const multiplierKey = Object.keys(MULTIPLIERS)
    .sort((a, b) => b.length - a.length)
    .find((key) => rest.startsWith(key));
  const scaled = multiplierKey ? value * (MULTIPLIERS[multiplierKey] ?? 1) : value;

  return currency ? { value: scaled, currency } : { value: scaled };
}

/** Handles "125,000,000", "125 000 000", "1.234,56" and "1,234.56". */
export function parseLocalizedNumber(raw: string): number | null {
  let text = raw.replace(/\s/g, "");
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");

  if (lastComma > -1 && lastDot > -1) {
    const decimalSep = lastComma > lastDot ? "," : ".";
    const thousandSep = decimalSep === "," ? "." : ",";
    text = text.split(thousandSep).join("").replace(decimalSep, ".");
  } else if (lastComma > -1) {
    // A single comma with exactly 3 trailing digits is a thousands separator.
    text = /,\d{3}$/.test(text) ? text.split(",").join("") : text.replace(",", ".");
  }

  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** "12.5%", "12,5 per cent" -> 12.5 */
export function normalizePercentage(raw: string): number | null {
  const match = raw.match(/-?\d[\d\s.,]*/);
  if (!match?.[0]) return null;
  return parseLocalizedNumber(match[0]);
}

/** "31 December 2027", "31/12/2027", "2027-12-31" -> "2027-12-31" */
export function normalizeDate(raw: string): string | null {
  const text = raw.trim();
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso?.[0]) return iso[0];

  const slash = text.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (slash?.[1] && slash[2] && slash[3]) {
    return `${slash[3]}-${slash[2].padStart(2, "0")}-${slash[1].padStart(2, "0")}`;
  }

  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  const long = text.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (long?.[1] && long[2] && long[3]) {
    const prefix = long[2].slice(0, 3);
    const monthIndex = months.findIndex((month) => month.startsWith(prefix));
    if (monthIndex >= 0) {
      return `${long[3]}-${String(monthIndex + 1).padStart(2, "0")}-${long[1].padStart(2, "0")}`;
    }
  }
  return null;
}

/** Company-name normalization used for entity resolution candidates. */
export function normalizeCompanyName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(gmbh|s\.?a\.?|sarl|ltd|limited|plc|inc|b\.?v\.?|holding|holdings|group)\b/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatMoney(value: number, currency = "EUR"): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDifference(a: number, b: number) {
  const absolute = Math.abs(b - a);
  const relative = a === 0 ? 0 : (absolute / Math.abs(a)) * 100;
  return { absolute, relative };
}
