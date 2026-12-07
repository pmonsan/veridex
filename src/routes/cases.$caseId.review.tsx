import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BadgeCheck, Ban, Check, FileSearch, Search, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/review/app-shell";
import { IssueSummaryDialog } from "@/components/review/issue-summary-dialog";
import { PageCaptures } from "@/components/review/page-captures";
import {
  Confidence,
  DocIcon,
  SeverityPill,
  StatusPill,
  TypePill,
  factScope,
  formatFactValue,
} from "@/components/review/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CaseLoadingScreen } from "@/components/review/case-loading";
import { useCaseStore } from "@/lib/case-store";
import { AiText } from "@/components/review/ai-text";
import { useAgentSettings } from "@/lib/agent-settings";
import { relatedFacts } from "@/lib/agents";

import { semanticKey } from "@/lib/engine/checkers";
import { localInvestigator } from "@/lib/engine/investigator";
import { investigateIssue } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";
import {
  ISSUE_TYPE_LABEL,
  SEVERITY_ORDER,
  type CaseData,
  type Evidence,
  type Issue,
  type IssueStatus,
  type IssueType,
} from "@/lib/types";

export const Route = createFileRoute("/cases/$caseId/review")({
  validateSearch: (search: Record<string, unknown>) => ({
    issue: typeof search["issue"] === "string" ? (search["issue"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Issue review — Veridex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Three-panel review workspace: filter detected inconsistencies, read the source passage and compare conflicting evidence side by side.",
      },
      { property: "og:title", content: "Issue review — Veridex" },
      {
        property: "og:description",
        content: "Review conflicting values across documents with side-by-side evidence.",
      },
    ],
  }),
  component: ReviewWorkspace,
});

function DocumentPane({
  data,
  evidence,
}: {
  data: CaseData;
  evidence?: Evidence | undefined;
}) {
  const doc = data.documents.find((d) => d.id === evidence?.documentId);

  if (!evidence || !doc) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
        <FileSearch className="size-6" aria-hidden />
        <p className="text-[13px]">Select an evidence item to open its source.</p>
      </div>
    );
  }

  const isSheet = doc.fileType === "xlsx";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-2.5">
        <DocIcon type={doc.fileType} />
        <span className="text-[13px] font-medium text-foreground">{doc.filename}</span>
        <span className="text-[12px] text-muted-foreground">
          {isSheet ? evidence.sourceLocation : doc.fileType === "pptx" ? `Diapositive ${evidence.page} / ${doc.pageCount}` : `Page ${evidence.page} of ${doc.pageCount}`}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 p-6">
        <div className="mx-auto max-w-2xl rounded-md border border-border bg-surface p-8 shadow-sm">
          <div className="label-caps mb-4 flex items-center justify-between">
            <span>{doc.filename}</span>
            <span>{isSheet ? evidence.sourceLocation : doc.fileType === "pptx" ? `Diapositive ${evidence.page}` : `p. ${evidence.page}`}</span>
          </div>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            {isSheet
              ? "Extracted sheet region — the highlighted cell is the exact source of the compared value."
              : "Extracted page text — the highlighted passage is the exact source of the compared value."}
          </p>
          <div className="my-5 space-y-2 text-[12.5px] leading-relaxed text-muted-foreground/70">
            <p>
              {isSheet
                ? "…preceding rows of the same table have been parsed and normalized…"
                : "…preceding paragraphs of this section have been parsed and normalized…"}
            </p>
          </div>
          <p className="rounded border-l-2 border-high bg-high-surface px-3 py-2 text-[13px] leading-relaxed text-foreground">
            {evidence.sourceText}
          </p>
          <div className="mt-5 space-y-2 text-[12.5px] leading-relaxed text-muted-foreground/70">
            <p>
              {isSheet
                ? "…following rows continue the schedule…"
                : "…the remainder of this clause continues below…"}
            </p>
          </div>
          <div className="mt-6 border-t border-border pt-3 text-[11.5px] text-muted-foreground">
            Source location: <span className="tabular">{evidence.sourceLocation}</span> · Original
            evidence is never modified.
          </div>
        </div>
      </div>
    </div>
  );
}

function ReviewWorkspace() {
  const { caseId } = Route.useParams();
  const { getCase, loading } = useCaseStore();
  const data = getCase(caseId);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();
  return <ReviewView data={data} />;
}

