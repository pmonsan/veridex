import type { ContentBlock } from "document-schema.js";
import type { ParsedDocument, Segment } from "./parsers";

function blockSegments(blocks: readonly ContentBlock[], page: number, prefix: string): Segment[] {
  const segments: Segment[] = [];
  for (const [index, block] of blocks.entries()) {
    const location = `${prefix}, bloc ${index + 1}`;
    if (block.kind === "paragraph") {
      const text = block.runs
        .map((run) => run.text)
        .join("")
        .trim();
      if (text) segments.push({ page, location, text });
    } else if (block.kind === "table") {
      block.rows.forEach((row, r) =>
        row.cells.forEach((cell, c) => {
          segments.push(
            ...blockSegments(
              cell.blocks,
              page,
              `${location}, tableau ligne ${r + 1}, cellule ${c + 1}`,
            ),
          );
        }),
      );
    }
  }
  return segments;
}

export async function parseLegacyDoc(file: File): Promise<ParsedDocument> {
  const { readDocContent } = await import("doc-codec");
  const doc = readDocContent(new Uint8Array(await file.arrayBuffer()));
  if (doc.kind !== "wordprocessing")
    throw new Error("Le fichier ne contient pas un document Word.");
  const segments: Segment[] = [];
  let page = 1;
  let paragraphs = 0;
  doc.sections.forEach((section, sectionIndex) => {
    for (const [i, block] of section.blocks.entries()) {
      if (block.kind === "pageBreak") {
        page++;
        paragraphs = 0;
        continue;
      }
      if (block.kind === "paragraph" && (block.pageBreakBefore || paragraphs >= 25)) {
        page++;
        paragraphs = 0;
      }
      segments.push(
        ...blockSegments(
          [block],
          page,
          `Section ${sectionIndex + 1}, paragraphe ${i + 1} (page estimée)`,
        ),
      );
      paragraphs++;
    }
  });
  for (const story of doc.headerFooterStories)
    segments.push(
      ...blockSegments(
        story.blocks,
        1,
        `Section ${story.section + 1}, ${story.slot} (page estimée)`,
      ),
    );
  for (const [label, notes] of [
    ["Note de bas de page", doc.footnotes],
    ["Note de fin", doc.endnotes],
    ["Commentaire", doc.comments],
  ] as const) {
    for (const note of notes)
      if (note.text.trim())
        segments.push({
          page: 1,
          location: `${label} ${note.id} (page non déterminée)`,
          text: note.text,
        });
  }
  return { pageCount: page, segments };
}

export async function parseLegacyPpt(file: File): Promise<ParsedDocument> {
  const { readPptContent } = await import("ppt-codec");
  const { slides } = readPptContent(new Uint8Array(await file.arrayBuffer()));
  const segments: Segment[] = [];
  slides.forEach((slide, index) => {
    slide.shapes.forEach((shape, s) =>
      segments.push(
        ...blockSegments(shape.blocks, index + 1, `Diapositive ${index + 1}, zone ${s + 1}`),
      ),
    );
    if (slide.notes?.trim())
      segments.push({
        page: index + 1,
        location: `Diapositive ${index + 1}, notes du présentateur`,
        text: slide.notes,
      });
  });
  return { pageCount: slides.length, segments };
}

/** OOXML is parsed as inert XML, never as HTML; external relationships are not fetched. */
export async function parsePptx(file: File): Promise<ParsedDocument> {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) =>
      /\.xml$|\.rels$/.test(entry.name) && /^(ppt|\[Content_Types\])/.test(entry.name),
  });
  const xml = (path: string) => {
    const bytes = files[path];
    if (!bytes) throw new Error(`Partie PowerPoint manquante : ${path}`);
    const parsed = new DOMParser().parseFromString(strFromU8(bytes), "application/xml");
    if (parsed.getElementsByTagName("parsererror").length)
      throw new Error(`XML PowerPoint invalide : ${path}`);
    return parsed;
  };
  const elements = (doc: Document | Element, name: string) =>
    Array.from(doc.getElementsByTagNameNS("*", name));
  const normalize = (path: string) => {
    const out: string[] = [];
    for (const part of path.split("/")) {
      if (part === "..") out.pop();
      else if (part && part !== ".") out.push(part);
    }
    return out.join("/");
  };
  const relationships = (path: string) => {
    const slash = path.lastIndexOf("/");
    const base = path.slice(0, slash + 1);
    const relPath = `${base}_rels/${path.slice(slash + 1)}.rels`;
    if (!files[relPath]) return [];
    return elements(xml(relPath), "Relationship")
      .filter((r) => r.getAttribute("TargetMode") !== "External")
      .map((r) => ({
        id: r.getAttribute("Id"),
        type: r.getAttribute("Type") ?? "",
        path: normalize(
          (r.getAttribute("Target") ?? "").startsWith("/")
            ? (r.getAttribute("Target") ?? "")
            : base + r.getAttribute("Target"),
        ),
      }));
  };
  const presentation = xml("ppt/presentation.xml");
  const rels = relationships("ppt/presentation.xml");
  const slides = elements(presentation, "sldId").map((node) => {
    const id = node.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "id",
    );
    const rel = rels.find((r) => r.id === id);
    if (!rel) throw new Error("Référence de diapositive PowerPoint manquante.");
    return rel.path;
  });
  const segments: Segment[] = [];
  function extract(path: string, page: number, label: string, notes = false) {
    const part = xml(path);
    const paragraphs = elements(part, "p").filter((p) => p.namespaceURI?.includes("drawingml"));
    paragraphs.forEach((p, index) => {
      // Exclude slide-number/date/header placeholders in notes, not presenter notes.
      const shape = p.closest("sp") ?? p.parentElement?.parentElement?.parentElement;
      const placeholder = shape ? elements(shape, "ph")[0]?.getAttribute("type") : undefined;
      if (notes && placeholder && placeholder !== "body") return;
      const text = elements(p, "t")
        .map((t) => t.textContent ?? "")
        .join("")
        .trim();
      if (text) segments.push({ page, location: `${label}, paragraphe ${index + 1}`, text });
    });
  }
  slides.forEach((path, index) => {
    const page = index + 1;
    extract(path, page, `Diapositive ${page}`);
    for (const rel of relationships(path)) {
      if (rel.type.endsWith("/notesSlide"))
        extract(rel.path, page, `Diapositive ${page}, notes du présentateur`, true);
      if (rel.type.endsWith("/chart")) {
        const chart = xml(rel.path);
        const values = elements(chart, "v")
          .map((v) => v.textContent ?? "")
          .filter(Boolean);
        if (values.length)
          segments.push({
            page,
            location: `Diapositive ${page}, graphique ${rel.id}`,
            text: values.join(" | "),
          });
      }
    }
  });
  return { pageCount: slides.length, segments };
}
