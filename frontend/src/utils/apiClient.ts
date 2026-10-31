const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export interface SummarizePayload {
  text: string;
}

export interface TranslatePayload {
  text: string;
  targetLang: string;
}

export interface ChatPayload {
  prompt: string;
  documentBase64?: string;
}

export const apiClient = {
  async summarize(text: string) {
    const res = await fetch(`${BACKEND_URL}/api/fast-tools/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },

  async translate(text: string, targetLang: string = 'Spanish') {
    const res = await fetch(`${BACKEND_URL}/api/fast-tools/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, targetLang }),
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },

  async indexDocument(docData: {
    docId: string;
    fileName: string;
    fileUrl: string;
    storagePath: string;
    pageCount: number;
    fileSizeBytes: number;
    textContent?: string;
  }) {
    const res = await fetch(`${BACKEND_URL}/api/vectors/index`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(docData),
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },

  async chatWithGemini(prompt: string, documentBase64?: string) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, documentBase64 }),
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },
};

