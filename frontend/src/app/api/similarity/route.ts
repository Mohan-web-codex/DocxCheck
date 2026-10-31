export const runtime = "edge";

interface DocInput {
  name: string;
  pdfBase64?: string;
  rawText?: string;
}

type SimilarityMode = "1:1" | "1:N" | "N:1" | "ai-detect" | "web-source";

interface SimilarityRequest {
  sources: DocInput[];
  targets: DocInput[];
  mode: SimilarityMode;
}

export async function POST(req: Request) {
  try {
    const body: SimilarityRequest = await req.json().catch(() => ({
      sources: [],
      targets: [],
      mode: "1:1" as SimilarityMode,
    }));

    const { sources, targets, mode } = body;

    if (!sources?.length && !targets?.length) {
      return new Response(
        JSON.stringify({ error: "At least one source or target document is required" }),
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

    // Build multimodal parts for all documents
    const parts: Array<Record<string, unknown>> = [];

    const addDocParts = (docs: DocInput[], label: string) => {
      docs.forEach((doc, idx) => {
        if (doc.pdfBase64) {
          parts.push({
            inline_data: {
              mime_type: "application/pdf",
              data: doc.pdfBase64,
            },
          });
          parts.push({ text: `[${label} ${idx + 1}: "${doc.name}" — PDF uploaded above]` });
        } else if (doc.rawText) {
          parts.push({
            text: `[${label} ${idx + 1}: "${doc.name}"]\n${doc.rawText}`,
          });
        }
      });
    };

    addDocParts(sources, "SOURCE");
    addDocParts(targets, "TARGET");

    // Build mode-specific prompt
    let modeInstruction = "";
    switch (mode) {
      case "1:1":
        modeInstruction = "Compare the single source document against the single target document for content similarity.";
        break;
      case "1:N":
        modeInstruction = "Compare the single source document against ALL target documents for content similarity across the corpus.";
        break;
      case "N:1":
        modeInstruction = "Compare ALL source documents against the single target document.";
        break;
      case "ai-detect":
        modeInstruction =
          "Analyze ALL provided documents for signs of AI-generated content. Look for: uniform sentence structure, lack of personal voice, " +
          "overly polished transitions, absence of factual errors, generic hedging language, and statistical patterns typical of LLM output. " +
          "Also analyze any handwritten content visible in scanned PDFs using your multimodal vision capabilities — detect whether handwriting " +
          "is genuine human writing or digitally generated to mimic handwriting.";
        break;
      case "web-source":
        modeInstruction =
          "Analyze ALL provided documents and identify passages that appear to be directly copied or closely paraphrased from well-known " +
          "web sources, academic papers, Wikipedia articles, news outlets, or other publicly available content. For each match, suggest the " +
          "likely original web source.";
        break;
    }

    parts.push({
      text:
        `You are a forensic document similarity and authenticity analyzer for the DocXcheck system.\n\n` +
        `Analysis Mode: ${mode}\n` +
        `${modeInstruction}\n\n` +
        `IMPORTANT: If any PDF contains scanned handwritten content, use your vision capabilities to read and analyze the handwriting. ` +
        `Set handwritingDetected to true if handwritten content is found.\n\n` +
        `Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):\n` +
        `{\n` +
        `  "overallScore": <number 0-100>,\n` +
        `  "metrics": {\n` +
        `    "directMatchPct": <number 0-100>,\n` +
        `    "paraphrasedPct": <number 0-100>,\n` +
        `    "aiProbabilityPct": <number 0-100>,\n` +
        `    "originalPct": <number 0-100>,\n` +
        `    "handwritingDetected": <boolean>\n` +
        `  },\n` +
        `  "documentComparisons": [\n` +
        `    {\n` +
        `      "docName": "<string>",\n` +
        `      "similarityPct": <number 0-100>,\n` +
        `      "matchedSentences": [\n` +
        `        {\n` +
        `          "sourceText": "<string>",\n` +
        `          "targetText": "<string>",\n` +
        `          "matchType": "exact" | "paraphrase" | "ai",\n` +
        `          "likelyWebSource": "<string or null>"\n` +
        `        }\n` +
        `      ]\n` +
        `    }\n` +
        `  ]\n` +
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
          temperature: 0.1,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errorText = await geminiRes.text();
      return new Response(
        JSON.stringify({ error: `Gemini API error: ${errorText}` }),
        { status: geminiRes.status, headers: { "Content-Type": "application/json" } }
      );
    }

    const geminiData = await geminiRes.json();
    const rawText =
      geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

    // Parse and validate the response
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      result = {
        overallScore: 0,
        metrics: {
          directMatchPct: 0,
          paraphrasedPct: 0,
          aiProbabilityPct: 0,
          originalPct: 100,
          handwritingDetected: false,
        },
        documentComparisons: [],
        rawResponse: rawText,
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

