import { useEffect, useRef, useState } from "react";
import { Camera, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  combineCaptures,
  getFileFor,
  rememberFile,
  renderEvidencePage,
  type PageCapture,
} from "@/lib/page-capture";
import type { CaseData, Evidence, Issue } from "@/lib/types";

function download(dataUrl: string, name: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  a.click();
}

export function PageCaptures({
  data,
  issue,
  evidence,
}: {
  data: CaseData;
  issue: Issue;
  evidence: Evidence[];
}) {
  const [captures, setCaptures] = useState<PageCapture[]>([]);
  const [combined, setCombined] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [needFiles, setNeedFiles] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingPdf = useRef<string[]>([]);

  useEffect(() => {
    setCaptures([]);
    setCombined(undefined);
    setNeedFiles(false);
  }, [issue.id]);

  const run = async () => {
    setBusy(true);
    try {
      const shots: PageCapture[] = [];
      for (const item of evidence) {
        const doc = data.documents.find((d) => d.id === item.documentId);
        if (!doc) continue;
        shots.push(await renderEvidencePage(doc, item));
      }
      setCaptures(shots);
      setCombined(shots.length > 1 ? await combineCaptures(shots, issue.title) : undefined);
      setNeedFiles(false);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message === "FILE_REQUIRED"
          ? "Sélectionnez le fichier PDF d'origine pour générer la capture."
          : "Capture impossible pour ce document.",
      );
    } finally {
      setBusy(false);
    }
  };

  const generate = () => {
    const missing = [...new Set(evidence.map((e) => e.documentId))].filter((id) => {
      const doc = data.documents.find((d) => d.id === id);
      return doc?.fileType === "pdf" && !getFileFor(id);
    });
    if (missing.length) {
      pendingPdf.current = missing;
      setNeedFiles(true);
      inputRef.current?.click();
      return;
    }
    void run();
  };

  const onFiles = (list: File[]) => {
    const key = (name: string) =>
      name.toLowerCase().replace(/\.pdf$/, "").replace(/\s*\(\d+\)$/, "").trim();
    const remaining = [...list];
    for (const id of pendingPdf.current) {
      const filename = data.documents.find((d) => d.id === id)?.filename ?? "";
      const idx = remaining.findIndex((f) => key(f.name) === key(filename));
      if (idx >= 0) rememberFile(id, remaining.splice(idx, 1)[0]!);
    }
    // One missing document and one unmatched file: accept it.
    const stillMissing = pendingPdf.current.filter((id) => !getFileFor(id));
    if (stillMissing.length === 1 && remaining.length === 1) {
      rememberFile(stillMissing[0]!, remaining[0]!);
    }
    if (pendingPdf.current.some((id) => !getFileFor(id))) {
      const names = pendingPdf.current
        .filter((id) => !getFileFor(id))
        .map((id) => data.documents.find((d) => d.id === id)?.filename)
        .join(", ");
      toast.error(`Fichier(s) PDF attendu(s) : ${names}`);
      return;
    }
    void run();
  };

  const hasReconstructed = captures.some((c) => c.reconstructed);
  const missingNames = pendingPdf.current
    .filter((id) => !getFileFor(id))
    .map((id) => data.documents.find((d) => d.id === id)?.filename)
    .filter(Boolean);

  return (
    <div className="rounded-md border border-border p-3">
      <div className="flex items-center justify-between">
        <div className="label-caps">Page captures</div>
        <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={generate}>
          <Camera className="size-3.5" />
          {busy ? "Rendering…" : captures.length ? "Regenerate" : "Generate"}
        </Button>
      </div>
      <p className="mt-1 text-[11.5px] text-muted-foreground">
        Rendered in your browser: PDF pages faithfully, other formats as a reconstructed view.
        Original files may be requested once per session and never leave your device.
      </p>
      {needFiles && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11.5px] text-critical">
            Select the original PDF to render its pages
            {missingNames.length ? ` : ${missingNames.join(", ")}` : "."}
          </p>
          <Button size="sm" className="h-7" onClick={() => inputRef.current?.click()}>
            Choose PDF file…
          </Button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf"
        className="hidden"
        onChange={(event) => {
          const files = event.target.files ? Array.from(event.target.files) : [];
          event.target.value = "";
          onFiles(files);
        }}
      />
      {captures.length > 0 && (
        <div className="mt-3 space-y-3">
          {combined && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => download(combined, "veridex-captures.png")}
            >
              <Download className="size-3.5" />
              Download side-by-side
            </Button>
          )}
          <div className={captures.length > 1 ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
            {captures.map((capture, index) => (
              <figure key={capture.documentId + index} className="space-y-1">
                <figcaption className="text-[11.5px] font-medium text-foreground">
                  Source {String.fromCharCode(65 + index)} · {capture.label}
                </figcaption>
                <img
                  src={capture.dataUrl}
                  alt={`Page capture of ${capture.label}`}
                  className="w-full rounded border border-border bg-white"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() =>
                    download(capture.dataUrl, `veridex-source-${String.fromCharCode(65 + index)}.png`)
                  }
                >
                  <Download className="size-3" />
                  Download
                </Button>
              </figure>
            ))}
          </div>
          {hasReconstructed && (
            <p className="text-[11px] text-muted-foreground">
              Reconstructed views are drawn from the extracted text; the original layout differs.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
