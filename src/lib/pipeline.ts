// Ingestion pipeline glue: extracted facts -> normalized Facts/Entities ->
// deterministic cross-checks. Raw values are always preserved next to the
// normalized value; original evidence is never modified.

import type { ExtractedFact } from "@/lib/ai.functions";
import { runCrossChecks } from "@/lib/engine/checkers";
import {
  normalizeCompanyName,
  normalizeDate,
  normalizeMoney,
  normalizePercentage,
  parseLocalizedNumber,
} from "@/lib/engine/normalizer";
import { semanticFindingsToIssues } from "@/lib/engine/semantic-checker";
import type { CaseData, Doc, Entity, Fact } from "@/lib/types";
import type { Segment } from "@/lib/parsers";

const CODES = /\b(eur|usd|gbp|chf|sek)\b/gi;

function normalizeValue(f: ExtractedFact): Fact["normalizedValue"] | null {
  switch (f.valueType) {
    case "money": {
      const scaled = normalizeMoney(f.rawValue.replace(CODES, " ").replace(/\s+/g, " "));
      return scaled ? scaled.value : null;
    }
    case "percentage":
      return normalizePercentage(f.rawValue);
    case "date":
      return normalizeDate(f.rawValue);
    case "number": {
      const m = f.rawValue.match(/-?\d[\d\s.,]*/);
      return m?.[0] ? parseLocalizedNumber(m[0]) : null;
    }
    default:
      return f.textValue || f.rawValue;
  }
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Metric mapping: collapse synonyms produced by extraction onto one key. */
const ATTRIBUTE_ALIASES: Record<string, string> = {
  adjusted_ebitda: "ebitda",
  ebitda_adjusted: "ebitda",
  purchase_consideration: "purchase_price",
  consideration: "purchase_price",
  headline_consideration: "purchase_price",
  equity_purchase_price: "purchase_price",
  capital_expenditure: "capex",
  employees: "employee_count",
  headcount: "employee_count",
  fte: "employee_count",
  stake: "ownership_percentage",
  shareholding: "ownership_percentage",
  senior_facility_maturity: "debt_maturity",
  escrow: "escrow_amount",
  annual_management_fee: "management_fee",
  revenue_total: "revenue",
  group_revenue: "revenue",
  consolidated_revenue: "revenue",
};

/** Deal-level terms: one transaction entity, no fiscal period, transaction scope. */
const DEAL_TERMS = new Set([
  "purchase_price",
  "ownership_percentage",
  "warranty_cap",
  "completion_date",
  "long_stop_date",
  "escrow_amount",
  "management_fee",
]);

function canonicalAttribute(raw: string): string {
  const a = slug(raw) || "unknown";
  return ATTRIBUTE_ALIASES[a] ?? a;
}

function normalizePeriod(raw: string): string | undefined {
  const year = raw.match(/(?:FY|20)\s?(\d{2,4})/i);
  if (!year?.[1]) return raw || undefined;
  const y = year[1].length === 2 ? `20${year[1]}` : year[1];
  return `FY${y.length === 4 ? y : `20${y}`}`;
}

function isDealTerm(attribute: string): boolean {
  return DEAL_TERMS.has(attribute) || attribute.startsWith("rule_");
}

export function buildFacts(
  data: CaseData,
  doc: Doc,
  extracted: ExtractedFact[],
  segments: Segment[],
): { facts: Fact[]; entities: Entity[] } {
  const entities = [...data.entities];
  const findEntity = (name: string, type: Entity["entityType"]): Entity => {
    const key = normalizeCompanyName(name).toLowerCase();
    const existing = entities.find(
      (e) =>
        normalizeCompanyName(e.canonicalName).toLowerCase() === key ||
        e.aliases.some((a) => normalizeCompanyName(a).toLowerCase() === key),
    );
    if (existing) return existing;
    const created: Entity = {
      id: `ent-${Math.random().toString(36).slice(2, 9)}`,
      caseId: data.case.id,
      entityType: type,
      canonicalName: name.trim(),
      aliases: [],
      confidence: 0.85,
    };
    entities.push(created);
    return created;
  };

  const facts: Fact[] = [];
  for (const f of extracted) {
    const normalized = normalizeValue(f);
    if (normalized === null || normalized === "") continue;
    const currency =
      f.valueType === "money" ? normalizeMoney(f.rawValue)?.currency ?? undefined : undefined;
    const seg = segments[f.segmentIndex];
    const attribute = canonicalAttribute(f.attribute);
    const deal = isDealTerm(attribute);
    const entity = deal
      ? (entities.find((e) => e.entityType === "Transaction") ??
        findEntity(f.entityType === "Transaction" ? f.entityName : "Transaction", "Transaction"))
      : (() => {
          // Operating metrics belong to the target company: resolve once per
          // case so phrasing differences across documents ("the Company",
          // "ACME", the project name) do not split comparable facts.
          const target = entities.find((x) => x.entityType === "Company" && x.aliases.includes("Target"));
          if (target) return target;
          const e = findEntity(
            f.entityType === "Company" ? f.entityName : "Target company",
            "Company",
          );
          e.aliases = [...e.aliases, "Target"];
          return e;
        })();
    const scope = deal
      ? "transaction"
      : f.scope === "senior_facility" || attribute === "debt_maturity"
        ? "senior_facility"
        : "consolidated";
    facts.push({
      id: `f-${Math.random().toString(36).slice(2, 10)}`,
      caseId: data.case.id,
      documentId: doc.id,
      entityId: entity.id,
      attribute,
      rawValue: f.rawValue,
      normalizedValue: normalized,
      valueType: f.valueType,
      unit: f.valueType === "percentage" ? "%" : f.unit || undefined,
      currency,
      period: deal || attribute === "debt_maturity" ? undefined : normalizePeriod(f.period),
      scenario: deal ? "base_case" : slug(f.scenario) || "base_case",
      scope,
      confidence: Math.max(0, Math.min(1, f.confidence)),
      sourcePage: seg?.page ?? 1,
      sourceText: f.sourceText || seg?.text || "",
      sourceLocation: seg?.location ?? "—",
      createdAt: new Date().toISOString(),
    });
  }
  return { facts, entities };
}

/** Re-runs every checker and carries reviewer decisions over to issues that
 *  are still detected (matched by type + evidence facts). */
export function recheck(data: CaseData): Pick<CaseData, "issues" | "evidence"> {
  const ctx = { caseId: data.case.id, facts: data.facts, entities: data.entities };
  const { issues, evidence } = runCrossChecks(ctx, semanticFindingsToIssues(ctx));
  const sig = (issueId: string, list: CaseData["evidence"], type: string) =>
    `${type}|${list
      .filter((e) => e.issueId === issueId)
      .map((e) => e.factId)
      .sort()
      .join(",")}`;
  const previous = new Map(
    data.issues.map((i) => [sig(i.id, data.evidence, i.issueType), i]),
  );
  return {
    issues: issues.map((i) => {
      const before = previous.get(sig(i.id, evidence, i.issueType));
      return { ...i, status: before?.status ?? i.status, agentSuggestion: before?.agentSuggestion };
    }),
    evidence,
  };
}
