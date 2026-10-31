'use client';

import React, { useState } from 'react';
import { Send, Sparkles, Languages, FileText, Bot, Loader2, RefreshCw } from 'lucide-react';
import { apiClient } from '../../utils/apiClient';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  source?: 'gemini' | 'groq' | 'system';
}

interface InteractivePanelProps {
  initialPrompt?: string;
}

export const InteractivePanel: React.FC<InteractivePanelProps> = ({ initialPrompt = '' }) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'summary' | 'translate'>('chat');
  const [input, setInput] = useState(initialPrompt);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: 'Welcome to DocXcheck. Highlight any passage in the left viewer to trigger instant AI actions, or ask a question below.',
      source: 'system',
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);

  // Translation State
  const [translateTarget, setTranslateTarget] = useState('Spanish');

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userPrompt = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userPrompt }]);
    setIsLoading(true);

    try {
      if (activeTab === 'chat') {
        const response = await apiClient.chatWithGemini(userPrompt);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: response.answer, source: 'gemini' },
        ]);
      } else if (activeTab === 'summary') {
        const response = await apiClient.summarize(userPrompt);
        const formatted = `**Overview:**\n${response.overview}\n\n**Key Points:**\n${response.key_points
          ?.map((pt: string) => `• ${pt}`)
          .join('\n')}\n\n**Conclusion:**\n${response.conclusion}`;
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: formatted, source: 'groq' },
        ]);
      } else if (activeTab === 'translate') {
        const response = await apiClient.translate(userPrompt, translateTarget);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `**Translated (${translateTarget}):**\n${response.translatedText}`,
            source: 'groq',
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `⚠️ Error executing request: ${err.message || 'Operation failed'}`,
          source: 'system',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full md:w-[480px] lg:w-[540px] h-full bg-surface flex flex-col shrink-0">
      {/* Panel Tab Header */}
      <div className="h-12 border-b border-border-default px-4 flex items-center justify-between shrink-0 bg-surface">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'chat'
                ? 'bg-primary-soft text-primary font-semibold'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Gemini Q&amp;A</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'summary'
                ? 'bg-primary-soft text-primary font-semibold'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-indigo-500" />
            <span>Groq Summary</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('translate')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'translate'
                ? 'bg-primary-soft text-primary font-semibold'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <Languages className="w-3.5 h-3.5 text-emerald-500" />
            <span>Translate</span>
          </button>
        </div>

        {activeTab === 'translate' && (
          <select
            value={translateTarget}
            onChange={(e) => setTranslateTarget(e.target.value)}
            className="text-[11px] bg-surface-subtle border border-border-default rounded px-2 py-1 text-text-main focus:outline-none"
          >
            <option value="Spanish">Spanish</option>
            <option value="French">French</option>
            <option value="German">German</option>
            <option value="Japanese">Japanese</option>
            <option value="Hindi">Hindi</option>
            <option value="Chinese">Chinese</option>
          </select>
        )}
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-auto p-4 space-y-3">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div className="flex items-center gap-1.5 mb-1 text-[10px] text-text-muted">
              {msg.role === 'user' ? (
                <span>You</span>
              ) : (
                <span className="flex items-center gap-1 font-mono uppercase">
                  <Bot className="w-3 h-3 text-primary" /> {msg.source || 'DocXcheck'}
                </span>
              )}
            </div>
            <div
              className={`max-w-[85%] rounded-lg p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-primary text-white'
                  : 'bg-surface-subtle text-text-main border border-border-subtle'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-text-muted p-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Processing with {activeTab === 'chat' ? 'Gemini 1.5 Flash' : 'Groq Sub-Second Engine'}...</span>
          </div>
        )}
      </div>

      {/* Input Form */}
      <div className="p-3 border-t border-border-default bg-surface shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              activeTab === 'chat'
                ? 'Ask a question about the document...'
                : activeTab === 'summary'
                ? 'Paste or highlight text to summarize...'
                : 'Paste or highlight text to translate...'
            }
            className="flex-1 bg-surface-subtle border border-border-default rounded-md px-3 py-2 text-xs text-text-main placeholder:text-text-muted focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="p-2 bg-primary text-white rounded-md hover:bg-primary-hover disabled:opacity-50 transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};

