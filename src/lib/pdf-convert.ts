// Browser-only PDF -> DOCX / PPTX conversion. The file never leaves the device.

export type ConvertTarget = "docx" | "pptx";

interface TextBox {
  text: string;
  x: number; // PDF points from left
  y: number; // PDF points from top (top of the line)
  w: number;
  size: number; // font size in points
}

interface PdfPage {
  lines: string[];
  image: string; // PNG data URL (full page)
  background: string; // PNG data URL with text removed (graphics/photos only)
  boxes: TextBox[];
  width: number; // render px
  height: number;
  widthPt: number;
  heightPt: number;
}

interface RawItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

function groupBoxes(items: RawItem[], pageHeightPt: number): TextBox[] {
  const boxes: TextBox[] = [];
  let cur: TextBox | undefined;
  for (const it of items) {
    if (!it.str) continue;
    const size = Math.max(4, Math.abs(it.transform[3] ?? it.height) || it.height || 10);
    const x = it.transform[4] ?? 0;
    const top = pageHeightPt - (it.transform[5] ?? 0) - size;
    const sameLine =
      cur && Math.abs(cur.y - top) < size * 0.4 && x >= cur.x + cur.w - size && x - (cur.x + cur.w) < size * 2;
    if (cur && sameLine) {
      const gap = x - (cur.x + cur.w);
      cur.text += (gap > size * 0.15 && !cur.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str;
      cur.w = Math.max(cur.w, x + it.width - cur.x);
      cur.size = Math.max(cur.size, size);
    } else {
      if (cur && cur.text.trim()) boxes.push(cur);
      cur = { text: it.str, x, y: top, w: it.width, size };
    }
    if (it.hasEOL) {
      if (cur.text.trim()) boxes.push(cur);
      cur = undefined;
    }
  }
  if (cur && cur.text.trim()) boxes.push(cur);
  return boxes;
}

async function readPdf(file: File, onProgress?: (p: number) => void): Promise<PdfPage[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: PdfPage[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line.replace(/\s+/g, " ").trim());
        line = "";
      }
    }
    if (line.trim()) lines.push(line.replace(/\s+/g, " ").trim());
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1.5 });
    const render = async (withText: boolean) => {
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas indisponible");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (!withText) {
        // Suppress text drawing so only graphics/photos remain in the background.
        ctx.fillText = () => {};
        ctx.strokeText = () => {};
      }
      await page.render({ canvasContext: ctx, viewport }).promise;
      return canvas.toDataURL("image/png");
    };
    const items = content.items.filter((it) => "str" in it) as RawItem[];
    pages.push({
      lines,
      image: await render(true),
      background: await render(false),
      boxes: groupBoxes(items, base.height),
      width: viewport.width,
      height: viewport.height,
      widthPt: base.width,
      heightPt: base.height,
    });
    onProgress?.(p / pdf.numPages);
  }
  return pages;
}

/** Groups extracted lines into paragraphs (blank lines and sentence ends split). */
export function linesToParagraphs(lines: string[]): string[] {
  const out: string[] = [];
  let para = "";
  for (const l of lines) {
    if (!l) {
      if (para) out.push(para);
      para = "";
      continue;
    }
    para = para ? `${para} ${l}` : l;
    if (/[.:;!?]$/.test(l)) {
      out.push(para);
      para = "";
    }
  }
  if (para) out.push(para);
  return out;
}

function dataUrlBytes(dataUrl: string) {
  const bin = atob(dataUrl.split(",")[1] ?? "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function toDocx(pages: PdfPage[], includeImages: boolean): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, ImageRun, PageBreak } = await import("docx");
  const children: InstanceType<typeof Paragraph>[] = [];
  pages.forEach((page, i) => {
    if (i > 0) children.push(new Paragraph({ children: [new PageBreak()] }));
    if (includeImages) {
      const w = 600;
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: "png",
              data: dataUrlBytes(page.image),
              transformation: { width: w, height: Math.round((w * page.height) / page.width) },
              altText: { title: `Page ${i + 1}`, description: `Page ${i + 1}`, name: `page${i + 1}` },
            }),
          ],
        }),
      );
    }
    for (const text of linesToParagraphs(page.lines))
      children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun(text)] }));
  });
  const doc = new Document({
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [{ children }],
  });
  return Packer.toBlob(doc);
}

async function toPptx(pages: PdfPage[]): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  const first = pages[0];
  const W = first ? first.widthPt / 72 : 10;
  const H = first ? first.heightPt / 72 : 5.625;
  pptx.defineLayout({ name: "PDF", width: W, height: H });
  pptx.layout = "PDF";
  for (const page of pages) {
    const slide = pptx.addSlide();
    // Scale this page's coordinates to the slide (pages may differ in size).
    const sx = W / (page.widthPt / 72);
    const sy = H / (page.heightPt / 72);
    slide.addImage({ data: page.background, x: 0, y: 0, w: W, h: H });
    for (const b of page.boxes) {
      const size = b.size * Math.min(sx, sy);
      slide.addText(b.text, {
        x: (b.x / 72) * sx,
        y: (b.y / 72) * sy - size * 0.004,
        w: Math.min(W - (b.x / 72) * sx, (b.w / 72) * sx * 1.08 + 0.1),
        h: (size * 1.25) / 72,
        fontSize: Math.max(4, Math.round(size * 10) / 10),
        fontFace: "Arial",
        color: "000000",
        margin: 0,
        valign: "top",
        fit: "none",
        wrap: false,
      });
    }
    const notes = linesToParagraphs(page.lines).join("\n");
    if (notes) slide.addNotes(notes);
  }
  return (await pptx.write({ outputType: "blob" })) as Blob;
}

export async function convertPdf(
  file: File,
  target: ConvertTarget,
  options: { includeImages: boolean },
  onProgress?: (p: number) => void,
): Promise<{ blob: Blob; filename: string; pages: number }> {
  const pages = await readPdf(file, onProgress);
  const base = file.name.replace(/\.pdf$/i, "");
  const blob = target === "docx" ? await toDocx(pages, options.includeImages) : await toPptx(pages);
  return { blob, filename: `${base}.${target}`, pages: pages.length };
}
