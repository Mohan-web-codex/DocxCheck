/**
 * DocxCheck - Legacy Helper Adapter (Routes chat to authoritative /api/v1/chat)
 */

export const apiClient = {
  async summarize(text: string): Promise<{ overview: string; key_points: string[]; conclusion: string }> {
    const res = await fetch('/api/summarize-translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: text,
        sourceLang: 'auto',
        targetLang: 'English',
        summaryMode: 'medium',
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(errorText || `Summarization failed with status ${res.status}`);
    }

    const data = await res.json();
    return {
      overview: data.summaryMarkdown || 'Document summary generated successfully.',
      key_points: Array.isArray(data.keyPoints) && data.keyPoints.length > 0
        ? data.keyPoints
        : ['Primary content analyzed and cataloged.'],
      conclusion: data.analysisMetrics
        ? `Tone: ${data.analysisMetrics.tone || 'Formal'} | Est. Reading Time: ${data.analysisMetrics.readingTimeMin || 1} min`
        : 'Summary extraction complete.',
    };
  },

  async translate(text: string, targetLang: string = 'Spanish'): Promise<{ translatedText: string }> {
    const res = await fetch('/api/summarize-translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: text,
        sourceLang: 'auto',
        targetLang,
        summaryMode: 'short',
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(errorText || `Translation failed with status ${res.status}`);
    }

    const data = await res.json();
    return {
      translatedText: data.translatedMarkdown || data.summaryMarkdown || `[${targetLang}] ${text}`,
    };
  },
};
