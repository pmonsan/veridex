import { SEVERITY_ORDER, type CaseData, type Issue, type IssueStatus } from "./types";

export const SUMMARY_PAGE_SIZE = 5;
export const SUMMARY_STATUS_LABELS: Record<IssueStatus, string> = {
  OPEN: "À examiner",
  CONFIRMED: "Confirmée",
  FALSE_POSITIVE: "Faux positif",
  RESOLVED: "Résolue",
  IGNORED: "Ignorée",
};
export const SUMMARY_SEVERITY_LABELS = {
  CRITICAL: "Critique",
  HIGH: "Élevée",
  MEDIUM: "Moyenne",
  LOW: "Faible",
};

export function buildIssueSummary(data: CaseData, ids?: readonly string[]) {
  const allowed = ids ? new Set(ids) : undefined;
  const statusOrder: IssueStatus[] = ["OPEN", "CONFIRMED", "RESOLVED", "IGNORED", "FALSE_POSITIVE"];
  const issues = data.issues
    .filter((issue) => !allowed || allowed.has(issue.id))
    .slice()
    .sort(
      (a, b) =>
        statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
        SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
        b.confidence - a.confidence ||
        a.id.localeCompare(b.id),
    );
  return {
    issues,
    severity: SEVERITY_ORDER.map((severity) => ({
      severity,
      count: issues.filter((i) => i.severity === severity).length,
    })),
    statuses: statusOrder.map((status) => ({
      status,
      count: issues.filter((i) => i.status === status).length,
    })),
    pending: issues.filter((i) => i.status === "OPEN").length,
    pages: Math.max(1, Math.ceil(issues.length / SUMMARY_PAGE_SIZE)),
    sources(issue: Issue) {
      return data.evidence
        .filter((e) => e.issueId === issue.id)
        .map((e) => ({
          filename:
            data.documents.find((d) => d.id === e.documentId)?.filename ?? "Document indisponible",
          location: `p. ${e.page} · ${e.sourceLocation}`,
          value: data.facts.find((f) => f.id === e.factId)?.rawValue ?? e.sourceText,
        }));
    },
  };
}
