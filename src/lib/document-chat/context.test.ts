import { describe, expect, it } from "vitest";
import { buildDemoCase } from "@/lib/demo-data";
import { selectSources } from "./context";
describe("Document scope", () => {
  it("keeps source identifiers stable across follow-up questions", () => {
    const data = buildDemoCase();
    const doc = data.documents[0];
    if (!doc) throw new Error("Missing fixture");
    const first = selectSources(data, [], [doc.id], "purchase price");
    const second = selectSources(data, [], [doc.id], "completion date");
    const original = first.sources[0];
    if (!original) throw new Error("Missing source");
    expect(second.sources.find((s) => s.text === original.text)?.id).toBe(original.id);
  });
  it("excludes every unselected document", () => {
    const data = buildDemoCase();
    const doc = data.documents[0];
    if (!doc) throw new Error("Missing fixture");
    const result = selectSources(data, [], [doc.id], "purchase price");
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources.every((s) => s.documentId === doc.id)).toBe(true);
  });
  it("keeps exact page, location and passage from uploaded text", () => {
    const data = buildDemoCase();
    const doc = data.documents[0];
    if (!doc) throw new Error("Missing fixture");
    const result = selectSources(
      data,
      [
        {
          documentId: doc.id,
          segments: [{ page: 99, location: "Clause 12", text: "Original confidential passage." }],
        },
      ],
      [doc.id],
      "clause",
    );
    expect(result.sources[0]).toMatchObject({
      page: 99,
      location: "Clause 12",
      text: "Original confidential passage.",
      basis: "passage",
    });
  });
});
