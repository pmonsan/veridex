import type * as React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { extractFacts, type ExtractedFact } from "@/lib/ai.functions";
import { buildDemoCase } from "@/lib/demo-data";
import { parseDocument } from "@/lib/parsers";
import { fileTypeOf } from "@/lib/document-formats";
import { saveDocumentText } from "@/lib/document-chat/storage";
import { buildFacts, recheck } from "@/lib/pipeline";
import type {
  AiInvestigation,
  CaseData,
  Doc,
  DocumentStatus,
  IssueStatus,
} from "@/lib/types";
import type { Json } from "@/integrations/supabase/types";

export const DEMO_CASE_ID = "case-alpha";

/** Largest segment slice one extraction call may receive. */
const MAX_SEGMENTS_PER_CALL = 4000;


interface StoreValue {
  cases: CaseData[];
  loading: boolean;
  getCase: (caseId: string) => CaseData | undefined;
  createCase: (name: string, description: string) => string;
  deleteCase: (caseId: string) => void;
  uploadDocuments: (caseId: string, files: File[]) => void;
  removeDocument: (caseId: string, documentId: string) => void;
  setIssueStatus: (caseId: string, issueId: string, status: IssueStatus) => void;
  setSourceOfTruth: (caseId: string, key: string, factId: string) => void;
  clearSourceOfTruth: (caseId: string, key: string) => void;
  addInvestigation: (caseId: string, investigation: AiInvestigation) => void;
  /** Applies an arbitrary change to a case (used by agents); saved like any edit. */
  patchCase: (caseId: string, fn: (data: CaseData) => CaseData) => void;
}

// Keep a single context instance across hot reloads / duplicated module
// instances, otherwise pages can't find the provider and the screen blanks.
const CONTEXT_KEY = "__veridexCaseStoreContext";
const globalStore = globalThis as unknown as Record<string, React.Context<StoreValue | null>>;
const CaseStoreContext: React.Context<StoreValue | null> =
  globalStore[CONTEXT_KEY] ?? (globalStore[CONTEXT_KEY] = createContext<StoreValue | null>(null));

