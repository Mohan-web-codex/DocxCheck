export const runtime = "edge";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { pdfBase64, rawText, message } = body as {
      pdfBase64?: string;
      rawText?: string;
      message?: string;
    };

    // 1. Input validation — require message + at least one document source
    if (!message) {
      return new Response(
        JSON.stringify({ error: "message is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    if (!pdfBase64 && !rawText) {
      return new Response(
        JSON.stringify({ error: "At least one of pdfBase64 or rawText is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "GEMINI_API_KEY is not configured in environment" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    // 2. Build Gemini multimodal parts
    const parts: Array<Record<string, unknown>> = [];

    if (pdfBase64) {
      parts.push({
        inline_data: {
          mime_type: "application/pdf",
          data: pdfBase64,
        },
      });
    }

    let contextPrefix = "";
    if (rawText) {
      contextPrefix = `[Pasted Document Text]\n${rawText}\n\n`;
    }

    parts.push({
      text:
        contextPrefix +
        "You are the DocXcheck AI document assistant. Answer the user's question accurately " +
        "using ONLY the provided document content. When citing information, always mention the " +
        "specific page number, paragraph, or section where it appears. If you cannot find the " +
        "answer in the document, state that clearly.\n\nQuestion: " +
        message,
    });

    // 3. Streaming SSE request to Gemini 1.5 Flash
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:streamGenerateContent?alt=sse&key=${apiKey}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts }] }),
    });

    if (!geminiRes.ok) {
      const errorText = await geminiRes.text();
      return new Response(
        JSON.stringify({ error: `Gemini API error: ${errorText}` }),
        { status: geminiRes.status, headers: { "Content-Type": "application/json" } }
      );
    }

    const geminiStream = geminiRes.body;
    if (!geminiStream) {
      return new Response(
        JSON.stringify({ error: "No response stream received from Gemini API" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    // 4. Transform SSE → plain text stream
    const reader = geminiStream.getReader();
    const decoder = new TextDecoder("utf-8");
    const encoder = new TextEncoder();
    let buffer = "";

    const transformedStream = new ReadableStream({
      async pull(controller) {
        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            if (buffer.trim()) {
              for (const line of buffer.split("\n")) {
                const trimmed = line.trim();
                if (trimmed.startsWith("data: ")) {
                  const jsonStr = trimmed.slice(6).trim();
                  if (jsonStr && jsonStr !== "[DONE]") {
                    try {
                      const parsed = JSON.parse(jsonStr);
                      const textParts = parsed.candidates?.[0]?.content?.parts;
                      if (Array.isArray(textParts)) {
                        for (const p of textParts) {
                          if (p.text) controller.enqueue(encoder.encode(p.text));
                        }
                      }
                    } catch { /* ignore partial JSON */ }
                  }
                }
              }
            }
            controller.close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          let emitted = false;
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith("data: ")) {
              const jsonStr = trimmed.slice(6).trim();
              if (jsonStr && jsonStr !== "[DONE]") {
                try {
                  const parsed = JSON.parse(jsonStr);
                  const textParts = parsed.candidates?.[0]?.content?.parts;
                  if (Array.isArray(textParts)) {
                    for (const p of textParts) {
                      if (p.text) {
                        controller.enqueue(encoder.encode(p.text));
                        emitted = true;
                      }
                    }
                  }
                } catch { /* partial, keep buffering */ }
              }
            }
          }
          if (emitted) return;
        }
      },
      cancel() {
        reader.cancel();
      },
    });

    return new Response(transformedStream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal Edge error";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
