# Building an Offline AI Interview Coach with Foundry Local, RAG, and SQLite

*How to build a 100% offline, AI-powered interview preparation tool using Microsoft Foundry Local, Retrieval-Augmented Generation, and nothing but JavaScript.*

---

## Introduction

Imagine preparing for a job interview with an AI assistant that knows your CV inside and out, understands the job you're applying for, and generates tailored questions — all without ever sending your data to the cloud. That's exactly what **Interview Doctor** does.

In this post, I'll walk you through how I rebuilt an interview prep tool (originally built with Go and the GitHub Copilot SDK) as a fully offline JavaScript application using:

- **[Foundry Local](https://foundrylocal.ai/)** — Microsoft's on-device AI runtime
- **SQLite** — for storing document chunks and TF-IDF vectors
- **RAG (Retrieval-Augmented Generation)** — to ground the AI in your actual documents
- **Express.js** — for the web server
- **Node.js built-in test runner** — for testing

No cloud. No API keys. No internet required. Everything runs on your machine.

---

## What is RAG and Why Does It Matter?

Retrieval-Augmented Generation (RAG) is a pattern that makes AI models dramatically more useful for domain-specific tasks. Instead of relying solely on what a model learned during training (which can be outdated or generic), RAG:

1. **Retrieves** relevant chunks from your own documents
2. **Augments** the model's prompt with those chunks as context
3. **Generates** a response grounded in your actual data

For Interview Doctor, this means the AI doesn't just ask generic interview questions — it asks questions specific to *your* CV, *your* experience, and the *specific job* you're applying for.

### Why Offline RAG?

Privacy is the obvious benefit — your CV and job applications never leave your device. But there's more:

- **No API costs** — run as many queries as you want
- **No rate limits** — iterate rapidly during your prep
- **Works anywhere** — on a plane, in a café with bad Wi-Fi, anywhere
- **Consistent performance** — no cold starts, no API latency

---

## Architecture Overview

```
User (CLI or Web) → Express/CLI → Chat Engine
                                      │
                          ┌───────────┤
                          ▼           ▼
                    SQLite RAG    Foundry Local
                    (TF-IDF +    (Phi-3.5 Mini
                     Cosine)      OpenAI API)
```

The application has two interfaces (CLI and Web) that share the same core engine:

1. **Document Ingestion** — PDFs and markdown files are chunked and indexed
2. **Vector Store** — SQLite stores chunks with TF-IDF vectors
3. **Retrieval** — queries are matched against stored chunks using cosine similarity
4. **Generation** — relevant chunks are injected into the prompt sent to the local LLM

---

## Step 1: Setting Up Foundry Local

First, install Foundry Local:

```bash
# Windows
winget install Microsoft.FoundryLocal

# macOS
brew install microsoft/foundrylocal/foundrylocal
```

The JavaScript SDK handles everything else — starting the service, downloading the model, and connecting:

```javascript
import { FoundryLocalManager } from "foundry-local-sdk";
import { OpenAI } from "openai";

const manager = new FoundryLocalManager();
const modelInfo = await manager.init("phi-3.5-mini");

// Foundry Local exposes an OpenAI-compatible API
const openai = new OpenAI({
  baseURL: manager.endpoint,  // Dynamic port, discovered by SDK
  apiKey: manager.apiKey,
});
```

Key insight: Foundry Local uses a **dynamic port** — never hardcode `localhost:5272`. Always use `manager.endpoint`.

---

## Step 2: Building the RAG Pipeline

### Document Chunking

Documents are split into overlapping chunks of ~200 tokens:

```javascript
export function chunkText(text, maxTokens = 200, overlapTokens = 25) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= maxTokens) return [text.trim()];

  const chunks = [];
  let start = 0;
  while (start < words.length) {
    const end = Math.min(start + maxTokens, words.length);
    chunks.push(words.slice(start, end).join(" "));
    if (end >= words.length) break;
    start = end - overlapTokens;
  }
  return chunks;
}
```

**Why 200 tokens with 25-token overlap?**
- Small chunks keep retrieved context compact for the model's limited context window
- Overlap ensures we don't lose information at chunk boundaries
- No dependencies needed — just string operations

### TF-IDF Vectors

Instead of using a separate embedding model (which would consume precious memory alongside the LLM), we use TF-IDF — a classic information retrieval technique:

```javascript
export function termFrequency(text) {
  const tf = new Map();
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\-']/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
  for (const t of tokens) {
    tf.set(t, (tf.get(t) || 0) + 1);
  }
  return tf;
}

export function cosineSimilarity(a, b) {
  let dot = 0, normA = 0, normB = 0;
  for (const [term, freq] of a) {
    normA += freq * freq;
    if (b.has(term)) dot += freq * b.get(term);
  }
  for (const [, freq] of b) normB += freq * freq;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
```

### SQLite Vector Store

Chunks and their TF-IDF vectors are stored in SQLite using `sql.js` (pure JavaScript — no native compilation needed):

```javascript
export class VectorStore {
  // Created via: const store = await VectorStore.create(dbPath)
  constructor(dbPath, db) {
    this.dbPath = dbPath;
    this.db = db;
    this.db.run(`
      CREATE TABLE IF NOT EXISTS chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doc_id TEXT NOT NULL,
        title TEXT,
        category TEXT,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        tf_json TEXT NOT NULL
      )
    `);
  }

  insert(docId, title, category, chunkIndex, content) {
    const tf = termFrequency(content);
    const tfJson = JSON.stringify([...tf]);
    this.db.run(
      "INSERT INTO chunks (...) VALUES (?, ?, ?, ?, ?, ?)",
      [docId, title, category, chunkIndex, content, tfJson]
    );
    this.save(); // Persist to disk
  }

  search(query, topK = 5) {
    const queryTf = termFrequency(query);
    // Score each chunk by cosine similarity, return top-K
  }
}
```

