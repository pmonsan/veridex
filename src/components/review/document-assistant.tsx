import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { BookOpenCheck, Copy, Download, MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { CaseData } from "@/lib/types";
import type { ChatMetadata, ChatSource } from "@/lib/document-chat/context";
import { parseDocument } from "@/lib/parsers";
import { saveDocumentText } from "@/lib/document-chat/storage";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
import { Reasoning, ReasoningTrigger, ReasoningContent } from "@/components/ai-elements/reasoning";
import { Shimmer } from "@/components/ai-elements/shimmer";

type Thread = Database["public"]["Tables"]["document_chat_threads"]["Row"];
export function DocumentAssistant({ data, threadId }: { data: CaseData; threadId?: string }) {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [mode, setMode] = useState("single");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const [list, pref] = await Promise.all([
      supabase
        .from("document_chat_threads")
        .select("*")
        .eq("case_id", data.case.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("document_chat_preferences")
        .select("mode")
        .eq("case_id", data.case.id)
        .maybeSingle(),
    ]);
    if (list.error || pref.error) setError("Impossible de charger les conversations.");
    else {
      setThreads(list.data ?? []);
      setMode(pref.data?.mode ?? "single");
    }
    setLoading(false);
  }, [data.case.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const open = async (thread: Thread) => {
    await navigate({
      to: "/cases/$caseId/document-chat/$threadId",
      params: { caseId: data.case.id, threadId: thread.id },
    });
  };
  const create = async (kind: string) => {
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Connexion requise.");
      const existing = threads.find((t) => t.kind === "single");
      if (kind === "single" && existing) {
        await open(existing);
        return;
      }
      const { data: thread, error } = await supabase
        .from("document_chat_threads")
        .insert({
          case_id: data.case.id,
          user_id: user.id,
          kind,
          selected_documents: data.documents.filter((d) => d.status === "READY").map((d) => d.id),
        })
        .select()
        .single();
      if (error || !thread) throw new Error("Impossible de créer la conversation.");
      setThreads((current) => [thread, ...current]);
      await open(thread);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur.");
    } finally {
      setBusy(false);
    }
  };
  const changeMode = async (value: string) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase
      .from("document_chat_preferences")
      .upsert({ case_id: data.case.id, user_id: user.id, mode: value });
    if (error) {
      toast.error("Le choix n’a pas pu être enregistré.");
      return;
    }
    setMode(value);
    const target = threads.find((t) => t.kind === value);
    if (target) await open(target);
    else await create(value);
  };
  const active = threads.find((t) => t.id === threadId);
  return (
    <section className="mt-6 border-t border-border pt-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <BookOpenCheck className="size-5 text-primary" />
          Assistant documentaire
        </h2>
        <Tabs value={mode} onValueChange={(v) => void changeMode(v)}>
          <TabsList>
            <TabsTrigger value="single" disabled={busy}>
              Conversation unique
            </TabsTrigger>
            <TabsTrigger value="topic" disabled={busy}>
              Par sujet
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">Chargement des conversations…</p>
      ) : error ? (
        <p role="alert" className="text-critical">
          {error}
        </p>
      ) : (
        <div
          className={
            mode === "topic" ? "grid min-w-0 gap-4 lg:grid-cols-[210px_minmax(0,1fr)]" : "min-w-0"
          }
        >
          {mode === "topic" && (
            <aside className="space-y-2 border-r border-border pr-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void create("topic")}
                disabled={busy}
              >
                <Plus />
                Nouvelle conversation
              </Button>
              {threads
                .filter((t) => t.kind === "topic")
                .map((t) => (
                  <div key={t.id} className="flex min-w-0 items-center">
                    <Button
                      variant={active?.id === t.id ? "secondary" : "ghost"}
                      className="min-w-0 flex-1 justify-start"
                      onClick={() => void open(t)}
                    >
                      <span className="truncate">{t.title}</span>
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      title="Supprimer la conversation"
                      onClick={async () => {
                        if (!window.confirm("Supprimer cette conversation et son historique ?"))
                          return;
                        const { error } = await supabase
                          .from("document_chat_threads")
                          .delete()
                          .eq("id", t.id);
                        if (error) {
                          toast.error("Suppression impossible.");
                          return;
                        }
                        await refresh();
                        if (t.id === threadId)
                          await navigate({
                            to: "/cases/$caseId/documents",
                            params: { caseId: data.case.id },
                          });
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
            </aside>
          )}
          {active ? (
            <ChatWindow
              key={active.id}
              thread={active}
              data={data}
              onFinish={() => void refresh()}
            />
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-4 border border-border p-6 text-center">
              <BookOpenCheck className="size-9 text-primary" />
              <h3 className="font-medium">Questions sur {data.case.name}</h3>
              {threadId && (
                <p role="alert" className="text-critical">
                  Cette conversation n’existe pas ou ne vous appartient pas.
                </p>
              )}
              <Button
                disabled={busy || data.case.id === "case-alpha" || !data.documents.length}
                onClick={() => void create(mode)}
              >
                <MessageSquare />
                Ouvrir une conversation
              </Button>
              {data.case.id === "case-alpha" && (
                <p className="text-xs text-muted-foreground">
                  Créez un dossier pour enregistrer vos échanges.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ChatWindow({
  thread,
  data,
  onFinish,
}: {
  thread: Thread;
  data: CaseData;
  onFinish: () => void;
}) {
  const [input, setInput] = useState("");
  const [selected, setSelected] = useState<string[]>(
    (thread.selected_documents as string[]).filter((id) => data.documents.some((d) => d.id === id)),
  );
  const [source, setSource] = useState<ChatSource>();
  const [indexing, setIndexing] = useState(false);
  const [associateDoc, setAssociateDoc] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selection = useRef(selected);
  selection.current = selected;
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/document-chat",
        body: () => ({ threadId: thread.id, selectedDocuments: selection.current }),
        fetch: async (url, init) => {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          const headers = new Headers(init?.headers);
          if (session) headers.set("Authorization", `Bearer ${session.access_token}`);
          const response = await fetch(url, { ...init, headers });
          if (!response.ok) {
            const body = await response
              .json()
              .catch(() => ({ message: "Impossible de joindre l’assistant." }));
            throw new Error(body.message ?? "L’assistant est indisponible.");
          }
          return response;
        },
      }),
    [thread.id],
  );
  const { messages, sendMessage, status, stop, error } = useChat<UIMessage<ChatMetadata>>({
    id: thread.id,
    messages: thread.messages as unknown as UIMessage<ChatMetadata>[],
    transport,
    onFinish: () => {
      onFinish();
      textarea.current?.focus();
    },
    onError: (e) => toast.error(e.message),
  });
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    if (!busy && !source) textarea.current?.focus();
  }, [busy, source]);
  const send = async (text: string) => {
    if (!text.trim() || busy || !selected.length) return;
    setInput("");
    await sendMessage({ text });
    textarea.current?.focus();
  };
  const exportChat = () => {
    const text = messages
      .map(
        (m) =>
          `${m.role === "user" ? "Question" : "Veridex"}\n${m.parts
            .filter((p) => p.type === "text")
            .map((p) => p.text)
            .join(
              "\n",
            )}\n${m.metadata?.sources.map((s) => `[${s.id}] ${s.filename} — ${s.location}\n${s.text}`).join("\n") ?? ""}`,
      )
      .join("\n\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "veridex-conversation.txt";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="min-w-0 border border-border bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border p-3">
        <h3 className="min-w-0 truncate text-sm font-medium">{thread.title}</h3>
        <Button
          size="icon-sm"
          variant="ghost"
          title="Exporter la conversation"
          onClick={exportChat}
        >
          <Download />
        </Button>
      </div>
      <div className="flex flex-wrap gap-3 border-b border-border p-3">
        {data.documents.map((d) => (
          <label key={d.id} className="flex max-w-full items-center gap-2 text-xs">
            <Checkbox
              disabled={busy}
              checked={selected.includes(d.id)}
              onCheckedChange={(checked) =>
                setSelected((ids) => (checked ? [...ids, d.id] : ids.filter((id) => id !== d.id)))
              }
            />
            <span className="max-w-64 truncate" title={d.filename}>
              {d.filename}
            </span>
          </label>
        ))}
      </div>
      <details className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Texte des documents anciens</summary>
        <div className="flex flex-wrap gap-2 py-2">
          {data.documents.map((d) => (
            <Button
              key={d.id}
              size="sm"
              variant="outline"
              disabled={indexing || busy}
              onClick={() => {
                setAssociateDoc(d.id);
                fileInput.current?.click();
              }}
            >
              Réassocier {d.filename}
            </Button>
          ))}
        </div>
        <p>
          Les fichiers restent sur votre appareil ; seul le texte extrait est conservé dans votre
          compte. Word : repères par paragraphe, pages estimées. PowerPoint : diapositives et notes du présentateur. Les images ne sont pas transcrites.
        </p>
      </details>
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.xlsx,.xls,.csv,.docx,.doc,.ppt,.pptx"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const doc = data.documents.find((d) => d.id === associateDoc);
          if (file.name !== doc?.filename) {
            toast.error("Choisissez le fichier portant exactement le même nom.");
            return;
          }
          if (file.size > 1024 ** 3) {
            toast.error("Le fichier dépasse 1 Go.");
            return;
          }
          setIndexing(true);
          try {
            const parsed = await parseDocument(file);
            await saveDocumentText(data.case.id, associateDoc, parsed.segments);
            toast.success("Texte documentaire disponible.");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Lecture impossible.");
          } finally {
            setIndexing(false);
          }
        }}
      />
      <Conversation className="h-[480px]">
        <ConversationContent className="gap-6 p-4">
          {!messages.length && (
            <div className="space-y-4 py-6">
              <h4 className="text-sm font-medium">Que souhaitez-vous vérifier ?</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  "Résume les points clés des documents sélectionnés.",
                  "Compare les montants et signale les incohérences documentées.",
                  "Quelles échéances et obligations sont mentionnées ?",
                  "Quelles informations manquent pour conclure ?",
                ].map((q) => (
                  <Button
                    key={q}
                    variant="outline"
                    className="h-auto whitespace-normal justify-start py-3 text-left text-xs"
                    disabled={!selected.length}
                    onClick={() => void send(q)}
                  >
                    {q}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent
                className={m.role === "user" ? "bg-primary text-primary-foreground" : ""}
              >
                {m.parts.map((p, i) =>
                  p.type === "text" ? (
                    <MessageResponse key={i}>{p.text}</MessageResponse>
                  ) : p.type === "reasoning" ? (
                    <Reasoning key={i} defaultOpen={false} isStreaming={busy}>
                      <ReasoningTrigger>Analyse des sources</ReasoningTrigger>
                      <ReasoningContent>{p.text}</ReasoningContent>
                    </Reasoning>
                  ) : null,
                )}
                {m.role === "assistant" && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {m.metadata?.sources
                        .filter((s) =>
                          m.parts.some((p) => p.type === "text" && p.text.includes(`[${s.id}]`)),
                        )
                        .map((s) => (
                          <Button
                            key={s.id}
                            variant="outline"
                            size="sm"
                            className="h-auto max-w-full whitespace-normal text-left text-xs"
                            onClick={() => setSource(s)}
                          >
                            [{s.id}] {s.filename} · {s.location}
                          </Button>
                        ))}
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        title="Copier la réponse"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(
                              m.parts
                                .filter((p) => p.type === "text")
                                .map((p) => p.text)
                                .join("\n"),
                            )
                            .then(() => toast.success("Réponse copiée."))
                        }
                      >
                        <Copy />
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{m.metadata?.coverage}</p>
                  </div>
                )}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <Shimmer>Recherche dans les documents…</Shimmer>}
          {error && (
            <p role="alert" className="text-sm text-critical">
              {error.message}
            </p>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="border-t border-border p-3">
        <PromptInput onSubmit={({ text }) => send(text)}>
          <PromptInputTextarea
            ref={textarea}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Posez une question sur les documents sélectionnés…"
            autoFocus
          />
          <PromptInputFooter>
            <span className="text-xs text-muted-foreground">
              {selected.length} document(s) · réponses avec sources
            </span>
            <PromptInputSubmit
              status={status}
              onStop={() => void stop()}
              disabled={!busy && (!input.trim() || !selected.length || indexing)}
              aria-label={busy ? "Arrêter" : "Envoyer"}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
      <Dialog
        open={Boolean(source)}
        onOpenChange={(open) => {
          if (!open) setSource(undefined);
        }}
      >
        <DialogContent className="max-h-[80vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{source?.filename}</DialogTitle>
            <DialogDescription>
              {source?.location} · page {source?.page}
              {source?.basis === "fact" ? " · extrait de fait" : " · passage original"}
            </DialogDescription>
          </DialogHeader>
          <blockquote className="border-l-2 border-primary pl-4 text-sm leading-relaxed">
            {source?.text}
          </blockquote>
          <Button asChild variant="outline">
            <Link
              to="/cases/$caseId/review"
              params={{ caseId: data.case.id }}
              search={{ issue: undefined }}
            >
              Ouvrir la revue des anomalies
            </Link>
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
