import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { Segment } from "@/lib/parsers";

export async function saveDocumentText(caseId: string, documentId: string, segments: Segment[]) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Connectez-vous pour enregistrer les sources.");
  const userId = user.id;
  // Wait for the case's immediate write before storing its text.
  const { data: existing, error: caseError } = await supabase
    .from("cases")
    .select("id")
    .eq("id", caseId)
    .single();
  if (caseError || !existing)
    throw new Error("Le dossier n’est pas encore enregistré. Réessayez dans un instant.");
  const { error: removeError } = await supabase
    .from("document_chat_sources")
    .delete()
    .eq("case_id", caseId)
    .eq("document_id", documentId);
  if (removeError) throw new Error("Impossible de mettre à jour les sources.");
  let chunk: Segment[] = [];
  let chars = 0;
  let index = 0;
  async function flush() {
    if (!chunk.length) return;
    const { error } = await supabase.from("document_chat_sources").insert({
      user_id: userId,
      case_id: caseId,
      document_id: documentId,
      chunk_index: index++,
      segments: chunk as unknown as Json,
    });
    if (error) throw new Error("Impossible d’enregistrer le texte documentaire.");
    chunk = [];
    chars = 0;
  }
  for (const segment of segments) {
    if (chars + segment.text.length > 100000) await flush();
    chunk.push(segment);
    chars += segment.text.length;
  }
  await flush();
}
