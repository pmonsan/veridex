import type { Segment } from "@/lib/parsers";
import type { CaseData } from "@/lib/types";

export interface ChatSource extends Segment {
  id: string;
  documentId: string;
  filename: string;
  basis: "passage" | "fact";
}
export type ChatMetadata = { sources: ChatSource[]; coverage: string };
export function selectSources(
  data: CaseData,
  retained: { documentId: string; segments: Segment[] }[],
  selected: string[],
  question: string,
): ChatMetadata {
  const allowed = new Set(selected);
  const terms = [
    ...new Set(
      question
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z0-9]{3,}/g) ?? [],
    ),
  ];
  const candidates: Omit<ChatSource, "id">[] = [];
  for (const doc of data.documents.filter((d) => allowed.has(d.id))) {
    const rows = retained.filter((r) => r.documentId === doc.id);
    if (rows.length)
      for (const row of rows)
        for (const segment of row.segments)
          candidates.push({
            ...segment,
            documentId: doc.id,
            filename: doc.filename,
            basis: "passage",
          });
    else
      for (const fact of data.facts.filter((f) => f.documentId === doc.id))
        candidates.push({
          page: fact.sourcePage,
          location: fact.sourceLocation,
          text: `${fact.attribute}: ${fact.rawValue}; ${fact.period ?? ""}. ${fact.sourceText}`,
          documentId: doc.id,
          filename: doc.filename,
          basis: "fact",
        });
  }
  const ranked = candidates
    .map((source, index) => {
      const text = `${source.filename} ${source.text}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return {
        source,
        index,
        score: terms.reduce((score, term) => score + (text.includes(term) ? 1 : 0), 0),
      };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  // Reserve one passage per selected document, then fill with relevant passages.
  const picked = new Map<number, Omit<ChatSource, "id">>();
  for (const id of selected) {
    const first = ranked.find((r) => r.source.documentId === id);
    if (first) picked.set(first.index, first.source);
  }
  for (const item of ranked) {
    if (picked.size >= 32) break;
    picked.set(item.index, item.source);
  }
  let chars = 0;
  const sources: ChatSource[] = [];
  for (const source of picked.values()) {
    if (chars + source.text.length > 60000) continue;
    const identity = `${source.documentId}|${source.page}|${source.location}|${source.text}`;
    let hash = 2166136261;
    for (const char of identity) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    sources.push({ ...source, id: `S${(hash >>> 0).toString(16)}` });
    chars += source.text.length;
  }
  const factsOnly = sources.some((s) => s.basis === "fact");
  return {
    sources,
    coverage: `${sources.length} passages retenus sur ${candidates.length}. ${factsOnly ? "Certains documents anciens ne disposent que des faits extraits : réassocier le fichier pour interroger son texte complet." : "Recherche dans le texte extrait ; la réponse porte sur les passages sélectionnés, pas sur une relecture exhaustive."}`,
  };
}
