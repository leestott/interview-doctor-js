/**
 * Ingestion script.
 * Reads markdown/text documents from docs/ and PDF files,
 * chunks them, and stores in the local SQLite vector store.
 *
 * Usage: node src/ingest.js [optional-file-path]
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

  // Check for a file path as CLI argument
  const filePath = process.argv[2];
  if (filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".md" || ext === ".txt") {
      await ingestMarkdownFile(store, filePath);
    } else {
      await ingestPDF(store, filePath);
    }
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

async function ingestMarkdownFile(store, filePath) {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`File not found: ${absPath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(absPath, "utf-8");
  const { meta, body } = parseFrontMatter(raw);

  if (!body || body.trim().length < 10) {
    console.error("File appears to be empty or unreadable.");
    process.exit(1);
  }

  const ext = path.extname(absPath);
  const docId = meta.id || path.basename(absPath, ext);
  const title = meta.title || docId.replace(/[-_]/g, " ");
  const category = meta.category || "CV/Resume";

  store.removeByDocId(docId);

  const chunks = chunkText(body, config.chunkSize, config.chunkOverlap);
  for (let i = 0; i < chunks.length; i++) {
    store.insert(docId, title, category, i, chunks[i]);
  }

  console.log(`  ✓ ${path.basename(absPath)} → ${chunks.length} chunk(s)  [${category}]\n`);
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
