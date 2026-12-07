// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseDocument } from "./parsers";
import { isSupportedDocument, fileTypeOf, MAX_DOCUMENT_BYTES } from "./document-formats";

function fixture(ext: string) {
  const bytes = readFileSync(`${process.cwd()}/src/lib/test-fixtures/Atlas.${ext}`);
  const buffer = Uint8Array.from(bytes).buffer;
  return { name: `Atlas.${ext}`, arrayBuffer: async () => buffer } as File;
}
describe("Office format support", () => {
  it.each(["doc", "ppt", "pptx"])("accepts .%s with the right document family", (ext) => {
    expect(isSupportedDocument(`Atlas.${ext.toUpperCase()}`)).toBe(true);
    expect(fileTypeOf(`Atlas.${ext}`)).toBe(ext === "doc" ? "docx" : "pptx");
  });
  it("preserves the 1 GB acceptance boundary", () => {
    expect(MAX_DOCUMENT_BYTES).toBe(1073741824);
    expect(MAX_DOCUMENT_BYTES + 1 > MAX_DOCUMENT_BYTES).toBe(true);
  });
  it("reads actual binary Word text including the final paragraph and page-break provenance", async () => {
    const result = await parseDocument(fixture("doc"));
    expect(result.segments.map((s) => s.text).join(" ")).toContain("EUR 125,000,000");
    expect(result.segments.at(-1)?.text).toBe("La maintenance est à la charge du locataire.");
    expect(result.segments.at(-1)?.page).toBe(2);
  });
  it.each(["ppt", "pptx"])("reads .%s slide text, final slide and speaker notes", async (ext) => {
    const result = await parseDocument(fixture(ext));
    expect(result.pageCount).toBe(2);
    expect(result.segments.some((s) => s.page === 1 && s.text.includes("135,000,000"))).toBe(true);
    expect(result.segments.some((s) => s.page === 2 && s.text.includes("30 septembre 2026"))).toBe(
      true,
    );
    expect(
      result.segments.some(
        (s) =>
          s.location.includes("notes du présentateur") && s.text.includes("vérifier la source"),
      ),
    ).toBe(true);
  });
  it("follows PPTX presentation order rather than slide filenames and ignores external relationships", async () => {
    const xml =
      '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>FINAL SLIDE</a:t></a:r></a:p></p:sld>';
    const bytes = zipSync({
      "ppt/presentation.xml": strToU8(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="2" r:id="r2"/><p:sldId id="1" r:id="r1"/></p:sldIdLst></p:presentation>',
      ),
      "ppt/_rels/presentation.xml.rels": strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/><Relationship Id="external" TargetMode="External" Target="https://example.invalid"/></Relationships>',
      ),
      "ppt/slides/slide1.xml": strToU8(xml),
      "ppt/slides/slide2.xml": strToU8(xml.replace("FINAL SLIDE", "FIRST SLIDE")),
    });
    const result = await parseDocument({
      name: "reordered.pptx",
      arrayBuffer: async () => Uint8Array.from(bytes).buffer,
    } as File);
    expect(result.segments.map((s) => [s.page, s.text])).toEqual([
      [1, "FIRST SLIDE"],
      [2, "FINAL SLIDE"],
    ]);
  });
  it.each(["doc", "ppt", "pptx"])(
    "rejects corrupt .%s instead of returning false evidence",
    async (ext) => {
      await expect(
        parseDocument({ name: `bad.${ext}`, arrayBuffer: async () => new ArrayBuffer(10) } as File),
      ).rejects.toThrow("impossible");
    },
  );
});
