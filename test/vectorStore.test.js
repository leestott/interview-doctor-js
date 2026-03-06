import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import os from "os";
import { VectorStore } from "../src/vectorStore.js";

let store;
const tmpDir = path.join(os.tmpdir(), `interview-doctor-test-${Date.now()}`);
const dbPath = path.join(tmpDir, "test.db");

before(async () => {
  store = await VectorStore.create(dbPath);
});

after(() => {
  store.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch { /* ignore */ }
});

describe("VectorStore", () => {
  it("starts with zero chunks", () => {
    assert.equal(store.count(), 0);
  });

  it("inserts a chunk and increments count", () => {
    store.insert("CV-001", "John Doe CV", "CV/Resume", 0, "Experienced software engineer with 5 years of JavaScript development.");
    assert.equal(store.count(), 1);
  });

  it("inserts multiple chunks for the same document", () => {
    store.insert("CV-001", "John Doe CV", "CV/Resume", 1, "Built React applications and Node.js microservices at scale.");
    store.insert("CV-001", "John Doe CV", "CV/Resume", 2, "Led a team of 4 developers on a cloud migration project.");
    assert.equal(store.count(), 3);
  });

  it("inserts chunks for a different document", () => {
    store.insert("JD-001", "Senior Engineer JD", "Job Description", 0, "Looking for a senior software engineer with React and Node.js experience.");
    store.insert("JD-001", "Senior Engineer JD", "Job Description", 1, "Must have experience with cloud platforms and CI/CD pipelines.");
    assert.equal(store.count(), 5);
  });

  it("searches and returns relevant chunks ranked by similarity", () => {
    const results = store.search("javascript react developer experience", 3);
    assert.ok(results.length > 0, "should return results");
    assert.ok(results[0].score > 0, "top result should have positive score");
  });

  it("returns fallback chunks for completely unrelated query when docs exist", () => {
    const results = store.search("quantum physics entanglement", 3);
    assert.ok(results.length > 0, "should return fallback chunks when documents exist");
  });

  it("respects topK limit", () => {
    const results = store.search("software", 2);
    assert.ok(results.length <= 2);
  });

  it("lists distinct documents", () => {
    const docs = store.listDocs();
    assert.equal(docs.length, 2);
    const ids = docs.map((d) => d.doc_id).sort();
    assert.deepEqual(ids, ["CV-001", "JD-001"]);
  });

  it("listDocs includes chunk count per document", () => {
    const docs = store.listDocs();
    const cv = docs.find((d) => d.doc_id === "CV-001");
    assert.equal(cv.chunks, 3);
    const jd = docs.find((d) => d.doc_id === "JD-001");
    assert.equal(jd.chunks, 2);
  });

  it("removes chunks by docId", () => {
    store.removeByDocId("JD-001");
    assert.equal(store.count(), 3);
    const docs = store.listDocs();
    assert.equal(docs.length, 1);
    assert.equal(docs[0].doc_id, "CV-001");
  });

  it("clear removes all chunks", () => {
    store.clear();
    assert.equal(store.count(), 0);
    assert.deepEqual(store.listDocs(), []);
  });

  it("works correctly after clear and re-insert", () => {
    store.insert("CV-002", "Jane Smith CV", "CV/Resume", 0, "Full-stack developer with Python Django and React experience.");
    assert.equal(store.count(), 1);
    const results = store.search("python django react", 1);
    assert.equal(results.length, 1);
    assert.equal(results[0].doc_id, "CV-002");
  });
});
