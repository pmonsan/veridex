// Cross-check engine: a set of independent checkers over normalized facts.
// Everything here is deterministic; semantic work lives in semantic-checker.ts.

import type {
  Entity,
  Evidence,
  Fact,
  Issue,
  IssueType,
  Severity,
} from "@/lib/types";
import { formatDifference, formatMoney } from "./normalizer";

export interface CheckContext {
  caseId: string;
  facts: Fact[];
  entities: Entity[];
}

export interface DetectedIssue {
  issue: Omit<Issue, "id" | "createdAt"> & { id?: string };
  factIds: string[];
}

export interface CrossChecker {
  id: string;
  label: string;
  run(ctx: CheckContext): DetectedIssue[];
}

/** Semantic comparison key — currency intentionally excluded so that a
 *  currency mismatch surfaces as its own issue instead of hiding the group. */
export function semanticKey(fact: Fact): string {
  return [
    fact.entityId,
    fact.attribute,
    fact.period ?? "-",
    fact.scenario ?? "-",
    fact.scope ?? "-",
  ].join("|");
}

function groupByKey(facts: Fact[]): Map<string, Fact[]> {
  const groups = new Map<string, Fact[]>();
  for (const fact of facts) {
    const key = semanticKey(fact);
    groups.set(key, [...(groups.get(key) ?? []), fact]);
  }
  return groups;
}

function combineConfidence(facts: Fact[], matchConfidence: number): number {
  const extraction = Math.min(...facts.map((f) => f.confidence));
  return Math.round(extraction * matchConfidence * 100) / 100;
}

function severityFromRelative(relative: number, material: boolean): Severity {
  if (material && relative >= 5) return "CRITICAL";
  if (relative >= 5) return "HIGH";
  if (relative >= 1) return "MEDIUM";
  return "LOW";
}

const MATERIAL_ATTRIBUTES = ["purchase_price", "equity_value", "enterprise_value"];

