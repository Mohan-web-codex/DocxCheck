# ADR-004: Provider-Agnostic AI & Model Adapter Architecture

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead  

---

## 1. Context & Problem Statement
Currently, the codebase directly imports `@google/generative-ai` in `server.js` and hardcodes model strings (`gemini-2.5-flash`), while Next.js routes hardcode `gemini-1.5-flash` via raw `fetch` calls.
This vendor lock-in creates significant risks:
- Inability to failover when Google Gemini experiences regional outages or quota throttling.
- Inability to deploy self-hosted or open-source models for customers requiring on-premises data residency.
- Absence of centralized token consumption tracking, cost accounting, and prompt versioning.

---

## 2. Alternatives Considered

### Option A: Direct Vendor SDK Integration
- *Pros:* Quickest to code initially.
- *Cons:* Tight coupling; vendor-specific response parsing scattered throughout route handlers; breaking SDK upgrades break application code; difficult to unit-test without live API keys.

### Option B: Commercial Proxy Layer (e.g. OpenRouter / Portkey)
- *Pros:* Single endpoint for multiple models.
- *Cons:* Adds third-party latency, cost markups, and introduces another data sub-processor that must be vetted under GDPR and enterprise compliance contracts.

### Option C: In-House Provider Adapter Pattern (Chosen)
- *Pros:*
  - Standardized internal interfaces (`TextGenerator`, `EmbeddingGenerator`, `VisionExtractor`).
  - Native support for Google Gemini as primary tier, Groq as low-latency fallback, and Ollama/vLLM for air-gapped deployments.
  - Centralized prompt templating, token usage logging, and cost accounting.
  - Zero third-party proxy dependencies; complete control over data privacy boundaries.
- *Cons:* Requires maintaining lightweight adapter classes.

---

## 3. Decision
Adopt an **In-House Provider-Agnostic Adapter Pattern**.

### Adapter Interface Contracts:
```typescript
export interface AIProviderAdapter {
  readonly providerName: string;
  generateText(prompt: PromptPayload, options?: InferenceOptions): Promise<TextResponse>;
  streamText(prompt: PromptPayload, options?: InferenceOptions): AsyncIterable<string>;
  generateEmbeddings(texts: string[]): Promise<number[][]>;
}
```

### Operational Rules:
1. Business logic and workers interact exclusively with `AIProviderAdapter` interfaces.
2. Prompts are versioned templates stored in code (`prompts/v1/...`), never ad-hoc strings in controllers.
3. Every model execution records `provider`, `model_name`, `prompt_version`, `input_tokens`, `output_tokens`, and `latency_ms` in the database.
4. Deterministic operations (similarity percentages, token counts, exact overlaps, file conversions) are strictly forbidden from delegating to LLMs.

---

## 4. Security Impact
- Confidential customer documents are transmitted to external providers only when the workspace policy explicitly permits cloud AI processing.
- Request/response interception allows automated PII redaction and prompt-injection filtering before model dispatch.

---

## 5. Cost & Operational Impact
- Automatic fallback prevents costly failed jobs.
- Per-workspace token metering enables accurate billing and tier enforcement.

---

## 6. Rollback Strategy
Adapters can be hot-swapped via environment variable configuration (`ACTIVE_AI_PROVIDER=gemini` or `ACTIVE_AI_PROVIDER=groq`) without rebuilding or redeploying application code.

---

## 7. Validation Plan
- Unit tests using mock adapters validating that upstream services handle simulated provider errors, timeouts, and rate limits (`429`) gracefully.
