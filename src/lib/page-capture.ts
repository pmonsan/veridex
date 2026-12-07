// Browser-only page captures for evidence. Renders the page of the original
// file (PDF: faithful render; other formats: reconstructed view) with the
// cited passage highlighted. Files stay on the device — nothing is uploaded.

import type { Doc, Evidence } from "./types";

export interface PageCapture {
  documentId: string;
  label: string;
  dataUrl: string;
  reconstructed: boolean;
}

// Original files are kept in memory for the current session only.
const fileCache = new Map<string, File>();

export function rememberFile(documentId: string, file: File) {
  fileCache.set(documentId, file);
}

export function getFileFor(documentId: string): File | undefined {
  return fileCache.get(documentId);
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

async function renderPdfPage(file: File, pageNumber: number, highlight: string): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await pdf.getPage(Math.min(Math.max(pageNumber, 1), pdf.numPages));
  const viewport = page.getViewport({ scale: 1.6 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;

  // Best-effort highlight of the cited passage on the page.
  const target = norm(highlight);
  if (target.length > 3) {
    try {
      const content = await page.getTextContent();
      const items = content.items.filter((it) => "str" in it) as PdfTextItem[];
      const parts = items.map((it, idx) => ({ idx, text: norm(it.str) })).filter((p) => p.text.length > 0);
      const combined = parts.map((p) => p.text).join(" ");
      // char index -> index into `parts`
      const spans: number[] = [];
      parts.forEach((p, i) => {
        for (const _ of p.text) spans.push(i);
        if (i < parts.length - 1) spans.push(i);
      });
      const at = combined.indexOf(target);
      if (at >= 0) {
        const hitParts = new Set(spans.slice(at, at + target.length));
        ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
        for (const partIndex of hitParts) {
          const item = items[parts[partIndex]?.idx ?? -1];
          if (!item) continue;
          const [vx, vy] = viewport.convertToViewportPoint(item.transform[4] ?? 0, item.transform[5] ?? 0);
          const scale = viewport.scale;
          ctx.fillRect(vx, vy - item.height * scale, item.width * scale, item.height * scale);
        }
      }
    } catch {
      // Highlight is decorative; rendering without it is acceptable.
    }
  }
  return canvas.toDataURL("image/png");
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function drawReconstructedCard(doc: Doc, evidence: Evidence): string {
  const W = 900;
  const H = 1100;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#d4d4d8";
  ctx.strokeRect(16, 16, W - 32, H - 32);

  // Header
  ctx.fillStyle = "#18181b";
  ctx.font = "600 20px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(doc.filename, 40, 64);
  ctx.fillStyle = "#71717a";
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(
    `${doc.fileType === "xlsx" ? "Sheet location" : doc.fileType === "pptx" ? "Slide" : "Page"}: ${evidence.sourceLocation} (p. ${evidence.page})`,
    40,
    90,
  );
  ctx.fillText("Reconstructed view — extracted text, original layout not preserved", 40, 112);
  ctx.strokeStyle = "#e4e4e7";
  ctx.beginPath();
  ctx.moveTo(40, 128);
  ctx.lineTo(W - 40, 128);
  ctx.stroke();

  // Cited passage, highlighted.
  const text = evidence.sourceText.trim() || "(no extracted text for this location)";
  ctx.font = "16px ui-sans-serif, system-ui, sans-serif";
  const lines = wrapText(ctx, text, W - 130);
  const lineHeight = 26;
  const boxTop = 170;
  const boxHeight = lines.length * lineHeight + 24;
  ctx.fillStyle = "rgba(250, 204, 21, 0.3)";
  ctx.fillRect(48, boxTop, W - 96, boxHeight);
  ctx.fillStyle = "#18181b";
  lines.forEach((lineText, i) => ctx.fillText(lineText, 60, boxTop + 22 + i * lineHeight));

  ctx.fillStyle = "#71717a";
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Generated by Veridex from the extracted evidence — never modified.", 40, H - 40);
  return canvas.toDataURL("image/png");
}

export async function renderEvidencePage(doc: Doc, evidence: Evidence): Promise<PageCapture> {
  const label = `${doc.filename} · ${evidence.sourceLocation} (p. ${evidence.page})`;
  if (doc.fileType === "pdf") {
    const file = fileCache.get(doc.id);
    if (!file) throw new Error("FILE_REQUIRED");
    return {
      documentId: doc.id,
      label,
      dataUrl: await renderPdfPage(file, evidence.page, evidence.sourceText),
      reconstructed: false,
    };
  }
  return {
    documentId: doc.id,
    label,
    dataUrl: drawReconstructedCard(doc, evidence),
    reconstructed: true,
  };
}

/** Combines captures side by side with Source A / Source B labels. */
export async function combineCaptures(captures: PageCapture[], title: string): Promise<string> {
  const images = await Promise.all(
    captures.map(
      (capture) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("Image load failed"));
          img.src = capture.dataUrl;
        }),
    ),
  );
  const margin = 32;
  const gap = 24;
  const labelHeight = 64;
  const headerHeight = 56;
  const targetHeight = Math.min(...images.map((img) => img.height), 1100);
  const scaled = images.map((img) => {
    const scale = targetHeight / img.height;
    return { img, width: img.width * scale, height: targetHeight };
  });
  const W = margin * 2 + gap * (scaled.length - 1) + scaled.reduce((sum, s) => sum + s.width, 0);
  const H = headerHeight + labelHeight + targetHeight + margin * 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#fafafa";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#18181b";
  ctx.font = "600 18px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(title.slice(0, 120), margin, 36);
  let x = margin;
  scaled.forEach((item, index) => {
    const capture = captures[index];
    if (!capture) return;
    ctx.fillStyle = "#18181b";
    ctx.font = "600 14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Source ${String.fromCharCode(65 + index)}`, x, headerHeight + 8);
    ctx.fillStyle = "#52525b";
    ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(capture.label.slice(0, 80), x, headerHeight + 28);
    ctx.drawImage(item.img, x, headerHeight + labelHeight - 8, item.width, item.height);
    x += item.width + gap;
  });
  return canvas.toDataURL("image/png");
}
