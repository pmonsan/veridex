import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, ArrowRight, FileStack, ListChecks, ScanSearch, Trash2 } from "lucide-react";
import { AppShell } from "@/components/review/app-shell";
import { IssueSummaryDialog } from "@/components/review/issue-summary-dialog";
import { documentPageUnit } from "@/lib/document-formats";
import { Confidence, DocIcon, SeverityPill, StatusPill, TypePill } from "@/components/review/badges";
import { CaseLoadingScreen } from "@/components/review/case-loading";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEMO_CASE_ID, useCaseStore } from "@/lib/case-store";
import { ISSUE_TYPE_LABEL, SEVERITY_ORDER, type CaseData, type Severity } from "@/lib/types";

export const Route = createFileRoute("/cases/$caseId/")({
  head: () => ({
    meta: [
      { title: "Case dashboard — Veridex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Case overview: documents processed, facts extracted and detected inconsistencies by severity and category.",
      },
      { property: "og:title", content: "Case dashboard — Veridex" },
      {
        property: "og:description",
        content: "Documents, extracted facts and detected inconsistencies for a cross-check case.",
      },
    ],
  }),
  component: CaseDashboard,
});

const severityBarClass: Record<Severity, string> = {
  CRITICAL: "bg-critical",
  HIGH: "bg-high",
  MEDIUM: "bg-medium",
  LOW: "bg-low",
};

function Metric({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof FileStack;
}) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between">
        <span className="label-caps">{label}</span>
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </div>
      <div className="tabular mt-2 text-2xl font-semibold text-foreground">{value}</div>
      {hint && <div className="mt-1 text-[12px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function CaseDashboard() {
  const { caseId } = Route.useParams();
  const { getCase, loading } = useCaseStore();
  const data = getCase(caseId);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();
  return <CaseDashboardView data={data} />;
}

function CaseDashboardView({ data }: { data: CaseData }) {
  const { caseId } = Route.useParams();
  const { deleteCase } = useCaseStore();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isDemo = caseId === DEMO_CASE_ID;



  const openIssues = data.issues.filter((issue) => issue.status === "OPEN");
  const bySeverity = SEVERITY_ORDER.map((severity) => ({
    severity,
    count: data.issues.filter((issue) => issue.severity === severity).length,
  }));
  const maxSeverityCount = Math.max(1, ...bySeverity.map((row) => row.count));

  const byType = Object.entries(
    data.issues.reduce<Record<string, number>>((acc, issue) => {
      acc[issue.issueType] = (acc[issue.issueType] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <AppShell
      title={data.case.name}
      subtitle={data.case.description}
      actions={
        <>
          <IssueSummaryDialog data={data} />
          {!isDemo && (
            <Button size="sm" variant="outline" onClick={() => setConfirmOpen(true)}>
              <Trash2 className="size-4" /> Delete case
            </Button>
          )}
          <Button size="sm" asChild>
            <Link to="/cases/$caseId/review" params={{ caseId }} search={{ issue: undefined }}>
              <ScanSearch className="size-4" /> Open issue review
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-4">
        <Metric
          label="Documents"
          value={data.documents.length}
          hint={`${data.documents.filter((d) => d.status === "READY").length} processed`}
          icon={FileStack}
        />
        <Metric
          label="Extracted facts"
          value={data.facts.length}
          hint={`${new Set(data.facts.map((f) => f.attribute.split("__")[0])).size} distinct attributes`}
          icon={ListChecks}
        />
        <Metric
          label="Detected issues"
          value={data.issues.length}
          hint={`${openIssues.length} still open`}
          icon={AlertTriangle}
        />
        <Metric
          label="Entities"
          value={data.entities.length}
          hint="Resolved across all documents"
          icon={ScanSearch}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <div className="label-caps">Issues by severity</div>
          <div className="mt-3 space-y-2.5">
            {bySeverity.map((row) => (
              <div key={row.severity} className="flex items-center gap-3">
                <div className="w-20">
                  <SeverityPill severity={row.severity} />
                </div>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${severityBarClass[row.severity]}`}
                    style={{ width: `${(row.count / maxSeverityCount) * 100}%` }}
                  />
                </div>
                <span className="tabular w-6 text-right text-[12px] text-foreground">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-4">
          <div className="label-caps">Issues by category</div>
          <div className="mt-3 space-y-1.5">
            {byType.map(([type, count]) => (
              <div
                key={type}
                className="flex items-center justify-between border-b border-border py-1 last:border-0"
              >
                <span className="text-[13px] text-foreground">
                  {ISSUE_TYPE_LABEL[type as keyof typeof ISSUE_TYPE_LABEL]}
                </span>
                <span className="tabular text-[12px] text-muted-foreground">{count}</span>
              </div>
            ))}
            {byType.length === 0 && (
              <p className="text-[12px] text-muted-foreground">No issues detected yet.</p>
            )}
          </div>
        </div>
      </div>

      <div className="panel mt-4">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="label-caps">Highest priority issues</div>
          <Link
            to="/cases/$caseId/review"
            params={{ caseId }}
            search={{ issue: undefined }}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
          >
            Review all <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="px-4 py-2 font-medium">Issue</th>
              <th className="px-4 py-2 font-medium">Type</th>
              <th className="px-4 py-2 font-medium">Severity</th>
              <th className="px-4 py-2 font-medium">Confidence</th>
              <th className="px-4 py-2 font-medium">Difference</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.issues.slice(0, 8).map((issue) => (
              <tr key={issue.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                <td className="px-4 py-2">
                  <Link
                    to="/cases/$caseId/review"
                    params={{ caseId }}
                    search={{ issue: issue.id }}
                    className="font-medium text-foreground hover:underline"
                  >
                    {issue.title}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  <TypePill type={issue.issueType} />
                </td>
                <td className="px-4 py-2">
                  <SeverityPill severity={issue.severity} />
                </td>
                <td className="px-4 py-2">
                  <Confidence value={issue.confidence} />
                </td>
                <td className="tabular px-4 py-2 text-[12px] text-muted-foreground">
                  {issue.difference ? `${issue.difference.absolute} · ${issue.difference.relative}` : "—"}
                </td>
                <td className="px-4 py-2">
                  <StatusPill status={issue.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel mt-4">
        <div className="border-b border-border px-4 py-3">
          <div className="label-caps">Documents</div>
        </div>
        <div className="divide-y divide-border">
          {data.documents.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3 px-4 py-2.5">
              <DocIcon type={doc.fileType} />
              <span className="flex-1 text-[13px] text-foreground">{doc.filename}</span>
              <span className="tabular text-[12px] text-muted-foreground">
                {doc.pageCount} {documentPageUnit(doc.fileType)}
              </span>
              <span className="tabular text-[12px] text-muted-foreground">
                {data.facts.filter((f) => f.documentId === doc.id).length} facts
              </span>
            </div>
          ))}
          {data.documents.length === 0 && (
            <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">
              No documents yet —{" "}
              <Link
                to="/cases/$caseId/documents"
                params={{ caseId }}
                className="font-medium text-primary hover:underline"
              >
                upload the first one
              </Link>
              .
            </div>
          )}
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this case?</DialogTitle>
            <DialogDescription>
              « {data.case.name} » and all its documents, facts and issues will be permanently
              deleted. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                deleteCase(caseId);
                navigate({ to: "/" });
              }}
            >
              Delete case
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
