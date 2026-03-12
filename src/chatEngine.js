/**
 * Foundry Local chat engine with RAG.
 * Uses the native ChatClient from foundry-local-sdk (v0.9+),
 * performs RAG retrieval from SQLite, and generates interview prep responses.
 */
import { FoundryLocalManager } from "foundry-local-sdk";
import { VectorStore } from "./vectorStore.js";
import { config } from "./config.js";
import { SYSTEM_PROMPT, SYSTEM_PROMPT_COMPACT } from "./prompts.js";

export class ChatEngine {
  constructor() {
    this.chatClient = null;
    this.modelId = null;
    this.store = null;
    this.compactMode = false;
  }

  /**
   * Initialise the engine: discover model, download if needed, load, and open vector store.
   * @param {function} [progressCallback] - optional callback receiving { message, percent }
   */
  async init(progressCallback) {
    const report = (message, percent) => {
      if (progressCallback) progressCallback({ message, percent });
      console.log(`[ChatEngine] ${message}`);
    };

    report("Initialising Foundry Local...", 0);
    const manager = FoundryLocalManager.create({ appName: "interview-doctor" });

    report("Discovering models...", 10);
    const model = await manager.catalog.getModel(config.model);
    this.modelId = model.id;
    console.log(`[ChatEngine] Selected model: ${this.modelId}`);

    if (!model.isCached) {
      report("Downloading model (this may take a few minutes)...", 15);
      await model.download((pct) => {
        report(`Downloading model: ${Math.round(pct)}%`, 15 + Math.round(pct * 0.55));
      });
    }

    report("Loading model into memory...", 70);
    await model.load();

    report("Creating chat client...", 85);
    this.chatClient = model.createChatClient();
    this.chatClient.settings.temperature = 0.3;

    report("Opening vector store...", 90);
    this.store = await VectorStore.create(config.dbPath);
    const count = this.store.count();
    report(`Ready \u2014 ${count} chunks indexed.`, 100);

    if (count === 0) {
      console.warn("[ChatEngine] WARNING: No documents ingested. Upload a CV or run 'npm run ingest' first.");
    }
  }

  /** Expose the vector store for direct operations (e.g. upload ingestion). */
  getStore() {
    return this.store;
  }

  /** Set compact mode for constrained devices. */
  setCompactMode(enabled) {
    this.compactMode = enabled;
  }

  /** Retrieve relevant context from the local knowledge base. */
  retrieve(query) {
    const topK = this.compactMode ? Math.min(config.topK, 3) : config.topK;
    return this.store.search(query, topK);
  }

  /** Format retrieved chunks into a context block for the prompt. */
  _buildContext(chunks) {
    if (chunks.length === 0) {
      return "No relevant documents found in the local knowledge base. Please upload a CV or documents first.";
    }

    return chunks
      .map(
        (c, i) =>
          `--- Document ${i + 1}: ${c.title} [${c.category}] ---\n${c.content}`
      )
      .join("\n\n");
  }

  /** Build the message array for a query (shared by streaming and non-streaming). */
  _buildMessages(userMessage, history) {
    const chunks = this.retrieve(userMessage);
    const context = this._buildContext(chunks);
    const systemPrompt = this.compactMode ? SYSTEM_PROMPT_COMPACT : SYSTEM_PROMPT;

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "system", content: `Retrieved context from uploaded documents:\n\n${context}` },
      ...history,
      { role: "user", content: userMessage },
    ];

    return { messages, chunks };
  }

  /** Format chunk metadata as source objects. */
  _formatSources(chunks) {
    return chunks.map((c) => ({
      title: c.title,
      category: c.category,
      docId: c.doc_id,
      score: Math.round(c.score * 100) / 100,
    }));
  }

  /**
   * Generate a response for a user query (non-streaming).
   */
  async query(userMessage, history = []) {
    const { messages, chunks } = this._buildMessages(userMessage, history);
    this.chatClient.settings.maxTokens = this.compactMode ? 512 : 1024;

    const response = await this.chatClient.completeChat(messages);

    return {
      text: response.choices[0].message.content,
      sources: this._formatSources(chunks),
    };
  }

  /**
   * Generate a streaming response for a user query.
   * Calls onChunk({ type, data }) for each piece of output.
   * Returns a promise that resolves when streaming is complete.
   */
  async queryStream(userMessage, history = [], onChunk) {
    const { messages, chunks } = this._buildMessages(userMessage, history);

    // Emit sources metadata first
    onChunk({ type: "sources", data: this._formatSources(chunks) });

    this.chatClient.settings.maxTokens = this.compactMode ? 512 : 1024;

    await this.chatClient.completeStreamingChat(messages, (chunk) => {
      const content = chunk.choices?.[0]?.delta?.content;
      if (content) {
        onChunk({ type: "text", data: content });
      }
    });
  }

  close() {
    if (this.store) this.store.close();
  }
}
