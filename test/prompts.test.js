import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SYSTEM_PROMPT, SYSTEM_PROMPT_COMPACT } from "../src/prompts.js";

describe("prompts", () => {
  it("SYSTEM_PROMPT is a non-empty string", () => {
    assert.equal(typeof SYSTEM_PROMPT, "string");
    assert.ok(SYSTEM_PROMPT.length > 100);
  });

  it("SYSTEM_PROMPT mentions Interview Doctor", () => {
    assert.ok(SYSTEM_PROMPT.includes("Interview Doctor"));
  });

  it("SYSTEM_PROMPT mentions RAG", () => {
    assert.ok(SYSTEM_PROMPT.includes("RAG"));
  });

  it("SYSTEM_PROMPT mentions offline", () => {
    assert.ok(SYSTEM_PROMPT.toLowerCase().includes("offline"));
  });

  it("SYSTEM_PROMPT_COMPACT is shorter than full prompt", () => {
    assert.ok(SYSTEM_PROMPT_COMPACT.length < SYSTEM_PROMPT.length);
  });

  it("SYSTEM_PROMPT_COMPACT is a non-empty string", () => {
    assert.equal(typeof SYSTEM_PROMPT_COMPACT, "string");
    assert.ok(SYSTEM_PROMPT_COMPACT.length > 50);
  });

  it("both prompts instruct against fabricating information", () => {
    assert.ok(SYSTEM_PROMPT.toLowerCase().includes("never fabricate") || SYSTEM_PROMPT.toLowerCase().includes("not available"));
    assert.ok(SYSTEM_PROMPT_COMPACT.toLowerCase().includes("never fabricate") || SYSTEM_PROMPT_COMPACT.toLowerCase().includes("not in"));
  });
});
