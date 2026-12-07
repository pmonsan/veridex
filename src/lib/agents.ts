// Agent configuration and the deterministic parts of agent work: which issue
// status an agent decision may set, and which facts an agent gets to see.
// Model calls live in src/lib/ai.functions.ts; nothing here calls an AI.

import type { CaseData, Issue, IssueStatus } from "@/lib/types";

export type AutonomyMode = "suggest" | "auto";
export type TriageDecision = "CONFIRMED" | "FALSE_POSITIVE" | "NEEDS_REVIEW";

export interface SpecialistAgent {
  id: string;
  name: string;
  focus: string;
  instructions: string;
  enabled: boolean;
}

export interface AgentSettings {
  triage: { enabled: boolean; mode: AutonomyMode; autoThreshold: number; instructions: string };
  deepInvestigation: { enabled: boolean; maxRelatedFacts: number; instructions: string };
  report: { enabled: boolean; audience: string; instructions: string };
  qa: { enabled: boolean; instructions: string };
  specialists: SpecialistAgent[];
}

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  triage: { enabled: true, mode: "suggest", autoThreshold: 0.9, instructions: "" },
  deepInvestigation: { enabled: true, maxRelatedFacts: 30, instructions: "" },
  report: { enabled: true, audience: "Investment committee", instructions: "" },
  qa: { enabled: true, instructions: "" },
  specialists: [
    {
      id: "legal",
      name: "Legal reviewer",
      focus: "Contract terms, obligations, conditions precedent, warranties and dates",
      instructions: "Flag obligations that conflict between contracts and the business plan.",
      enabled: true,
    },
    {
      id: "debt",
      name: "Debt & financing analyst",
      focus: "Debt amounts, maturities, covenants, leverage and financing terms",
      instructions: "Check that financing terms are consistent across the credit documents and the model.",
      enabled: true,
    },
  ],
};

/** Fills missing keys so settings saved by an older version stay usable. */
export function mergeAgentSettings(saved: unknown): AgentSettings {
  const s = (saved ?? {}) as Partial<AgentSettings>;
  const d = DEFAULT_AGENT_SETTINGS;
  return {
    triage: { ...d.triage, ...s.triage },
    deepInvestigation: { ...d.deepInvestigation, ...s.deepInvestigation },
    report: { ...d.report, ...s.report },
    qa: { ...d.qa, ...s.qa },
    specialists: Array.isArray(s.specialists) ? s.specialists : d.specialists,
  };
}

/** Status an agent decision applies on its own, or null when it stays a
 *  suggestion. Only open issues are touched, never a reviewer's decision. */
export function autoAppliedStatus(
  issue: Pick<Issue, "status">,
  decision: TriageDecision,
  confidence: number,
  triage: AgentSettings["triage"],
): IssueStatus | null {
  if (triage.mode !== "auto") return null;
  if (issue.status !== "OPEN") return null;
  if (decision === "NEEDS_REVIEW") return null;
  if (confidence < triage.autoThreshold) return null;
  return decision;
}

/** Facts sharing an attribute with the issue's evidence, from any document,
 *  that are not already cited — what a deeper investigation looks at. */
export function relatedFacts(data: CaseData, issueId: string, limit: number) {
  const cited = new Set(data.evidence.filter((e) => e.issueId === issueId).map((e) => e.factId));
  const attributes = new Set(
    data.facts.filter((f) => cited.has(f.id)).map((f) => f.attribute.split("__")[0]),
  );
  return data.facts
    .filter((f) => !cited.has(f.id) && attributes.has(f.attribute.split("__")[0] ?? ""))
    .slice(0, Math.max(0, limit));
}

/** Compact, numbered fact list ([F1], [F2]…) given to agents as their only source. */
export function factContext(data: CaseData, limit = 400): string {
  return data.facts
    .slice(0, limit)
    .map((f, i) => {
      const doc = data.documents.find((d) => d.id === f.documentId)?.filename ?? "Unknown";
      const meta = [f.period, f.scenario, f.scope].filter(Boolean).join(", ");
      return `[F${i + 1}] ${doc} · ${f.sourceLocation} (p.${f.sourcePage}) — ${f.attribute}${meta ? ` [${meta}]` : ""} = ${f.rawValue} — "${f.sourceText.slice(0, 160)}"`;
    })
    .join("\n");
}

export function issueContext(data: CaseData, issues: Issue[] = data.issues): string {
  return issues
    .map((issue, i) => {
      const ev = data.evidence
        .filter((e) => e.issueId === issue.id)
        .map((e) => {
          const fact = data.facts.find((f) => f.id === e.factId);
          const doc = data.documents.find((d) => d.id === e.documentId)?.filename ?? "Unknown";
          return `   - ${doc} · ${e.sourceLocation} (p.${e.page}): ${fact?.rawValue ?? ""}`;
        })
        .join("\n");
      const diff = issue.difference ? ` Difference: ${issue.difference.absolute} (${issue.difference.relative}).` : "";
      return `[I${i + 1}] ${issue.title} — ${issue.issueType}, ${issue.severity}, status ${issue.status}.${diff}\n${ev}`;
    })
    .join("\n");
}