function prettyAttribute(attribute: string): string {
  return attribute
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function scopeLabel(fact: Fact): string {
  return [fact.period, fact.scenario, fact.scope].filter(Boolean).join(" · ");
}

function makeIssue(
  ctx: CheckContext,
  facts: Fact[],
  issueType: IssueType,
  title: string,
  description: string,
  severity: Severity,
  matchConfidence: number,
  difference?: { absolute: string; relative: string },
): DetectedIssue {
  return {
    issue: {
      caseId: ctx.caseId,
      issueType,
      title,
      description,
      severity,
      confidence: combineConfidence(facts, matchConfidence),
      status: "OPEN",
      ...(facts[0] ? { entityId: facts[0].entityId } : {}),
      ...(difference ? { difference } : {}),
    },
    factIds: facts.map((f) => f.id),
  };
}

const numericChecker: CrossChecker = {
  id: "NumericConsistencyChecker",
  label: "Numeric consistency",
  run(ctx) {
    const detected: DetectedIssue[] = [];
    for (const facts of groupByKey(ctx.facts).values()) {
      const numeric = facts.filter(
        (f) => (f.valueType === "money" || f.valueType === "number") && typeof f.normalizedValue === "number",
      );
      if (numeric.length < 2) continue;

      const values = numeric.map((f) => f.normalizedValue as number);
      const min = Math.min(...values);
      const max = Math.max(...values);
      if (min === max) continue;

      const { absolute, relative } = formatDifference(min, max);
      if (relative < 0.1) continue; // rounding, not a contradiction

      const first = numeric[0];
      if (!first) continue;
      const material = MATERIAL_ATTRIBUTES.includes(first.attribute);
      detected.push(
        makeIssue(
          ctx,
          numeric,
          "NUMERIC_MISMATCH",
          `${prettyAttribute(first.attribute)} mismatch${first.period ? ` (${first.period})` : ""}`,
          `${numeric.length} documents state different values for ${prettyAttribute(
            first.attribute,
          ).toLowerCase()}${scopeLabel(first) ? ` (${scopeLabel(first)})` : ""}. Scope, period and scenario match, so the values are directly comparable.`,
          severityFromRelative(relative, material),
          0.97,
          {
            absolute:
              first.valueType === "money"
                ? formatMoney(absolute, first.currency ?? "EUR")
                : absolute.toLocaleString("en-IE"),
            relative: `${relative.toFixed(1)}%`,
          },
        ),
      );
    }
    return detected;
  },
};

const percentageChecker: CrossChecker = {
  id: "PercentageChecker",
  label: "Percentage consistency",
  run(ctx) {
    const detected: DetectedIssue[] = [];
    for (const facts of groupByKey(ctx.facts).values()) {
      const percentages = facts.filter((f) => f.valueType === "percentage");
      if (percentages.length < 2) continue;
      const values = percentages.map((f) => f.normalizedValue as number);
      const min = Math.min(...values);
      const max = Math.max(...values);
      if (Math.abs(max - min) < 0.01) continue;

      const first = percentages[0];
      if (!first) continue;
      detected.push(
        makeIssue(
          ctx,
          percentages,
          "PERCENTAGE_MISMATCH",
          `${prettyAttribute(first.attribute)} mismatch`,
          `Conflicting percentages for ${prettyAttribute(first.attribute).toLowerCase()}${
            scopeLabel(first) ? ` (${scopeLabel(first)})` : ""
          }.`,
          max - min >= 5 ? "HIGH" : "MEDIUM",
          0.95,
          {
            absolute: `${(max - min).toFixed(1)} pp`,
            relative: `${(((max - min) / min) * 100).toFixed(1)}%`,
          },
        ),
      );
    }
    return detected;
  },
};

const dateChecker: CrossChecker = {
  id: "DateConsistencyChecker",
  label: "Date consistency",
  run(ctx) {
    const detected: DetectedIssue[] = [];
    for (const facts of groupByKey(ctx.facts).values()) {
      const dates = facts.filter((f) => f.valueType === "date");
      if (dates.length < 2) continue;
      const unique = new Set(dates.map((f) => String(f.normalizedValue)));
      if (unique.size < 2) continue;

      const sorted = [...unique].sort();
      const earliest = sorted[0] ?? "";
      const latest = sorted[sorted.length - 1] ?? "";
      const days = Math.round(
        (new Date(latest).getTime() - new Date(earliest).getTime()) / 86_400_000,
      );
      const first = dates[0];
      if (!first) continue;
      detected.push(
        makeIssue(
          ctx,
          dates,
          "DATE_MISMATCH",
          `${prettyAttribute(first.attribute)} mismatch`,
          `Documents state different dates for ${prettyAttribute(first.attribute).toLowerCase()}.`,
          days >= 180 ? "HIGH" : "MEDIUM",
          0.96,
          { absolute: `${days} days`, relative: `${earliest} → ${latest}` },
        ),
      );
    }
    return detected;
  },
};

const currencyChecker: CrossChecker = {
  id: "CurrencyChecker",
  label: "Currency consistency",
  run(ctx) {
    const detected: DetectedIssue[] = [];
    for (const facts of groupByKey(ctx.facts).values()) {
      const monetary = facts.filter((f) => f.valueType === "money" && f.currency);
      const currencies = new Set(monetary.map((f) => f.currency));
      if (monetary.length < 2 || currencies.size < 2) continue;

      const first = monetary[0];
      if (!first) continue;
      detected.push(
        makeIssue(
          ctx,
          monetary,
          "CURRENCY_MISMATCH",
          `${prettyAttribute(first.attribute)} stated in different currencies`,
          `The same figure is reported in ${[...currencies].join(" and ")}. Values cannot be compared until a conversion basis is agreed.`,
          "HIGH",
          0.93,
          { absolute: [...currencies].join(" vs "), relative: "n/a" },
        ),
      );
    }
    return detected;
  },
};

/** Components carry `partOf` semantics through the attribute naming convention
 *  `<parent>__component_<name>`, so table totals can be re-added deterministically. */
const tableSumChecker: CrossChecker = {
  id: "TableSumChecker",
  label: "Table totals",
  run(ctx) {
    const detected: DetectedIssue[] = [];
    const components = ctx.facts.filter((f) => f.attribute.includes("__component_"));
    const parents = new Map<string, Fact[]>();
    for (const component of components) {
      const parentAttribute = component.attribute.split("__component_")[0] ?? "";
      const key = [component.documentId, parentAttribute, component.period ?? "-"].join("|");
      parents.set(key, [...(parents.get(key) ?? []), component]);
    }

    for (const [key, group] of parents) {
      const [documentId, parentAttribute = "", period = "-"] = key.split("|");
      const total = ctx.facts.find(
        (f) =>
          f.documentId === documentId &&
          f.attribute === parentAttribute &&
          (f.period ?? "-") === period,
      );
      if (!total || typeof total.normalizedValue !== "number") continue;

      const sum = group.reduce((acc, f) => acc + (f.normalizedValue as number), 0);
      const { absolute, relative } = formatDifference(total.normalizedValue, sum);
      if (relative < 0.05) continue;

      detected.push(
        makeIssue(
          ctx,
          [total, ...group],
          "TABLE_CALCULATION_ERROR",
          `Incorrect table total — ${prettyAttribute(parentAttribute)}${period !== "-" ? ` (${period})` : ""}`,
          `The stated total does not equal the sum of its ${group.length} components recomputed from the same table.`,
          relative >= 1 ? "HIGH" : "MEDIUM",
          0.99,
          {
            absolute: formatMoney(absolute, total.currency ?? "EUR"),
            relative: `${relative.toFixed(1)}%`,
          },
        ),
      );
    }
    return detected;
  },
};

export const DETERMINISTIC_CHECKERS: CrossChecker[] = [
  numericChecker,
  percentageChecker,
  dateChecker,
  currencyChecker,
  tableSumChecker,
];

export interface CrossCheckResult {
  issues: Issue[];
  evidence: Evidence[];
}

export function runCrossChecks(
  ctx: CheckContext,
  extra: DetectedIssue[] = [],
  checkers: CrossChecker[] = DETERMINISTIC_CHECKERS,
): CrossCheckResult {
  const detected = [...checkers.flatMap((checker) => checker.run(ctx)), ...extra];
  const issues: Issue[] = [];
  const evidence: Evidence[] = [];
  const createdAt = new Date().toISOString();

  detected.forEach((item, index) => {
    const id = item.issue.id ?? `iss-${index + 1}`;
    issues.push({ ...item.issue, id, createdAt });
    item.factIds.forEach((factId, evidenceIndex) => {
      const fact = ctx.facts.find((f) => f.id === factId);
      if (!fact) return;
      evidence.push({
        id: `ev-${id}-${evidenceIndex + 1}`,
        issueId: id,
        factId: fact.id,
        documentId: fact.documentId,
        page: fact.sourcePage,
        sourceText: fact.sourceText,
        sourceLocation: fact.sourceLocation,
      });
    });
  });

  const order: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || b.confidence - a.confidence);
  return { issues, evidence };
}
