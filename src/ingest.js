/**
 * Ingestion script.
 * Reads markdown/text documents from docs/ and PDF files,
 * chunks them, and stores in the local SQLite vector store.
 *
 * Usage: node src/ingest.js [optional-pdf-path]
 */
import fs from "fs";
import path from "path";
import { config } from "./config.js";
import { parseFrontMatter, chunkText } from "./chunker.js";
import { VectorStore } from "./vectorStore.js";
import { extractTextFromPDF } from "./pdfParser.js";

async function ingest() {
  console.log("=== Interview Doctor – Document Ingestion ===\n");

  const store = await VectorStore.create(config.dbPath);

  // Check for a PDF path as CLI argument
  const pdfPath = process.argv[2];
  if (pdfPath) {
    await ingestPDF(store, pdfPath);
  }

  // Also ingest any markdown docs in docs/
  if (fs.existsSync(config.docsDir)) {
    const files = fs
      .readdirSync(config.docsDir)
      .filter((f) => f.endsWith(".md") || f.endsWith(".txt"))
      .sort();

    if (files.length > 0) {
      console.log(`Found ${files.length} document(s) in docs/.\n`);

      let totalChunks = 0;
      for (const file of files) {
        const raw = fs.readFileSync(path.join(config.docsDir, file), "utf-8");
        const { meta, body } = parseFrontMatter(raw);
        const docId = meta.id || path.basename(file, path.extname(file));
        const title = meta.title || file;
        const category = meta.category || "Document";

        // Remove previous version if re-ingesting
        store.removeByDocId(docId);

        const chunks = chunkText(body, config.chunkSize, config.chunkOverlap);
        for (let i = 0; i < chunks.length; i++) {
          store.insert(docId, title, category, i, chunks[i]);
        }

        console.log(`  ✓ ${file} → ${chunks.length} chunk(s)  [${category}]`);
        totalChunks += chunks.length;
      }

      console.log(`\nIngested ${totalChunks} chunks from ${files.length} document(s).`);
    }
  }

  console.log(`\nTotal chunks in store: ${store.count()}`);
  console.log(`Database: ${config.dbPath}`);
  store.close();
}

async function ingestPDF(store, pdfPath) {
  // store is already initialized by caller
  const absPath = path.resolve(pdfPath);
  if (!fs.existsSync(absPath)) {
    console.error(`PDF not found: ${absPath}`);
    process.exit(1);
  }

  console.log(`Extracting text from PDF: ${absPath}`);
  const text = await extractTextFromPDF(absPath);

  if (!text || text.trim().length < 10) {
    console.error("PDF appears to be empty or unreadable.");
    process.exit(1);
  }

  const docId = path.basename(absPath, ".pdf");
  const title = docId.replace(/[-_]/g, " ");

  // Remove previous version
  store.removeByDocId(docId);

  const chunks = chunkText(text, config.chunkSize, config.chunkOverlap);
  for (let i = 0; i < chunks.length; i++) {
    store.insert(docId, title, "CV/Resume", i, chunks[i]);
  }

  console.log(`  ✓ ${path.basename(absPath)} → ${chunks.length} chunk(s)  [CV/Resume]\n`);
}

ingest().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