function ReviewView({ data }: { data: CaseData }) {
  const { caseId } = Route.useParams();
  const { issue: issueParam } = Route.useSearch();
  const navigate = useNavigate();
  const { setIssueStatus, setSourceOfTruth, clearSourceOfTruth, addInvestigation } =
    useCaseStore();

  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [documentId, setDocumentId] = useState("all");
  const [minConfidence, setMinConfidence] = useState("0");
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | undefined>();
  const [investigating, setInvestigating] = useState(false);
  const { settings: agentSettings } = useAgentSettings();


  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.issues.filter((issue) => {
      if (severity !== "all" && issue.severity !== severity) return false;
      if (type !== "all" && issue.issueType !== type) return false;
      if (status !== "all" && issue.status !== status) return false;
      if (issue.confidence < Number(minConfidence)) return false;
      if (documentId !== "all") {
        const docs = data.evidence
          .filter((e) => e.issueId === issue.id)
          .map((e) => e.documentId);
        if (!docs.includes(documentId)) return false;
      }
      if (needle && !`${issue.title} ${issue.description}`.toLowerCase().includes(needle))
        return false;
      return true;
    });
  }, [data.issues, data.evidence, query, severity, type, status, documentId, minConfidence]);

  const selectedIssue: Issue | undefined =
    data.issues.find((issue) => issue.id === issueParam) ?? filtered[0];
  const evidence = data.evidence.filter((e) => e.issueId === selectedIssue?.id);
  const activeEvidence = evidence.find((e) => e.id === selectedEvidenceId) ?? evidence[0];
  const investigation = data.investigations.find((i) => i.issueId === selectedIssue?.id);
  const entity = data.entities.find((e) => e.id === selectedIssue?.entityId);

  const selectIssue = (id: string) => {
    setSelectedEvidenceId(undefined);
    navigate({ to: "/cases/$caseId/review", params: { caseId }, search: { issue: id } });
  };

  const act = (next: IssueStatus) => {
    if (!selectedIssue) return;
    setIssueStatus(caseId, selectedIssue.id, next);
    toast.success(`Issue marked as ${next.toLowerCase().replace("_", " ")}`);
  };

  const investigate = async () => {
    if (!selectedIssue) return;
    setInvestigating(true);
    try {
      const ev = data.evidence
        .filter((e) => e.issueId === selectedIssue.id)
        .map((e) => {
          const fact = data.facts.find((f) => f.id === e.factId);
          return {
            document: data.documents.find((d) => d.id === e.documentId)?.filename ?? "Unknown",
            location: e.sourceLocation,
            page: e.page,
            value: fact ? `${fact.rawValue} (normalized: ${String(fact.normalizedValue)}${fact.currency ? ` ${fact.currency}` : ""})` : "",
            period: fact?.period ?? "",
            scenario: fact?.scenario ?? "",
            scope: fact?.scope ?? "",
            confidence: fact?.confidence ?? 0,
            sourceText: e.sourceText,
          };
        });
      const result = await investigateIssue({
        data: {
          issue: {
            title: selectedIssue.title,
            type: selectedIssue.issueType,
            description: selectedIssue.description,
            severity: selectedIssue.severity,
            difference: selectedIssue.difference
              ? `${selectedIssue.difference.absolute} (${selectedIssue.difference.relative})`
              : "",
          },
          evidence: ev,
          ...(agentSettings.deepInvestigation.enabled
            ? {
                related: relatedFacts(data, selectedIssue.id, agentSettings.deepInvestigation.maxRelatedFacts).map((f) => ({
                  document: data.documents.find((d) => d.id === f.documentId)?.filename ?? "Unknown",
                  location: f.sourceLocation,
                  page: f.sourcePage,
                  value: `${f.rawValue}${f.period ? ` (${f.period})` : ""}`,
                  sourceText: f.sourceText.slice(0, 400),
                })),
                instructions: agentSettings.deepInvestigation.instructions,
              }
            : {}),
        },
      });
      let text = result.text;
      if (result.error || !text) {
        toast.error(`AI investigation unavailable: ${result.error ?? "empty answer"}. Showing the rule-based analysis instead.`);
        text = await localInvestigator.investigate({ issue: selectedIssue, data });
      } else {
        text += "\n\n_Generated by AI from the cited evidence only._";
      }
      addInvestigation(caseId, { issueId: selectedIssue.id, createdAt: new Date().toISOString(), text });
    } catch {
      toast.error("AI investigation failed.");
    } finally {
      setInvestigating(false);
    }
  };

  return (
    <AppShell
      title="Issue review"
      subtitle={`${filtered.length} of ${data.issues.length} issues shown · ${data.case.name}`}
      actions={<IssueSummaryDialog data={data} filteredIds={filtered.map((issue) => issue.id)} />}
      flush
    >
      <div className="grid h-full grid-cols-[340px_minmax(0,1fr)_400px] divide-x divide-border">
        {/* LEFT — issue list + filters */}
        <div className="flex min-h-0 flex-col bg-surface">
          <div className="space-y-2 border-b border-border p-3">
            <div className="flex items-center gap-2 rounded-md border border-input px-2">
              <Search className="size-3.5 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search issues"
                className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue>{severity === "all" ? "All severities" : severity.charAt(0) + severity.slice(1).toLowerCase()}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All severities</SelectItem>
                  {SEVERITY_ORDER.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.charAt(0) + value.slice(1).toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue>{status === "all" ? "All statuses" : status.charAt(0) + status.slice(1).toLowerCase().replace("_", " ")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {(
                    ["OPEN", "CONFIRMED", "FALSE_POSITIVE", "RESOLVED", "IGNORED"] as IssueStatus[]
                  ).map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.charAt(0) + value.slice(1).toLowerCase().replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue>{type === "all" ? "All types" : (ISSUE_TYPE_LABEL[type as IssueType] ?? "All types")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {Object.entries(ISSUE_TYPE_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={documentId} onValueChange={setDocumentId}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue>{documentId === "all" ? "All documents" : (data.documents.find((d) => d.id === documentId)?.filename ?? "All documents")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All documents</SelectItem>
                  {data.documents.map((doc) => (
                    <SelectItem key={doc.id} value={doc.id}>
                      {doc.filename}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={minConfidence} onValueChange={setMinConfidence}>
                <SelectTrigger className="col-span-2 h-8 text-[12px]">
                  <SelectValue>{minConfidence === "0" ? "Any confidence" : `${Math.round(Number(minConfidence) * 100)}% and above`}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Any confidence</SelectItem>
                  <SelectItem value="0.7">70% and above</SelectItem>
                  <SelectItem value="0.85">85% and above</SelectItem>
                  <SelectItem value="0.9">90% and above</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {filtered.map((issue) => {
              const docs = data.evidence
                .filter((e) => e.issueId === issue.id)
                .map((e) => data.documents.find((d) => d.id === e.documentId)?.filename)
                .filter(Boolean);
              return (
                <button
                  key={issue.id}
                  onClick={() => selectIssue(issue.id)}
                  className={cn(
                    "w-full px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                    selectedIssue?.id === issue.id && "bg-accent/70",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[13px] font-medium text-foreground">{issue.title}</span>
                    <SeverityPill severity={issue.severity} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Confidence value={issue.confidence} />
                    <StatusPill status={issue.status} />
                  </div>
                  <div className="mt-1 truncate text-[11.5px] text-muted-foreground">
                    {[...new Set(docs)].join(" · ")}
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="p-6 text-center text-[13px] text-muted-foreground">
                No issues match these filters.
              </div>
            )}
          </div>
        </div>

        {/* CENTER — document viewer */}
        <DocumentPane data={data} evidence={activeEvidence} />

        {/* RIGHT — issue detail */}
        <div className="min-h-0 overflow-y-auto bg-surface">
          {!selectedIssue ? (
            <div className="p-6 text-[13px] text-muted-foreground">Select an issue to review.</div>
          ) : (
            <div className="space-y-4 p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-foreground">
                    {selectedIssue.title}
                  </h2>
                  <SeverityPill severity={selectedIssue.severity} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <TypePill type={selectedIssue.issueType} />
                  <StatusPill status={selectedIssue.status} />
                  <Confidence value={selectedIssue.confidence} />
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                  {selectedIssue.description}
                </p>
                {entity && (
                  <p className="mt-1.5 text-[12px] text-muted-foreground">
                    Entity: <span className="text-foreground">{entity.canonicalName}</span>
                  </p>
                )}
              </div>

              <div>
                <div className="label-caps mb-2">Compared evidence</div>
                <div className="space-y-2">
                  {evidence.map((item, index) => {
                    const fact = data.facts.find((f) => f.id === item.factId);
                    const doc = data.documents.find((d) => d.id === item.documentId);
                    if (!fact || !doc) return null;
                    const key = semanticKey(fact);
                    const truth = data.sourcesOfTruth.find((s) => s.key === key);
                    const isTruth = truth?.factId === fact.id;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "rounded-md border p-3 transition-colors",
                          activeEvidence?.id === item.id
                            ? "border-primary/40 bg-accent/60"
                            : "border-border bg-surface hover:bg-muted/50",
                        )}
                      >
                        <button
                          className="w-full text-left"
                          onClick={() => setSelectedEvidenceId(item.id)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="label-caps">Source {String.fromCharCode(65 + index)}</span>
                            {isTruth && (
                              <span className="inline-flex items-center gap-1 rounded border border-success/30 bg-success-surface px-1.5 py-0.5 text-[11px] font-medium text-success">
                                <BadgeCheck className="size-3" /> Source of truth
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[12px] text-foreground">
                            <DocIcon type={doc.fileType} className="size-3.5" />
                            {doc.filename}
                            <span className="tabular text-muted-foreground">
                              {doc.fileType === "xlsx" ? item.sourceLocation : doc.fileType === "pptx" ? `diapo ${item.page}` : `p.${item.page}`}
                            </span>
                          </div>
                          <div className="tabular mt-1.5 text-[16px] font-semibold text-foreground">
                            {formatFactValue(fact)}
                          </div>
                          <div className="text-[11.5px] text-muted-foreground">
                            Raw: <span className="tabular">{fact.rawValue}</span>
                            {factScope(fact) ? ` · ${factScope(fact)}` : ""}
                          </div>
                          <p className="mt-1.5 line-clamp-3 border-l-2 border-border pl-2 text-[11.5px] italic text-muted-foreground">
                            “{item.sourceText}”
                          </p>
                        </button>
                        <div className="mt-2 flex items-center justify-between">
                          <Confidence value={fact.confidence} />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11.5px]"
                            onClick={() =>
                              isTruth
                                ? (clearSourceOfTruth(caseId, key),
                                  toast("Source of truth cleared"))
                                : (setSourceOfTruth(caseId, key, fact.id),
                                  toast.success(`${doc.filename} set as source of truth`))
                            }
                          >
                            {isTruth ? "Clear source of truth" : "Set as source of truth"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selectedIssue.difference && (
                  <div className="mt-2 rounded-md border border-border bg-muted/60 p-3">
                    <div className="label-caps">Difference</div>
                    <div className="tabular mt-1 flex items-baseline gap-3">
                      <span className="text-[16px] font-semibold text-foreground">
                        {selectedIssue.difference.absolute}
                      </span>
                      <span className="text-[13px] text-critical">
                        {selectedIssue.difference.relative}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <PageCaptures data={data} issue={selectedIssue} evidence={evidence} />

              <div>
                <div className="label-caps mb-2">Reviewer actions</div>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="default" onClick={() => act("CONFIRMED")}>
                    <Check className="size-3.5" /> Confirm issue
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => act("FALSE_POSITIVE")}>
                    <X className="size-3.5" /> False positive
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => act("RESOLVED")}>
                    <BadgeCheck className="size-3.5" /> Resolve
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => act("IGNORED")}>
                    <Ban className="size-3.5" /> Ignore
                  </Button>
                </div>
              </div>

              {selectedIssue.agentSuggestion && (
                <div className="rounded-md border border-border bg-muted/50 p-3">
                  <div className="flex items-center justify-between">
                    <div className="label-caps">Triage agent</div>
                    <span className="text-[11px] text-muted-foreground">
                      {selectedIssue.agentSuggestion.applied ? "Applied automatically" : "Suggestion"} ·{" "}
                      {Math.round(selectedIssue.agentSuggestion.confidence * 100)}%
                    </span>
                  </div>
                  <div className="mt-1 text-[12.5px] font-medium text-foreground">
                    {selectedIssue.agentSuggestion.decision === "CONFIRMED"
                      ? "Likely a real inconsistency"
                      : selectedIssue.agentSuggestion.decision === "FALSE_POSITIVE"
                        ? "Likely a false positive"
                        : "Needs human review"}
                  </div>
                  <p className="mt-1 text-[12px] text-muted-foreground">
                    {selectedIssue.agentSuggestion.rationale}
                  </p>
                </div>
              )}

              <div className="rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <div className="label-caps">AI investigation</div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    disabled={investigating}
                    onClick={investigate}
                  >
                    <Sparkles className="size-3.5" />
                    {investigating ? "Analysing…" : investigation ? "Re-run" : "Investigate"}
                  </Button>
                </div>
                {investigation ? (
                  <div className="mt-2">
                    <AiText text={investigation.text} />
                  </div>
                ) : (
                  <p className="mt-2 text-[12px] text-muted-foreground">
                    Explains why the values may conflict, whether period, scenario or scope could
                    account for the difference, and what to verify — always citing the extracted
                    evidence.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
