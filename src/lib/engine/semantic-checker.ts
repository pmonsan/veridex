// Semantic layer. The interface is provider-agnostic: today it is backed by a
// deterministic mock, later it can be backed by an LLM returning the same
// structured shape. It never performs arithmetic.

import type { Fact } from "@/lib/types";
import type { CheckContext, DetectedIssue } from "./checkers";

export interface SemanticFinding {
  factIds: string[];
  title: string;
  description: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  confidence: number;
  kind: "SEMANTIC_CONTRADICTION" | "BUSINESS_RULE_VIOLATION";
}

export interface SemanticProvider {
  name: string;
  findContradictions(facts: Fact[]): SemanticFinding[];
}

/** Mock provider: pairs textual facts sharing a semantic key whose statements
 *  differ, plus explicitly modelled business rules. */
export const mockSemanticProvider: SemanticProvider = {
  name: "mock-semantic-v1",
  findContradictions(facts) {
    const findings: SemanticFinding[] = [];
    const textual = facts.filter((f) => f.valueType === "text");
    const groups = new Map<string, Fact[]>();
    for (const fact of textual) {
      const key = `${fact.entityId}|${fact.attribute}`;
      groups.set(key, [...(groups.get(key) ?? []), fact]);
    }

    for (const group of groups.values()) {
      const head = group[0];
      if (!head || group.length < 2) continue;
      const values = new Set(group.map((f) => String(f.normalizedValue).toLowerCase()));
      if (values.size < 2) continue;

      const isRule = head.attribute.startsWith("rule_");
      findings.push({
        factIds: group.map((f) => f.id),
        kind: isRule ? "BUSINESS_RULE_VIOLATION" : "SEMANTIC_CONTRADICTION",
        title: semanticTitle(head.attribute),
        description: `The documents make incompatible statements: ${group
          .map((f) => `"${String(f.normalizedValue)}"`)
          .join(" vs ")}. Review the underlying passages before relying on either.`,
        severity: isRule ? "HIGH" : "MEDIUM",
        confidence: Math.min(...group.map((f) => f.confidence)) * 0.88,
      });
    }
    return findings;
  },
};

export function semanticTitle(attribute: string): string {
  const label = attribute
    .replace(/^rule_/, "")
    .split("_")
    .join(" ");
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} contradiction`;
}

export function semanticFindingsToIssues(
  ctx: CheckContext,
  provider: SemanticProvider = mockSemanticProvider,
): DetectedIssue[] {
  return provider.findContradictions(ctx.facts).map((finding, index) => ({
    issue: {
      id: `iss-sem-${index + 1}`,
      caseId: ctx.caseId,
      issueType: finding.kind,
      title: finding.title,
      description: finding.description,
      severity: finding.severity,
      confidence: Math.round(finding.confidence * 100) / 100,
      status: "OPEN" as const,
      ...(ctx.facts.find((f) => f.id === finding.factIds[0])?.entityId
        ? { entityId: ctx.facts.find((f) => f.id === finding.factIds[0])!.entityId }
        : {}),
    },
    factIds: finding.factIds,
  }));
}
