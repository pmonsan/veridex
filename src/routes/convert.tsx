import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/review/app-shell";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { convertPdf, type ConvertTarget } from "@/lib/pdf-convert";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/convert")({
  head: () => ({
    meta: [
      { title: "Conversion PDF — Veridex" },
      { name: "description", content: "Convertir un PDF en Word (DOCX) ou PowerPoint (PPTX) dans le navigateur." },
      { property: "og:title", content: "Conversion PDF — Veridex" },
      { property: "og:description", content: "PDF vers DOCX ou PPTX, sans envoi du fichier." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConvertPage,
});

function ConvertPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [target, setTarget] = useState<ConvertTarget>("docx");
  const [includeImages, setIncludeImages] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [result, setResult] = useState<{ blob: Blob; filename: string; pages: number }>();

  const run = async () => {
    if (!file) return;
    setResult(undefined);
    setProgress(0);
    try {
      setResult(await convertPdf(file, target, { includeImages }, (p) => setProgress(p * 100)));
    } catch (e) {
      toast.error(`Conversion impossible : ${e instanceof Error ? e.message : "erreur"}`);
    } finally {
      setProgress(undefined);
    }
  };

  const download = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  const option = (value: ConvertTarget, title: string, detail: string) => (
    <button
      type="button"
      onClick={() => {
        setTarget(value);
        setResult(undefined);
      }}
      className={cn(
        "panel flex-1 p-3 text-left",
        target === value ? "border-primary bg-accent" : "hover:bg-muted/50",
      )}
    >
      <div className="text-[13px] font-medium text-foreground">{title}</div>
      <div className="text-[12px] text-muted-foreground">{detail}</div>
    </button>
  );

  return (
    <AppShell title="Conversion PDF" subtitle="PDF vers Word ou PowerPoint, dans votre navigateur">
      <div className="max-w-2xl space-y-4">
        <input
          ref={inputRef}
          type="file"
          accept=".pdf"
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setResult(undefined);
            e.target.value = "";
          }}
        />
        <div
          onClick={() => inputRef.current?.click()}
          className="panel flex cursor-pointer flex-col items-center gap-2 border-dashed py-8 text-center hover:bg-muted/50"
        >
          <FileUp className="size-6 text-muted-foreground" aria-hidden />
          <div className="text-[13px] font-medium text-foreground">
            {file ? file.name : "Choisir un fichier PDF"}
          </div>
          <div className="text-[12px] text-muted-foreground">
            Le fichier reste sur votre ordinateur ; rien n'est envoyé en ligne.
          </div>
        </div>

        <div className="flex gap-3">
          {option("docx", "Word (.docx)", "Texte modifiable, une page PDF par page Word.")}
          {option("pptx", "PowerPoint (.pptx)", "Diapositives modifiables : texte en zones éditables, visuels en fond.")}
        </div>

        {target === "docx" && (
          <label className="flex items-center gap-2 text-[13px] text-foreground">
            <input
              type="checkbox"
              checked={includeImages}
              onChange={(e) => setIncludeImages(e.target.checked)}
            />
            Inclure aussi l'image de chaque page (fidèle à la mise en page)
          </label>
        )}

        <div className="flex items-center gap-3">
          <Button disabled={!file || progress !== undefined} onClick={() => void run()}>
            Convertir
          </Button>
          {result && (
            <Button variant="outline" onClick={download}>
              <Download className="size-4" /> Télécharger {result.filename}
            </Button>
          )}
        </div>
        {progress !== undefined && <Progress value={progress} className="h-1.5" />}
        {result && (
          <p className="text-[12px] text-muted-foreground">
            {result.pages} page(s) converties. Les PDF scannés sans texte n'auront pas de texte
            modifiable.
          </p>
        )}
      </div>
    </AppShell>
  );
}
