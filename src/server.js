/**
 * Express server for Interview Doctor Web Application.
 * Serves the web UI and provides API endpoints for chat, document upload, and management.
 * Fully offline, connects to Foundry Local via the native SDK.
 */
import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import { config } from "./config.js";
import { ChatEngine } from "./chatEngine.js";
import { parseFrontMatter, chunkText } from "./chunker.js";
import { extractTextFromPDF } from "./pdfParser.js";

const app = express();

// ── Security headers ──
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;"
  );
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use(express.static(config.publicDir));

// ── File upload config ──
if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}

const upload = multer({
  dest: config.uploadsDir,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".md", ".txt"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only .pdf, .md, and .txt files are accepted"));
    }
  },
});

// ── Chat engine instance ──
const engine = new ChatEngine();

// ── Init progress tracking ──
let initStatus = { message: "Starting...", percent: 0, ready: false };
const initListeners = new Set();

function broadcastInitStatus(status) {
  initStatus = { ...status, ready: status.percent >= 100 };
  for (const listener of initListeners) {
    listener(initStatus);
  }
}

// ── API: Initialisation status (SSE) ──
app.get("/api/init-status", (_req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  // Send current status immediately
  res.write(`data: ${JSON.stringify(initStatus)}\n\n`);

  if (initStatus.ready) {
    res.end();
    return;
  }

  const listener = (status) => {
    res.write(`data: ${JSON.stringify(status)}\n\n`);
    if (status.ready) {
      initListeners.delete(listener);
      res.end();
    }
  };
  initListeners.add(listener);

  _req.on("close", () => initListeners.delete(listener));
});

// ── API: Chat (non-streaming) ──
app.post("/api/chat", async (req, res) => {
  try {
    if (!initStatus.ready) {
      return res.status(503).json({ error: "Model is still loading, please wait" });
    }

    const { message, history, compact } = req.body;
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "message is required" });
    }

    if (compact !== undefined) engine.setCompactMode(!!compact);

    const result = await engine.query(
      message,
      Array.isArray(history) ? history : []
    );
    res.json(result);
  } catch (err) {
    console.error("[API] Error:", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── API: Chat (streaming via SSE) ──
app.post("/api/chat/stream", async (req, res) => {
  try {
    if (!initStatus.ready) {
      return res.status(503).json({ error: "Model is still loading, please wait" });
    }

    const { message, history, compact } = req.body;
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "message is required" });
    }

    if (compact !== undefined) engine.setCompactMode(!!compact);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    await engine.queryStream(
      message,
      Array.isArray(history) ? history : [],
      (chunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    );

    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err) {
    console.error("[API] Stream error:", err.message);
    res.write(`data: ${JSON.stringify({ type: "error", data: "Internal server error" })}\n\n`);
    res.end();
  }
});

// ── API: Upload document (PDF, MD, TXT) ──
app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const originalName = req.file.originalname;
    const ext = path.extname(originalName).toLowerCase();
    const safeName = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const uploadedPath = req.file.path;

    let text;
    let category = "Document";

    if (ext === ".pdf") {
      text = await extractTextFromPDF(uploadedPath);
      category = "CV/Resume";
    } else {
      text = fs.readFileSync(uploadedPath, "utf-8");
    }

    if (!text || text.trim().length < 10) {
      // Clean up the uploaded file
      fs.unlinkSync(uploadedPath);
      return res.status(400).json({ error: "Document content is too short or unreadable" });
    }

    // For markdown files, parse front-matter
    let docId, title;
    if (ext === ".md" || ext === ".txt") {
      const { meta, body } = parseFrontMatter(text);
      docId = meta.id || path.basename(safeName, ext);
      title = meta.title || safeName;
      category = meta.category || "Document";
      text = body;
    } else {
      docId = path.basename(safeName, ext);
      title = docId.replace(/[-_]/g, " ");
    }

    // Remove previous version if re-uploading
    const store = engine.getStore();
    store.removeByDocId(docId);

    const chunks = chunkText(text, config.chunkSize, config.chunkOverlap);
    for (let i = 0; i < chunks.length; i++) {
      store.insert(docId, title, category, i, chunks[i]);
    }

    console.log(`[Upload] ${safeName} → ${chunks.length} chunk(s) ingested`);

    res.json({
      success: true,
      filename: safeName,
      docId,
      title,
      category,
      chunks: chunks.length,
      totalChunks: store.count(),
    });
  } catch (err) {
    console.error("[Upload] Error:", err.message);
    res.status(500).json({ error: "Upload failed" });
  }
});

// ── API: List documents ──
app.get("/api/docs", (_req, res) => {
  try {
    const docs = engine.getStore().listDocs();
    res.json({ docs });
  } catch (err) {
    console.error("[API] Docs list error:", err.message);
    res.status(500).json({ error: "Failed to list documents" });
  }
});

// ── API: Health check ──
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", model: config.model });
});

// ── Fallback: serve index.html for SPA ──
app.get("*", (_req, res) => {
  res.sendFile(path.join(config.publicDir, "index.html"));
});

// ── Start server ──
async function start() {
  console.log("\n  🩺 Interview Doctor – AI Interview Prep Assistant\n");
  console.log("  Initialising...\n");

  app.listen(config.port, config.host, () => {
    console.log(`\n  [Server] Running at http://${config.host}:${config.port}`);
    console.log("  [Server] Fully offline – no outbound connections.\n");
  });

  await engine.init((status) => {
    broadcastInitStatus(status);
  });
}

// Export for testing
export { app, engine };

// Only start if run directly (not imported in tests)
if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  start().catch((err) => {
    console.error("Failed to start:", err);
    process.exit(1);
  });
}
