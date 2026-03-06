/**
 * Local vector store backed by SQLite (via sql.js — pure JavaScript, no native deps).
 * Stores document chunks and their TF-IDF vectors for offline RAG retrieval.
 */
import initSqlJs from "sql.js";
import path from "path";
import fs from "fs";
import { termFrequency, cosineSimilarity } from "./chunker.js";

export class VectorStore {
  /**
   * @param {string} dbPath – path to the SQLite database file
   * @param {object} db – sql.js Database instance
   */
  constructor(dbPath, db) {
    this.dbPath = dbPath;
    this.db = db;
    this._init();
  }

  /**
   * Factory: create a VectorStore from a file path.
   * Loads existing database or creates a new one.
   */
  static async create(dbPath) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const SQL = await initSqlJs();

    let db;
    if (fs.existsSync(dbPath)) {
      const buffer = fs.readFileSync(dbPath);
      db = new SQL.Database(buffer);
    } else {
      db = new SQL.Database();
    }

    return new VectorStore(dbPath, db);
  }

  _init() {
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
    this.db.run("CREATE INDEX IF NOT EXISTS idx_doc_id ON chunks(doc_id)");
  }

  /** Persist the in-memory database to disk. */
  save() {
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbPath, buffer);
  }

  /** Remove all existing chunks (for fresh re-ingestion). */
  clear() {
    this.db.run("DELETE FROM chunks");
    this.save();
  }

  /** Insert a single chunk with its TF-IDF vector. */
  insert(docId, title, category, chunkIndex, content) {
    const tf = termFrequency(content);
    const tfJson = JSON.stringify([...tf]);
    this.db.run(
      "INSERT INTO chunks (doc_id, title, category, chunk_index, content, tf_json) VALUES (?, ?, ?, ?, ?, ?)",
      [docId, title, category, chunkIndex, content, tfJson]
    );
    this.save();
  }

  /** Bulk insert without saving after each row (call save() when done). */
  insertBatch(docId, title, category, chunks) {
    const stmt = this.db.prepare(
      "INSERT INTO chunks (doc_id, title, category, chunk_index, content, tf_json) VALUES (?, ?, ?, ?, ?, ?)"
    );
    for (let i = 0; i < chunks.length; i++) {
      const tf = termFrequency(chunks[i]);
      const tfJson = JSON.stringify([...tf]);
      stmt.run([docId, title, category, i, chunks[i], tfJson]);
    }
    stmt.free();
    this.save();
  }

  /** Retrieve top-K most relevant chunks for a query string. */
  search(query, topK = 5) {
    const queryTf = termFrequency(query);
    const stmt = this.db.prepare("SELECT * FROM chunks");
    const rows = [];

    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();

    const scored = rows.map((row) => {
      const chunkTf = new Map(JSON.parse(row.tf_json));
      const score = cosineSimilarity(queryTf, chunkTf);
      return { ...row, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matched = scored.slice(0, topK).filter((r) => r.score > 0);

    // Fallback: if no matches but documents exist, return first chunks
    // so the LLM still has context for broad queries like "tell me about my CV"
    if (matched.length === 0 && rows.length > 0) {
      return scored.slice(0, topK);
    }

    return matched;
  }

  /** Remove all chunks for a specific document. */
  removeByDocId(docId) {
    this.db.run("DELETE FROM chunks WHERE doc_id = ?", [docId]);
    this.save();
  }

  /** Get total chunk count. */
  count() {
    const stmt = this.db.prepare("SELECT COUNT(*) as cnt FROM chunks");
    stmt.step();
    const result = stmt.getAsObject();
    stmt.free();
    return result.cnt;
  }

  /** List distinct documents in the store. */
  listDocs() {
    const stmt = this.db.prepare(
      "SELECT doc_id, title, category, COUNT(*) as chunks FROM chunks GROUP BY doc_id ORDER BY title"
    );
    const docs = [];
    while (stmt.step()) {
      docs.push(stmt.getAsObject());
    }
    stmt.free();
    return docs;
  }

  close() {
    this.save();
    this.db.close();
  }
}
