import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildIssueSummary } from "@/lib/issue-summary";
import { renderIssueSummary } from "@/lib/issue-summary-image";
import type { CaseData } from "@/lib/types";

export function IssueSummaryDialog({
  data,
  filteredIds,
}: {
  data: CaseData;
  filteredIds?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(0);
  const [image, setImage] = useState<string>();
  const [error, setError] = useState<string>();
  const ids = scope === "filtered" ? filteredIds : undefined;
  const summary = useMemo(() => buildIssueSummary(data, ids), [data, ids]);
  const currentPage = Math.min(page, summary.pages - 1);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | undefined;
    setImage(undefined);
    setError(undefined);
    async function generate() {
      try {
        await document.fonts.ready;
        if (cancelled) return;
        const canvas = renderIssueSummary(
          data,
          ids,
          currentPage,
          scope === "all" ? "Dossier complet" : "Sélection filtrée",
        );
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((result) => {
            if (result) resolve(result);
            else reject(new Error("Impossible de créer l’image PNG."));
          }, "image/png"),
        );
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      } catch (failure) {
        if (!cancelled)
          setError(failure instanceof Error ? failure.message : "La création de l’image a échoué.");
      }
    }
    void generate();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, data, ids, currentPage, scope]);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setPage(0);
          setOpen(true);
        }}
      >
        <ImageIcon className="size-4" /> Synthèse visuelle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[94dvh] w-[calc(100%-24px)] max-w-4xl flex-col gap-3 p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Synthèse visuelle des anomalies</DialogTitle>
            <DialogDescription>
              {data.case.name} · {summary.issues.length} anomalie(s) · {summary.pages} image(s)
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {filteredIds ? (
              <Select
                value={scope}
                onValueChange={(value) => {
                  setScope(value);
                  setPage(0);
                }}
              >
                <SelectTrigger className="w-48" aria-label="Périmètre de la synthèse">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Dossier complet</SelectItem>
                  <SelectItem value="filtered">Anomalies filtrées</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <span className="text-sm text-muted-foreground">Dossier complet</span>
            )}
            <div className="flex items-center gap-2">
              <Button
                size="icon"
                variant="outline"
                aria-label="Image précédente"
                title="Image précédente"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="tabular w-14 text-center text-xs">
                {currentPage + 1} / {summary.pages}
              </span>
              <Button
                size="icon"
                variant="outline"
                aria-label="Image suivante"
                title="Image suivante"
                disabled={currentPage + 1 === summary.pages}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto border border-border bg-muted p-2"
            aria-busy={!image && !error}
          >
            {image ? (
              <img
                src={image}
                alt={`Synthèse ${data.case.name} : page ${currentPage + 1}, gravités, statuts et preuves des anomalies`}
                className="mx-auto h-auto w-full"
                width={1600}
                height={2100}
              />
            ) : (
              <div
                className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"
                role="status"
              >
                {error ?? (
                  <>
                    <Loader2 className="size-5 animate-spin motion-reduce:animate-none" /> Création
                    de l’image…
                  </>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              PNG · 1 600 × 2 100 px · Sources abrégées
            </span>
            <Button
              disabled={!image}
              onClick={() => {
                if (!image) return;
                const link = document.createElement("a");
                link.href = image;
                link.download = `Veridex-${data.case.name.replace(/[^\p{L}\p{N}_-]/gu, "-")}-synthese-${currentPage + 1}.png`;
                link.click();
                toast.success("Image téléchargée");
              }}
            >
              <Download className="size-4" /> Télécharger cette image
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
