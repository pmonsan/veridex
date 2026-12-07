<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Issue recap images are rendered deterministically in the browser from a read-only case snapshot, paginated without dropping issues; no generative model alters evidence, counts or reviewer decisions.
- Documents are parsed in the browser (src/lib/parsers.ts) and only text segments with page/location go to the server — keeps files off the server and provenance exact.
- Legacy Office text uses dynamically imported doc-codec/ppt-codec; PPTX uses inert OOXML with presentation-order slide references and presenter notes. Format acceptance is centralized; presentation provenance uses slide numbers, while Word page numbers remain estimates.
- AI calls live only in src/lib/ai.functions.ts (auth-protected server functions) via src/lib/ai-gateway.server.ts — the AI provider stays swappable and the key server-side.
- Streaming document chat is the exception: its authenticated HTTP handler and request-local SDK provider live in src/lib/document-chat/*.server.ts; private account threads and chunked extracted text are separate owner-scoped records to avoid expanding case JSON.
- Document chat retrieves bounded, ranked passages with exact page/location provenance and explicitly distinguishes old fact-only coverage from full extracted-text retrieval; it never uploads original files.
- AI extracts raw values only; normalization, entity/metric canonicalization and all comparisons are deterministic in src/lib/pipeline.ts and src/lib/engine — no LLM arithmetic.
- Each case is persisted as one JSON document per row in the `cases` table (RLS by user_id); the demo case is built in code and never saved.
- Case pages render src/components/review/case-loading.tsx while the store is still loading and only then declare a case missing — a direct link or reload otherwise looks like a 404.
- Fact extraction is called in bounded batches (src/lib/case-store.tsx loops, src/lib/ai.functions.ts reports how many segments one call covered) so a large file is analyzed in full inside the invocation time limit.
- A newly created case is written to storage immediately, not only by the debounced save, so reloading it cannot lose it.

- Agents (triage, deep investigation, report, Q&A, user-defined specialists) are configured per user in the `agent_settings` table; src/lib/agents.ts holds the deterministic rules (autonomy threshold, fact/issue context) and only src/lib/ai.functions.ts calls the model — agents may suggest or apply issue statuses but never override a reviewer's decision.
- PDF to DOCX/PPTX conversion (src/lib/pdf-convert.ts, /convert) runs entirely in the browser — consistent with keeping original files on the device.
