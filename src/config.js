// Application configuration – all paths relative to project root
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export const config = {
  // Model – Foundry Local alias (auto-selects best variant for your hardware)
  model: "phi-3.5-mini",

  // RAG
  docsDir: path.join(ROOT, "docs"),
  dbPath: path.join(ROOT, "data", "rag.db"),
  chunkSize: 200,       // tokens (approx) per chunk
  chunkOverlap: 25,     // tokens overlap between consecutive chunks
  topK: 5,              // number of chunks to retrieve

  // Uploads
  uploadsDir: path.join(ROOT, "uploads"),

  // Server
  port: 3000,
  host: "127.0.0.1",

  // UI
  publicDir: path.join(ROOT, "public"),
};