**Why SQLite?** For a CV plus a few job descriptions (dozens of chunks), brute-force cosine similarity over SQLite rows is near-instant (~1ms). No need for a vector database.

---

## Step 3: The RAG Chat Engine

The chat engine ties retrieval and generation together:

```javascript
async *queryStream(userMessage, history = []) {
  // 1. Retrieve relevant CV/JD chunks
  const chunks = this.retrieve(userMessage);
  const context = this._buildContext(chunks);

  // 2. Build the prompt with retrieved context
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: `Retrieved context:\n\n${context}` },
    ...history,
    { role: "user", content: userMessage },
  ];

  // 3. Stream from the local model
  const stream = await this.openai.chat.completions.create({
    model: this.modelId,
    messages,
    temperature: 0.3,
    stream: true,
  });

  // 4. Yield chunks as they arrive
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (content) yield { type: "text", data: content };
  }
}
```

---

## Step 4: Dual Interfaces

### Web UI

The web frontend is a single HTML file with inline CSS and JavaScript — no build step, no framework. It communicates with the Express backend via REST/SSE:

- File upload via `multipart/form-data`
- Streaming chat via Server-Sent Events (SSE)
- Quick-action buttons for common follow-up queries

### CLI

The CLI provides the same experience in the terminal:

```bash
npm run cli
```

It walks you through uploading your CV, entering the job details, and then generates streaming questions with ANSI-coloured output. Follow-up questions work interactively.

---

## Step 5: PDF Processing

CVs are typically PDFs, so we use `pdf-parse` for offline text extraction:

```javascript
import pdfParse from "pdf-parse";

export async function extractTextFromPDF(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return data.text;
}
```

The extracted text is then chunked and indexed just like any other document.

---

## Step 6: Testing

Tests use the Node.js built-in test runner — no Jest, no Mocha, no extra dependencies:

```javascript
import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chunkText", () => {
  it("returns single chunk when text is shorter than maxTokens", () => {
    const chunks = chunkText("short text", 200, 25);
    assert.equal(chunks.length, 1);
  });

  it("maintains overlap between consecutive chunks", () => {
    // ...
  });
});
```

Run all tests:

```bash
npm test
```

---

## Adapting This for Your Own Use Case

Interview Doctor is a **pattern**, not just a product. You can adapt it for any domain:

| What to Change | How |
|---------------|-----|
| **Domain documents** | Replace files in `docs/` with your content |
| **System prompt** | Edit `src/prompts.js` |
| **Chunk sizes** | Adjust `config.chunkSize` and `config.chunkOverlap` in `src/config.js` |
| **Model** | Change `config.model` — run `foundry model list` to see options |
| **UI** | Modify `public/index.html` — it's a single file |

### Ideas for Adaptation

- **Customer support bot** — ingest your product docs and FAQs
- **Code review assistant** — ingest coding standards and best practices
- **Study guide** — ingest textbooks and lecture notes
- **Compliance checker** — ingest regulatory documents
- **Onboarding assistant** — ingest company handbooks and processes

---

## Performance Notes

On a typical laptop (no GPU):

- **Ingestion**: ~20 documents indexed in under 1 second
- **Retrieval**: ~1ms for cosine similarity search over hundreds of chunks
- **Generation**: First token in 2-5 seconds, then streaming at readable speed
- **Memory**: ~2 GB for the Phi-3.5 Mini model

> Foundry Local automatically selects the best model variant for your hardware — CUDA GPU, NPU, or CPU.

---

## What I Learned

1. **Offline AI is production-ready.** Foundry Local + small models like Phi-3.5 Mini are genuinely useful for focused tasks.

2. **You don't need vector databases for small collections.** SQLite + TF-IDF is fast, simple, and has zero infrastructure overhead.

3. **RAG quality depends on chunking.** Getting chunk sizes right for your use case is more impactful than the retrieval algorithm.

4. **The OpenAI-compatible API is a game-changer.** Switching from cloud to local was mostly just changing the `baseURL`.

5. **Dual interfaces are easy when you share the engine.** The CLI and Web UI are thin layers over the same `ChatEngine` class.

---

## Getting Started

```bash
git clone https://github.com/leestott/interview-doctor-js.git
cd interview-doctor-js
npm install
npm run ingest
npm start      # Web UI at http://127.0.0.1:3000
# or
npm run cli    # Interactive terminal
```

The full source code is on GitHub. Star it, fork it, adapt it — and good luck with your interviews! 🍀

---

## Resources

- [Foundry Local](https://foundrylocal.ai/) — Microsoft's on-device AI runtime
- [Foundry Local SDK (npm)](https://www.npmjs.com/package/foundry-local-sdk) — JavaScript SDK
- [Foundry Local GitHub](https://github.com/microsoft/Foundry-Local) — Source, samples, and documentation
- [Local RAG Reference](https://github.com/leestott/local-rag) — Reference RAG implementation this project is based on
- [Original Interview Doctor (Go)](https://github.com/liamchampton/interview-doctor) — The Go version using GitHub Copilot SDK
