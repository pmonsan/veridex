import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { Bot, Download, FileText, MessageSquareText, Printer, Settings, Sparkles, UserCog } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/review/app-shell";
import { AiText } from "@/components/review/ai-text";
import { CaseLoadingScreen } from "@/components/review/case-loading";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAgentSettings } from "@/lib/agent-settings";
import { autoAppliedStatus, factContext, issueContext } from "@/lib/agents";
import { runAgentTask, runTriage } from "@/lib/ai.functions";
import { useCaseStore } from "@/lib/case-store";
import type { AgentOutput, CaseData } from "@/lib/types";

export const Route = createFileRoute("/cases/$caseId/agents")({
  head: () => ({
    meta: [
      { title: "AI agents — Veridex" },
      { name: "description", content: "Run triage, report, question and specialist agents on a case, grounded in extracted evidence." },
      { property: "og:title", content: "AI agents — Veridex" },
      { property: "og:description", content: "Evidence-grounded AI agents for document cross-check review." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgentsPage,
});

function AgentsPage() {
  const { caseId } = Route.useParams();
  const { getCase, loading } = useCaseStore();
  const data = getCase(caseId);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();
  return <AgentsView data={data} />;
}

const DECISION_LABEL = {
  CONFIRMED: "Real inconsistency",
  FALSE_POSITIVE: "False positive",
  NEEDS_REVIEW: "Needs review",
} as const;

function Card({ icon: Icon, title, detail, children, action }: {
  icon: typeof Bot;
  title: string;
  detail: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel">
      <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div className="flex gap-2.5">
          <Icon className="mt-0.5 size-4 text-primary" aria-hidden />
          <div>
            <div className="text-[13px] font-semibold text-foreground">{title}</div>
            <div className="text-[12px] text-muted-foreground">{detail}</div>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">{action}</div>
      </div>
      {children && <div className="px-4 py-3">{children}</div>}
    </div>
  );
}

function AgentsView({ data }: { data: CaseData }) {
  const caseId = data.case.id;
  const { patchCase, setIssueStatus } = useCaseStore();
  const { settings, loading } = useAgentSettings();
  const [busy, setBusy] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const outputs = data.agentOutputs ?? [];

  const saveOutput = (output: Omit<AgentOutput, "id" | "createdAt">) =>
    patchCase(caseId, (d) => ({
      ...d,
      agentOutputs: [
        { ...output, id: crypto.randomUUID(), createdAt: new Date().toISOString() },
        ...(d.agentOutputs ?? []).filter((o) => !(o.kind !== "qa" && o.kind === output.kind && o.title === output.title)),
      ].slice(0, 40),
    }));

  const triage = async () => {
    const open = data.issues.filter((i) => i.status === "OPEN").slice(0, 80);
    if (!open.length) {
      toast.info("No open issues to triage.");
      return;
    }
    setBusy("triage");
    try {
      const result = await runTriage({
        data: {
          issues: open.map((issue) => ({ id: issue.id, context: issueContext(data, [issue]).slice(0, 6000) })),
          instructions: settings.triage.instructions,
        },
      });
      if (result.error) throw new Error(result.error);
      let applied = 0;
      const now = new Date().toISOString();
      patchCase(caseId, (d) => ({
        ...d,
        issues: d.issues.map((issue) => {
          const decision = result.decisions.find((x) => x.issueId === issue.id);
          if (!decision) return issue;
          const status = autoAppliedStatus(issue, decision.decision, decision.confidence, settings.triage);
          if (status) applied++;
          return {
            ...issue,
            status: status ?? issue.status,
            agentSuggestion: { ...decision, applied: Boolean(status), createdAt: now },
          };
        }),
      }));
      toast.success(
        settings.triage.mode === "auto"
          ? `Triage done: ${result.decisions.length} issues reviewed, decisions applied where confidence ≥ ${Math.round(settings.triage.autoThreshold * 100)}%.`
          : `Triage done: ${result.decisions.length} suggestions to review.`,
      );
      void applied;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Triage failed.");
    } finally {
      setBusy(null);
    }
  };

  const task = async (
    kind: AgentOutput["kind"],
    title: string,
    extra: { agentName?: string; focus?: string; instructions?: string; question?: string },
  ) => {
    setBusy(`${kind}:${title}`);
    try {
      const result = await runAgentTask({
        data: {
          kind,
          caseName: data.case.name,
          agentName: extra.agentName ?? "",
          focus: extra.focus ?? "",
          instructions: extra.instructions ?? "",
          question: extra.question ?? "",
          issues: issueContext(data).slice(0, 80_000),
          facts: factContext(data).slice(0, 120_000),
        },
      });
      if (result.error || !result.text) throw new Error(result.error ?? "Empty answer.");
      saveOutput({ kind, title, text: `${result.text}\n\n_Generated by AI from the case's issues and facts only._` });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The agent failed.");
    } finally {
      setBusy(null);
    }
  };

  const download = (output: AgentOutput) => {
    const blob = new Blob([output.text], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${data.case.name} - ${output.title}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const printOutput = (output: AgentOutput) => {
    const w = window.open("", "_blank");
    if (!w) return;
    const html = output.text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/^\*\*(.+)\*\*$/gm, "<h3>$1</h3>")
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/\n/g, "<br/>");
    w.document.write(
      `<html><head><title>${output.title}</title><style>body{font:13px/1.55 Georgia,serif;max-width:720px;margin:40px auto;color:#111}h3{font:600 12px sans-serif;text-transform:uppercase;letter-spacing:.06em;margin:18px 0 4px}</style></head><body><h1 style="font-size:20px">${data.case.name} — ${output.title}</h1>${html}</body></html>`,
    );
    w.document.close();
    w.print();
  };

  const suggestions = data.issues.filter((i) => i.agentSuggestion);
  const pending = suggestions.filter((i) => i.status === "OPEN" && i.agentSuggestion?.decision !== "NEEDS_REVIEW");
  const latest = (kind: AgentOutput["kind"], title?: string) =>
    outputs.find((o) => o.kind === kind && (!title || o.title === title));
  const report = latest("report");
  const answers = outputs.filter((o) => o.kind === "qa").slice(0, 5);

  return (
    <AppShell
      title="AI agents"
      subtitle={`${data.case.name} · agents only use this case's extracted evidence`}
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/settings">
            <Settings className="size-4" /> Configure agents
          </Link>
        </Button>
      }
    >
      <div className="grid max-w-4xl gap-4">
        {settings.triage.enabled && (
          <Card
            icon={Bot}
            title="Triage agent"
            detail={
              settings.triage.mode === "auto"
                ? `Autonomous: applies decisions on open issues when confidence ≥ ${Math.round(settings.triage.autoThreshold * 100)}%, suggests the rest.`
                : "Suggestions only: proposes a decision for each open issue, you validate."
            }
            action={
              <Button size="sm" disabled={busy !== null || loading} onClick={triage}>
                <Sparkles className="size-3.5" /> {busy === "triage" ? "Triaging…" : "Run triage"}
              </Button>
            }
          >
            {suggestions.length ? (
              <div className="divide-y divide-border">
                {pending.length > 1 && (
                  <div className="flex justify-end pb-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => {
                        pending.forEach((i) => {
                          const d = i.agentSuggestion?.decision;
                          if (d === "CONFIRMED" || d === "FALSE_POSITIVE") setIssueStatus(caseId, i.id, d);
                        });
                        toast.success(`${pending.length} suggestions accepted.`);
                      }}
                    >
                      Accept all {pending.length} suggestions
                    </Button>
                  </div>
                )}
                {suggestions.map((issue) => {
                  const s = issue.agentSuggestion!;
                  return (
                    <div key={issue.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <Link
                          to="/cases/$caseId/review"
                          params={{ caseId }}
                          search={{ issue: issue.id }}
                          className="text-[13px] font-medium text-foreground hover:underline"
                        >
                          {issue.title}
                        </Link>
                        <div className="text-[12px] text-muted-foreground">
                          <span className="font-medium text-foreground">{DECISION_LABEL[s.decision]}</span> ·{" "}
                          {Math.round(s.confidence * 100)}% · {s.rationale}
                        </div>
                      </div>
                      <div className="shrink-0 text-[11px] text-muted-foreground">
                        {s.applied ? (
                          "Applied"
                        ) : issue.status === "OPEN" && s.decision !== "NEEDS_REVIEW" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7"
                            onClick={() => setIssueStatus(caseId, issue.id, s.decision as "CONFIRMED" | "FALSE_POSITIVE")}
                          >
                            Accept
                          </Button>
                        ) : (
                          issue.status.toLowerCase().replace("_", " ")
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[12px] text-muted-foreground">No triage yet. Run it to sort out real inconsistencies from likely false positives.</p>
            )}
          </Card>
        )}

        {settings.qa.enabled && (
          <Card icon={MessageSquareText} title="Ask the case" detail="A precise question answered only from extracted facts, with citations.">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!question.trim()) return;
                void task("qa", question.trim(), { question: question.trim(), instructions: settings.qa.instructions });
                setQuestion("");
              }}
            >
              <Textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. Which purchase price do the documents support?"
                className="min-h-9 text-[13px]"
                rows={1}
              />
              <Button type="submit" size="sm" disabled={busy !== null || !question.trim()}>
                {busy?.startsWith("qa:") ? "Thinking…" : "Ask"}
              </Button>
            </form>
            {answers.map((a) => (
              <div key={a.id} className="mt-3 rounded-md border border-border p-3">
                <div className="mb-1 text-[12.5px] font-medium text-foreground">{a.title}</div>
                <AiText text={a.text} />
              </div>
            ))}
          </Card>
        )}

        {settings.report.enabled && (
          <Card
            icon={FileText}
            title="Review report"
            detail={`Summary of findings for: ${settings.report.audience || "the reviewer"}.`}
            action={
              <>
                {report && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => download(report)}>
                      <Download className="size-3.5" /> .md
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => printOutput(report)}>
                      <Printer className="size-3.5" /> PDF
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() =>
                    task("report", "Review report", {
                      agentName: "Report writer",
                      focus: `Audience: ${settings.report.audience}`,
                      instructions: settings.report.instructions,
                    })
                  }
                >
                  {busy === "report:Review report" ? "Writing…" : report ? "Regenerate" : "Generate"}
                </Button>
              </>
            }
          >
            {report ? <AiText text={report.text} /> : <p className="text-[12px] text-muted-foreground">No report yet.</p>}
          </Card>
        )}

        {settings.specialists
          .filter((s) => s.enabled)
          .map((agent) => {
            const out = latest("specialist", agent.name);
            return (
              <Card
                key={agent.id}
                icon={UserCog}
                title={agent.name}
                detail={agent.focus}
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() =>
                      task("specialist", agent.name, {
                        agentName: agent.name,
                        focus: agent.focus,
                        instructions: agent.instructions,
                      })
                    }
                  >
                    {busy === `specialist:${agent.name}` ? "Reviewing…" : out ? "Re-run" : "Run"}
                  </Button>
                }
              >
                {out && <AiText text={out.text} />}
              </Card>
            );
          })}
      </div>
    </AppShell>
  );
}
