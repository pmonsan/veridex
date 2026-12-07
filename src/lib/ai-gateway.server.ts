// Server-only helper for the Lovable AI Gateway (OpenAI Responses, streamed).
// The stream is consumed here and only the final text is returned.

const GATEWAY = "https://ai.gateway.lovable.dev/v1/responses";
export const DEFAULT_MODEL = "openai/gpt-6-astra";

export class AiGatewayError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function callResponses(opts: {
  instructions: string;
  input: string;
  schema?: { name: string; schema: Record<string, unknown> };
  effort?: "low" | "medium";
}): Promise<string> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new AiGatewayError(401, "AI is not configured for this project.");

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "fetch",
    },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      instructions: opts.instructions,
      input: opts.input,
      stream: true,
      store: false,
      reasoning: { effort: opts.effort ?? "low", summary: "auto" },
      include: ["reasoning.encrypted_content"],
      ...(opts.schema
        ? { text: { format: { type: "json_schema", strict: true, ...opts.schema } } }
        : {}),
    }),
  });

  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    console.error(`AI gateway failed [${res.status}]: ${body}`);
    let message = "The AI service returned an error.";
    try {
      const parsed = JSON.parse(body) as { message?: string; error?: { message?: string } };
      message = parsed.message ?? parsed.error?.message ?? message;
    } catch {
      /* keep default */
    }
    if (res.status === 402) message = "AI credits are exhausted. Add credits in Settings → Plans & credits.";
    if (res.status === 429) message = "The AI service is busy. Please try again in a moment.";
    throw new AiGatewayError(res.status, message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let refusal = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const evt = JSON.parse(payload) as {
            type?: string;
            delta?: string;
            error?: { message?: string };
            response?: { error?: { message?: string } };
          };
          if (evt.type === "response.output_text.delta" && evt.delta) text += evt.delta;
          if (evt.type === "response.refusal.delta" && evt.delta) refusal += evt.delta;
          if (evt.type === "error" || evt.type === "response.failed") {
            throw new AiGatewayError(
              500,
              evt.error?.message ?? evt.response?.error?.message ?? "The AI request failed.",
            );
          }
        } catch (error) {
          if (error instanceof AiGatewayError) throw error;
        }
      }
    }
  }
  if (!text && refusal) throw new AiGatewayError(400, `The AI declined: ${refusal}`);
  if (!text) throw new AiGatewayError(500, "The AI returned an empty answer.");
  return text;
}
