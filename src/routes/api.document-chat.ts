import { createFileRoute } from "@tanstack/react-router";
import { handleDocumentChat } from "@/lib/document-chat/handler.server";
export const Route = createFileRoute("/api/document-chat")({
  server: { handlers: { POST: ({ request }) => handleDocumentChat(request) } },
});
