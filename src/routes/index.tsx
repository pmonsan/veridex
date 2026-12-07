import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, FileStack, Plus } from "lucide-react";
import { AppShell } from "@/components/review/app-shell";
import { SeverityPill } from "@/components/review/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCaseStore } from "@/lib/case-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cases — Veridex document cross-checking" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "All document cross-check cases, with open issues, document counts and processing status.",
      },
      { property: "og:title", content: "Cases — Veridex document cross-checking" },
      {
        property: "og:description",
        content: "Review every cross-check case and its outstanding inconsistencies.",
      },
    ],
  }),
  component: CasesPage,
});

function CasesPage() {
  const { cases, createCase } = useCaseStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <AppShell
      title="Cases"
      subtitle="Every set of documents cross-checked against each other"
      actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="size-4" /> New case
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New case</DialogTitle>
              <DialogDescription>
                A case groups documents that describe the same transaction, project or matter.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Input
                placeholder="Case name, e.g. Project Beta Due Diligence"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <Textarea
                placeholder="Short description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                disabled={!name.trim()}
                onClick={() => {
                  const id = createCase(name.trim(), description.trim());
                  setOpen(false);
                  setName("");
                  setDescription("");
                  navigate({ to: "/cases/$caseId/documents", params: { caseId: id } });
                }}
              >
                Create case
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      }
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cases.map((entry) => {
          const openIssues = entry.issues.filter((issue) => issue.status === "OPEN");
          const topSeverity = openIssues.find((i) => i.severity === "CRITICAL")
            ? "CRITICAL"
            : openIssues.find((i) => i.severity === "HIGH")
              ? "HIGH"
              : openIssues[0]?.severity;
          return (
            <Link
              key={entry.case.id}
              to="/cases/$caseId"
              params={{ caseId: entry.case.id }}
              className="panel block p-4 transition-colors hover:border-border-strong hover:bg-muted/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-foreground">{entry.case.name}</div>
                  <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">
                    {entry.case.description || "No description"}
                  </p>
                </div>
                {topSeverity && <SeverityPill severity={topSeverity} />}
              </div>
              <div className="mt-4 flex items-center gap-4 text-[12px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <FileStack className="size-3.5" /> {entry.documents.length} documents
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="size-3.5" /> {openIssues.length} open issues
                </span>
                <span className="tabular">{entry.facts.length} facts</span>
              </div>
            </Link>
          );
        })}
      </div>
    </AppShell>
  );
}
