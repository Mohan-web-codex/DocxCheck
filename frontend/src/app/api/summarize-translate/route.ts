export const runtime = "edge";

type SummaryMode = "short" | "medium" | "long" | "custom";

interface SummarizeTranslateRequest {
  pdfBase64?: string;
  rawText?: string;
  sourceLang: "auto" | string;
  targetLang: string;
  summaryMode: SummaryMode;
  customWordCount?: number;
  detailSliderLevel?: number;
}

function getTargetWordCount(
  mode: SummaryMode,
  customWordCount?: number
): string {
  switch (mode) {
    case "short":
      return "approximately 1000 words (concise executive digest)";
    case "medium":
      return "approximately 1200–1500 words";
    case "long":
      return "approximately 2000 words";
    case "custom":
      return customWordCount
        ? `exactly ${customWordCount} words`
        : "approximately 1200 words";
  }
}

export async function POST(req: Request) {
  try {
    const body: SummarizeTranslateRequest = await req.json().catch(() => ({
      sourceLang: "auto",
      targetLang: "English",
      summaryMode: "medium" as SummaryMode,
    }));

    const {
      pdfBase64,
      rawText,
      sourceLang = "auto",
      targetLang,
      summaryMode = "medium",
      customWordCount,
      detailSliderLevel,
    } = body;

    if (!pdfBase64 && !rawText) {
      return new Response(
        JSON.stringify({
          error: "At least one of pdfBase64 or rawText is required",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    if (!targetLang) {
      return new Response(
        JSON.stringify({ error: "targetLang is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: "GEMINI_API_KEY is not configured in environment",
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    // Build multimodal parts
    const parts: Array<Record<string, unknown>> = [];

    if (pdfBase64) {
      parts.push({
        inline_data: {
          mime_type: "application/pdf",
          data: pdfBase64,
        },
      });
    }

    const targetWords = getTargetWordCount(summaryMode, customWordCount);
    const detailNote =
      summaryMode === "custom" && detailSliderLevel
        ? ` Apply a detail level of ${detailSliderLevel}/5 where 1 is the most concise and 5 is the most exhaustive.`
        : "";

    const langDetectNote =
      sourceLang === "auto"
        ? "First, auto-detect the source language of the document."
        : `The source language is ${sourceLang}.`;

    parts.push({
      text:
        (rawText ? `[Document Text]\n${rawText}\n\n` : "") +
        `You are a professional multilingual document analyst for the DocXcheck system.\n\n` +
        `${langDetectNote}\n\n` +
        `Perform ALL of the following tasks:\n\n` +
        `1. SUMMARIZE the document in the ORIGINAL language targeting ${targetWords}.${detailNote} ` +
        `Format the summary in clean Markdown suitable for a live document editor (headings, bold, bullet points, numbered lists where appropriate).\n\n` +
        `2. TRANSLATE the full summary into ${targetLang}. Preserve all Markdown formatting, legal terms, ` +
        `technical jargon, and proper nouns accurately.\n\n` +
        `3. Extract KEY POINTS as a bulleted list of the most important takeaways.\n\n` +
        `4. Provide ANALYSIS METRICS: estimated reading time in minutes, the overall tone ` +
        `(e.g. formal, academic, conversational, legal), and a list of key entities mentioned ` +
        `(people, organizations, dates, locations).\n\n` +
        `Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):\n` +
        `{\n` +
        `  "detectedLanguage": "<string>",\n` +
        `  "summaryMarkdown": "<string — full summary in original language, Markdown formatted>",\n` +
        `  "translatedMarkdown": "<string — full summary translated into ${targetLang}, Markdown formatted>",\n` +
        `  "keyPoints": ["<string>", "..."],\n` +
        `  "analysisMetrics": {\n` +
        `    "readingTimeMin": <number>,\n` +
        `    "tone": "<string>",\n` +
        `    "keyEntities": ["<string>", "..."]\n` +
        `  }\n` +
        `}`,
    });

    // Send to Gemini 1.5 Flash with JSON output
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          response_mime_type: "application/json",
          temperature: 0.2,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errorText = await geminiRes.text();
      return new Response(
        JSON.stringify({ error: `Gemini API error: ${errorText}` }),
        {
          status: geminiRes.status,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const geminiData = await geminiRes.json();
    const rawOutput =
      geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

    let result;
    try {
      result = JSON.parse(rawOutput);
    } catch {
      result = {
        detectedLanguage: sourceLang === "auto" ? "unknown" : sourceLang,
        summaryMarkdown: rawOutput,
        translatedMarkdown: "",
        keyPoints: [],
        analysisMetrics: {
          readingTimeMin: 0,
          tone: "unknown",
          keyEntities: [],
        },
        rawResponse: rawOutput,
      };
    }

    return new Response(JSON.stringify(result), {
      headers: {
        "Content-Type": "application/json",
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

