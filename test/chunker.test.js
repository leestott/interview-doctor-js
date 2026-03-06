import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseFrontMatter,
  chunkText,
  termFrequency,
  cosineSimilarity,
} from "../src/chunker.js";

// ── parseFrontMatter ──

describe("parseFrontMatter", () => {
  it("parses YAML front-matter and returns meta + body", () => {
    const input = `---
title: Software Engineer CV
category: CV/Resume
id: DOC-CV-001
---

# Software Engineer

5 years experience in JavaScript and Python.`;

    const { meta, body } = parseFrontMatter(input);
    assert.equal(meta.title, "Software Engineer CV");
    assert.equal(meta.category, "CV/Resume");
    assert.equal(meta.id, "DOC-CV-001");
    assert.ok(body.includes("# Software Engineer"));
    assert.ok(body.includes("5 years experience"));
  });

  it("returns empty meta and full text when no front-matter", () => {
    const input = "# Just a heading\n\nSome body text.";
    const { meta, body } = parseFrontMatter(input);
    assert.deepEqual(meta, {});
    assert.equal(body, input);
  });

  it("handles front-matter with colons in values", () => {
    const input = `---
title: Role: Senior Software Engineer
category: Job Description
---

Body text here.`;
    const { meta, body } = parseFrontMatter(input);
    assert.equal(meta.title, "Role: Senior Software Engineer");
    assert.ok(body.includes("Body text here."));
  });
});

// ── chunkText ──

describe("chunkText", () => {
  it("returns single chunk when text is shorter than maxTokens", () => {
    const text = "short document with few words";
    const chunks = chunkText(text, 200, 25);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0], text);
  });

  it("splits long text into overlapping chunks", () => {
    const words = Array.from({ length: 100 }, (_, i) => `word${i}`);
    const text = words.join(" ");
    const chunks = chunkText(text, 30, 5);

    assert.ok(chunks.length > 1, "should produce multiple chunks");
    for (const chunk of chunks) {
      assert.ok(chunk.split(/\s+/).length <= 30);
    }
  });

  it("maintains overlap between consecutive chunks", () => {
    const words = Array.from({ length: 60 }, (_, i) => `w${i}`);
    const text = words.join(" ");
    const chunks = chunkText(text, 20, 5);

    const chunk0Words = chunks[0].split(/\s+/);
    const chunk1Words = chunks[1].split(/\s+/);
    const overlap = chunk0Words.slice(-5);
    const start1 = chunk1Words.slice(0, 5);
    assert.deepEqual(overlap, start1);
  });

  it("handles empty or whitespace-only text", () => {
    const chunks = chunkText("   ", 200, 25);
    assert.equal(chunks.length, 1);
  });
});

// ── termFrequency ──

describe("termFrequency", () => {
  it("counts term frequency correctly", () => {
    const tf = termFrequency("javascript javascript python python python react");
    assert.equal(tf.get("javascript"), 2);
    assert.equal(tf.get("python"), 3);
    assert.equal(tf.get("react"), 1);
  });

  it("lowercases all terms", () => {
    const tf = termFrequency("JavaScript JAVASCRIPT javascript");
    assert.equal(tf.get("javascript"), 3);
    assert.equal(tf.has("JavaScript"), false);
  });

  it("strips single-character tokens", () => {
    const tf = termFrequency("a b react c python");
    assert.equal(tf.has("a"), false);
    assert.equal(tf.has("b"), false);
    assert.equal(tf.get("react"), 1);
  });

  it("filters out common stopwords", () => {
    const tf = termFrequency("the react and python for my your experience");
    assert.equal(tf.has("the"), false);
    assert.equal(tf.has("and"), false);
    assert.equal(tf.has("for"), false);
    assert.equal(tf.has("my"), false);
    assert.equal(tf.get("react"), 1);
    assert.equal(tf.get("python"), 1);
    assert.equal(tf.get("experience"), 1);
  });

  it("returns empty map for empty input", () => {
    const tf = termFrequency("");
    assert.equal(tf.size, 0);
  });
});

// ── cosineSimilarity ──

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors", () => {
    const a = new Map([["javascript", 2], ["python", 3]]);
    const sim = cosineSimilarity(a, a);
    assert.ok(Math.abs(sim - 1) < 1e-9);
  });

  it("returns 0 for completely disjoint vectors", () => {
    const a = new Map([["javascript", 1]]);
    const b = new Map([["python", 1]]);
    assert.equal(cosineSimilarity(a, b), 0);
  });

  it("returns value between 0 and 1 for partially overlapping vectors", () => {
    const a = new Map([["javascript", 2], ["react", 1]]);
    const b = new Map([["javascript", 1], ["python", 3]]);
    const sim = cosineSimilarity(a, b);
    assert.ok(sim > 0 && sim < 1);
  });

  it("returns 0 when either vector is empty", () => {
    const a = new Map();
    const b = new Map([["javascript", 1]]);
    assert.equal(cosineSimilarity(a, b), 0);
    assert.equal(cosineSimilarity(b, a), 0);
  });
});
