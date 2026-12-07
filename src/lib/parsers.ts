// Browser-side document parsers (DocumentParser). Each returns text segments
// with provenance (page + location) so every extracted fact can be traced back.

export interface Segment {
  page: number;
  location: string;
  text: string;
}

export interface ParsedDocument {
  pageCount: number;
  segments: Segment[];
}

async function parsePdf(file: File): Promise<ParsedDocument> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const segments: Segment[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let line = "";
    const lines: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      } else line += " ";
    }
    if (line.trim()) lines.push(line);
    // Group lines into paragraph-sized segments.
    let para = "";
    let n = 1;
    for (const l of lines) {
      const t = l.replace(/\s+/g, " ").trim();
      if (!t) {
        if (para) segments.push({ page: p, location: `Page ${p}, para ${n++}`, text: para });
        para = "";
        continue;
      }
      para = para ? `${para} ${t}` : t;
      if (para.length > 400 || /[.:;]$/.test(t)) {
        segments.push({ page: p, location: `Page ${p}, para ${n++}`, text: para });
        para = "";
      }
    }
    if (para) segments.push({ page: p, location: `Page ${p}, para ${n}`, text: para });
  }
  return { pageCount: pdf.numPages, segments };
}

async function parseSpreadsheet(file: File): Promise<ParsedDocument> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const segments: Segment[] = [];
  wb.SheetNames.forEach((name, sheetIndex) => {
    const sheet = wb.Sheets[name];
    if (!sheet?.["!ref"]) return;
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const header = (c: number) => {
      const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c })];
      return cell ? String(cell.v) : "";
    };
    const title = header(range.s.c);
    for (let r = range.s.r; r <= range.e.r; r++) {
      const labelCell = sheet[XLSX.utils.encode_cell({ r, c: range.s.c })];
      const label = labelCell ? String(labelCell.v) : "";
      for (let c = range.s.c + 1; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        if (!cell || cell.v === "" || cell.v == null) continue;
        const colHeader = r === range.s.r ? "" : header(c);
        // Find a nearby column header (e.g. FY2027) above the value.
        let periodHeader = "";
        for (let up = r - 1; up >= range.s.r; up--) {
          const h = sheet[XLSX.utils.encode_cell({ r: up, c })];
          if (h && typeof h.v === "string") {
            periodHeader = h.v;
            break;
          }
        }
        const value = cell.w ?? String(cell.v);
        const formula = cell.f ? ` (formula =${cell.f})` : "";
        segments.push({
          page: sheetIndex + 1,
          location: `${name}!${addr}`,
          text: `Sheet "${name}" [${title}] · row "${label}" · column "${periodHeader || colHeader}" = ${value}${formula}`,
        });
      }
    }
  });
  return { pageCount: wb.SheetNames.length, segments };
}

async function parseDocx(file: File): Promise<ParsedDocument> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const paras = value
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean);
  // Word has no fixed pages; estimate ~25 paragraphs per page.
  const segments = paras.map((text, i) => ({
    page: Math.floor(i / 25) + 1,
    location: `Paragraph ${i + 1}`,
    text,
  }));
  return { pageCount: Math.max(1, Math.ceil(paras.length / 25)), segments };
}

export async function parseDocument(file: File): Promise<ParsedDocument> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return parsePdf(file);
  if (ext === "xlsx" || ext === "xls" || ext === "csv") return parseSpreadsheet(file);
  if (ext === "docx") return parseDocx(file);
  if (ext === "doc" || ext === "ppt" || ext === "pptx") {
    const office = await import("./office-parsers");
    try {
      if (ext === "doc") return await office.parseLegacyDoc(file);
      if (ext === "ppt") return await office.parseLegacyPpt(file);
      return await office.parsePptx(file);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Lecture impossible";
      throw new Error(`Lecture ${ext.toUpperCase()} impossible : ${detail}. Vérifiez que le fichier est valide et non protégé par mot de passe.`);
    }
  }
  throw new Error(`Unsupported file type: .${ext ?? "?"}`);
}
