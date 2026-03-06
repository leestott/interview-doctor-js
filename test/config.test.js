import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { config } from "../src/config.js";
import path from "path";

describe("config", () => {
  it("has a model alias", () => {
    assert.equal(typeof config.model, "string");
    assert.ok(config.model.length > 0);
  });

  it("has valid chunk configuration", () => {
    assert.ok(config.chunkSize > 0, "chunkSize should be positive");
    assert.ok(config.chunkOverlap > 0, "chunkOverlap should be positive");
    assert.ok(config.chunkOverlap < config.chunkSize, "overlap should be less than chunk size");
  });

  it("has valid topK", () => {
    assert.ok(config.topK > 0);
    assert.ok(config.topK <= 20);
  });

  it("has valid server configuration", () => {
    assert.equal(config.host, "127.0.0.1");
    assert.ok(config.port > 0 && config.port < 65536);
  });

  it("has absolute paths for directories", () => {
    assert.ok(path.isAbsolute(config.docsDir));
    assert.ok(path.isAbsolute(config.dbPath));
    assert.ok(path.isAbsolute(config.publicDir));
    assert.ok(path.isAbsolute(config.uploadsDir));
  });
});