export function CaseStoreProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [cases, setCases] = useState<CaseData[]>(() => [buildDemoCase()]);
  const [loading, setLoading] = useState(true);
  const dirty = useRef(new Set<string>());
  const casesRef = useRef(cases);
  casesRef.current = cases;

  // Load the user's saved cases.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("cases")
        .select("data")
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (error) toast.error("Could not load your saved cases.");
      const saved = (data ?? []).map((row) => {
        const caseData = row.data as unknown as CaseData;
        // A previous session may have died mid-processing; those documents
        // will never finish, so surface them as errors instead of spinners.
        const documents = caseData.documents.map((d) =>
          d.status !== "READY" && d.status !== "ERROR"
            ? { ...d, status: "ERROR" as const, error: "Processing was interrupted. Remove and re-upload this file." }
            : d,
        );
        return { ...caseData, documents };
      });
      setCases((current) => {
        // Keep a case created in this tab that has not reached storage yet,
        // so reloading the page cannot make it disappear.
        const ids = new Set(saved.map((c) => c.case.id));
        const localOnly = current.filter(
          (c) => c.case.id !== DEMO_CASE_ID && !ids.has(c.case.id),
        );
        return [buildDemoCase(), ...saved, ...localOnly];
      });
      setLoading(false);

    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Writes the given cases to storage right away.
  const persist = useCallback(
    (entries: CaseData[]) => {
      const rows = entries
        .filter((entry) => entry.case.id !== DEMO_CASE_ID)
        .map((entry) => ({
          id: entry.case.id,
          user_id: userId,
          data: entry as unknown as Json,
          updated_at: new Date().toISOString(),
        }));
      if (!rows.length) return;
      void supabase
        .from("cases")
        .upsert(rows)
        .then(({ error }) => {
          if (error) toast.error("Changes could not be saved.");
        });
    },
    [userId],
  );

  // Persist changed cases (debounced). The demo case is a read-only sample.
  useEffect(() => {
    if (!dirty.current.size) return;
    const timer = setTimeout(() => {
      const ids = [...dirty.current];
      dirty.current.clear();
      persist(
        ids
          .map((id) => casesRef.current.find((c) => c.case.id === id))
          .filter((c): c is CaseData => Boolean(c)),
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [cases, persist]);


  const updateCase = useCallback((caseId: string, updater: (data: CaseData) => CaseData) => {
    if (caseId !== DEMO_CASE_ID) dirty.current.add(caseId);
    setCases((current) =>
      current.map((entry) =>
        entry.case.id === caseId
          ? (() => {
              const next = updater(entry);
              return { ...next, case: { ...next.case, updatedAt: new Date().toISOString() } };
            })()
          : entry,
      ),
    );
  }, []);

  const createCase = useCallback(
    (name: string, description: string) => {
      const id = `case-${crypto.randomUUID().slice(0, 8)}`;
      const timestamp = new Date().toISOString();
      const entry: CaseData = {
        case: {
          id,
          name,
          description,
          status: "READY",
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        documents: [],
        entities: [],
        facts: [],
        issues: [],
        evidence: [],
        sourcesOfTruth: [],
        investigations: [],
      };
      dirty.current.add(id);
      setCases((current) => [...current, entry]);
      // Save right away: reloading the brand-new case must find it in storage.
      persist([entry]);
      return id;
    },
    [persist],
  );


  const deleteCase = useCallback((caseId: string) => {
    if (caseId === DEMO_CASE_ID) return;
    setCases((current) => current.filter((c) => c.case.id !== caseId));
    void supabase.from("cases").delete().eq("id", caseId);
  }, []);

  const setDocStatus = useCallback(
    (caseId: string, docId: string, status: DocumentStatus, patch: Partial<Doc> = {}) => {
      updateCase(caseId, (data) => {
        const documents = data.documents.map((d) =>
          d.id === docId ? { ...d, ...patch, status } : d,
        );
        const busy = documents.find((d) => d.status !== "READY" && d.status !== "ERROR");
        return { ...data, documents, case: { ...data.case, status: busy?.status ?? "READY" } };
      });
    },
    [updateCase],
  );

  /** Real ingestion: parse in the browser, extract facts with AI on the server,
   *  normalize deterministically, then re-run the cross-check engine.
   *  Extraction runs batch by batch so a very large document is analyzed in
   *  full and the progress bar keeps moving instead of stalling. */
  const processFile = useCallback(
    async (caseId: string, doc: Doc, file: File) => {
      try {
        setDocStatus(caseId, doc.id, "PARSING");
        const parsed = await parseDocument(file);
        if (!parsed.segments.length) throw new Error("No readable text found in this file.");
        await saveDocumentText(caseId, doc.id, parsed.segments);
        setDocStatus(caseId, doc.id, "EXTRACTING", {
          pageCount: parsed.pageCount,
          progress: 0,
        });

        const current = casesRef.current.find((c) => c.case.id === caseId);
        const knownEntities = (current?.entities ?? []).map((e) => e.canonicalName);
        const segments = parsed.segments;
        const allFacts: ExtractedFact[] = [];
        let offset = 0;

        while (offset < segments.length) {
          const batch = segments.slice(offset, offset + MAX_SEGMENTS_PER_CALL);
          // Per-batch timeout: without it a stalled request would leave the
          // document stuck on "Extracting facts" with no error shown.
          const result = await Promise.race([
            extractFacts({ data: { filename: file.name, segments: batch, knownEntities } }),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error("Analysis timed out on one section. Try uploading again.")),
                240_000,
              ),
            ),
          ]);
          if (result.error) throw new Error(result.error);
          for (const f of result.facts) {
            allFacts.push({ ...f, segmentIndex: f.segmentIndex + offset });
          }
          // consumed is how many segments of this batch the server covered;
          // always advance so a malformed answer cannot loop forever.
          offset += Math.max(1, Math.min(result.consumed, batch.length));
          setDocStatus(caseId, doc.id, "EXTRACTING", {
            pageCount: parsed.pageCount,
            progress: Math.round((offset / segments.length) * 100),
          });
        }

        setDocStatus(caseId, doc.id, "NORMALIZING");
        updateCase(caseId, (data) => {
          const { facts, entities } = buildFacts(data, doc, allFacts, parsed.segments);
          return { ...data, entities, facts: [...data.facts, ...facts] };
        });

        setDocStatus(caseId, doc.id, "CROSS_CHECKING");
        updateCase(caseId, (data) => ({ ...data, ...recheck(data) }));
        setDocStatus(caseId, doc.id, "READY", { progress: 100 });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Processing failed.";
        setDocStatus(caseId, doc.id, "ERROR", { error: message });
        toast.error(`${file.name}: ${message}`);
      }
    },
    [setDocStatus, updateCase],
  );


  const queue = useRef<Promise<void>>(Promise.resolve());

  const uploadDocuments = useCallback(
    (caseId: string, files: File[]) => {
      if (caseId === DEMO_CASE_ID) {
        toast.error("The demo case is read-only. Create a case to upload your own documents.");
        return;
      }
      const created: Doc[] = files.map((file) => ({
        id: `doc-${crypto.randomUUID().slice(0, 8)}`,
        caseId,
        filename: file.name,
        fileType: fileTypeOf(file.name),
        status: "UPLOADING",
        pageCount: 0,
        createdAt: new Date().toISOString(),
      }));
      updateCase(caseId, (data) => ({
        ...data,
        case: { ...data.case, status: "UPLOADING" },
        documents: [...data.documents, ...created],
      }));
      // Process sequentially so entity resolution sees previously extracted entities.
      created.forEach((doc, i) => {
        const file = files[i];
        if (!file) return;
        queue.current = queue.current.then(() => processFile(caseId, doc, file));
      });
    },
    [processFile, updateCase],
  );

  const removeDocument = useCallback(
    (caseId: string, documentId: string) => {
      void supabase.from("document_chat_sources").delete().eq("case_id", caseId).eq("document_id", documentId).then(({error}) => {
        if (error) toast.error("Le texte documentaire n’a pas pu être supprimé.");
      });
      updateCase(caseId, (data) => {
        const next = {
          ...data,
          documents: data.documents.filter((d) => d.id !== documentId),
          facts: data.facts.filter((f) => f.documentId !== documentId),
        };
        return { ...next, ...recheck(next) };
      });
    },
    [updateCase],
  );

  const setIssueStatus = useCallback(
    (caseId: string, issueId: string, status: IssueStatus) => {
      updateCase(caseId, (data) => ({
        ...data,
        issues: data.issues.map((issue) => (issue.id === issueId ? { ...issue, status } : issue)),
      }));
    },
    [updateCase],
  );

  const setSourceOfTruth = useCallback(
    (caseId: string, key: string, factId: string) => {
      updateCase(caseId, (data) => ({
        ...data,
        sourcesOfTruth: [...data.sourcesOfTruth.filter((s) => s.key !== key), { key, factId }],
      }));
    },
    [updateCase],
  );

  const clearSourceOfTruth = useCallback(
    (caseId: string, key: string) => {
      updateCase(caseId, (data) => ({
        ...data,
        sourcesOfTruth: data.sourcesOfTruth.filter((s) => s.key !== key),
      }));
    },
    [updateCase],
  );

  const addInvestigation = useCallback(
    (caseId: string, investigation: AiInvestigation) => {
      updateCase(caseId, (data) => ({
        ...data,
        investigations: [
          ...data.investigations.filter((i) => i.issueId !== investigation.issueId),
          investigation,
        ],
      }));
    },
    [updateCase],
  );

  const value = useMemo<StoreValue>(
    () => ({
      cases,
      loading,
      getCase: (caseId) => cases.find((entry) => entry.case.id === caseId),
      createCase,
      deleteCase,
      uploadDocuments,
      removeDocument,
      setIssueStatus,
      setSourceOfTruth,
      clearSourceOfTruth,
      addInvestigation,
      patchCase: updateCase,
    }),
    [
      cases,
      loading,
      createCase,
      deleteCase,
      uploadDocuments,
      removeDocument,
      setIssueStatus,
      setSourceOfTruth,
      clearSourceOfTruth,
      addInvestigation,
      updateCase,
    ],
  );

  return <CaseStoreContext.Provider value={value}>{children}</CaseStoreContext.Provider>;
}

export function useCaseStore(): StoreValue {
  const context = useContext(CaseStoreContext);
  if (!context) throw new Error("useCaseStore must be used inside CaseStoreProvider");
  return context;
}
