import { createFileRoute, notFound } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/review/app-shell";
import { DocIcon } from "@/components/review/badges";
import { CaseLoadingScreen } from "@/components/review/case-loading";
import { DocumentAssistant } from "@/components/review/document-assistant";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DEMO_CASE_ID, useCaseStore } from "@/lib/case-store";
import { cn } from "@/lib/utils";
import type { DocumentStatus } from "@/lib/types";
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, isSupportedDocument, documentPageUnit } from "@/lib/document-formats";

export const Route = createFileRoute("/cases/$caseId/documents")({
  head: () => ({
    meta: [
      { title: "Documents — Veridex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Upload PDF, Excel, Word and PowerPoint files to a case and follow parsing, extraction and cross-checking progress.",
      },
      { property: "og:title", content: "Documents — Veridex" },
      {
        property: "og:description",
        content: "Document ingestion and processing status for a cross-check case.",
      },
    ],
  }),
  component: DocumentsPage,
});

const STAGES: DocumentStatus[] = [
  "UPLOADING",
  "PARSING",
  "EXTRACTING",
  "NORMALIZING",
  "CROSS_CHECKING",
  "READY",
];

const STAGE_LABEL: Record<DocumentStatus, string> = {
  UPLOADING: "Uploading",
  PARSING: "Parsing",
  EXTRACTING: "Extracting facts",
  NORMALIZING: "Normalizing",
  CROSS_CHECKING: "Cross-checking",
  READY: "Ready",
  ERROR: "Error",
};

function DocumentsPage() {
  const { caseId } = Route.useParams();
  const { getCase, loading, uploadDocuments, removeDocument } = useCaseStore();
  const data = getCase(caseId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  if (loading && !data) return <CaseLoadingScreen />;
  if (!data) throw notFound();


  const handleFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const byType = Array.from(files).filter((f) => isSupportedDocument(f.name));
    if (byType.length < files.length) toast.error("Formats acceptés : PDF, XLSX, XLS, CSV, DOCX, DOC, PPT et PPTX.");
    const list = byType.filter((f) => f.size <= MAX_DOCUMENT_BYTES);
    const rejected = byType.filter((f) => f.size > MAX_DOCUMENT_BYTES);
    for (const f of rejected) {
      const sizeGb = (f.size / (1024 * 1024 * 1024)).toFixed(2);
      toast.error(`"${f.name}" (${sizeGb} GB) exceeds the 1 GB limit and was not added.`);
    }
    if (!list.length) return;
    uploadDocuments(caseId, list);
    if (caseId !== DEMO_CASE_ID)
      toast.success(`${list.length} document${list.length > 1 ? "s" : ""} queued for processing`);
  };

  return (
    <AppShell
      title="Documents"
      subtitle={`${data.documents.length} documents in ${data.case.name}`}
      actions={
        <Button size="sm" onClick={() => inputRef.current?.click()}>
          <UploadCloud className="size-4" /> Upload documents
        </Button>
      }
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={DOCUMENT_ACCEPT}
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          handleFiles(event.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "panel flex cursor-pointer flex-col items-center justify-center gap-2 border-dashed py-10 text-center transition-colors",
          dragging ? "border-primary bg-accent" : "hover:bg-muted/50",
        )}
      >
        <UploadCloud className="size-6 text-muted-foreground" aria-hidden />
        <div className="text-[13px] font-medium text-foreground">
          PDF · XLSX / XLS / CSV · DOCX / DOC · PPTX / PPT
        </div>
        <div className="text-[12px] text-muted-foreground">
          Each file is parsed, facts are extracted and normalized, then cross-checked against the
          rest of the case. Files up to 1 GB are accepted.
        </div>
      </div>

      <div className="panel mt-4">
        <div className="border-b border-border px-4 py-3">
          <div className="label-caps">Processing status</div>
        </div>
        <div className="divide-y divide-border">
          {data.documents.map((doc) => {
            const stageIndex = STAGES.indexOf(doc.status);
            const within =
              doc.status === "EXTRACTING"
                ? Math.min(1, Math.max(0, (doc.progress ?? 0) / 100))
                : 0;
            const progress =
              doc.status === "ERROR" || doc.status === "READY"
                ? 100
                : ((stageIndex + within) / STAGES.length) * 100;

            return (
              <div key={doc.id} className="grid grid-cols-[1fr_auto] gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <DocIcon type={doc.fileType} />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-foreground">
                      {doc.filename}
                    </div>
                    <div className="text-[12px] text-muted-foreground">
                      {doc.pageCount} {documentPageUnit(doc.fileType)} ·{" "}
                      {data.facts.filter((f) => f.documentId === doc.id).length} facts extracted
                      {doc.error && <span className="text-critical"> · {doc.error}</span>}
                      {caseId !== DEMO_CASE_ID && doc.status !== "UPLOADING" && (
                        <button
                          type="button"
                          className="ml-2 underline hover:text-foreground"
                          onClick={() => removeDocument(caseId, doc.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex w-56 flex-col justify-center gap-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span
                      className={cn(
                        doc.status === "READY" ? "text-success" : "text-foreground",
                        doc.status === "ERROR" && "text-critical",
                      )}
                    >
                      {STAGE_LABEL[doc.status]}
                    </span>
                    <span className="tabular text-muted-foreground">{Math.round(progress)}%</span>
                  </div>
                  <Progress value={progress} className="h-1.5" />
                </div>
              </div>
            );
          })}
          {data.documents.length === 0 && (
            <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">
              No documents uploaded yet.
            </div>
          )}
        </div>
      </div>
      <DocumentAssistant data={data} />
    </AppShell>
  );
}
