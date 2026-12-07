import { describe, expect, it } from "vitest";
import { buildIssueSummary } from "./issue-summary";
import type { CaseData, Issue } from "./types";

const issue = (id: string, severity: Issue["severity"], status: Issue["status"]): Issue => ({
  id,
  severity,
  status,
  caseId: "case",
  issueType: "NUMERIC_MISMATCH",
  title: id,
  description: "",
  confidence: 0.9,
  createdAt: "2026-10-29",
});
const data: CaseData = {
  case: {
    id: "case",
    name: "Test",
    description: "",
    status: "READY",
    createdAt: "",
    updatedAt: "",
  },
  documents: [],
  entities: [],
  facts: [],
  evidence: [],
  investigations: [],
  sourcesOfTruth: [],
  issues: [
    issue("resolved", "CRITICAL", "RESOLVED"),
    issue("open-low", "LOW", "OPEN"),
    issue("open-high", "HIGH", "OPEN"),
  ],
};
describe("issue image data integrity", () => {
  it("preserves decisions and prioritizes unresolved issues without treating resolved issues as pending", () => {
    const summary = buildIssueSummary(data);
    expect(summary.issues.map((i) => i.id)).toEqual(["open-high", "open-low", "resolved"]);
    expect(summary.pending).toBe(2);
    expect(summary.statuses.find((s) => s.status === "RESOLVED")?.count).toBe(1);
    expect(data.issues[0]?.id).toBe("resolved");
  });
  it("counts only explicitly selected issues, including an empty selection", () => {
    expect(buildIssueSummary(data, ["open-low"]).issues.map((i) => i.id)).toEqual(["open-low"]);
    expect(buildIssueSummary(data, []).issues).toHaveLength(0);
  });
  it("keeps every issue across bounded image pages", () => {
    const summary = buildIssueSummary({
      ...data,
      issues: Array.from({ length: 11 }, (_, i) => issue(String(i), "HIGH", "OPEN")),
    });
    expect(summary.issues).toHaveLength(11);
    expect(summary.pages).toBe(3);
  });
});
