# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] – 2026-03-12

### Added

- Model loading progress overlay with real-time percentage updates in the web UI
- SSE `/api/init-status` endpoint for streaming model initialisation status
- Edge mode toggle for constrained devices (reduces top-K retrieval from 5 to 3 chunks)
- Input validation with `maxlength` attributes on form fields (job title: 200, job description: 5,000)
- Security headers: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`
- PDF magic byte validation (`%PDF`) to prevent file upload spoofing
- HTML entity escaping function (`esc()`) for safe DOM injection
- CONTRIBUTING.md with development guidelines and coding conventions
- AGENTS.md with AI agent instructions for the codebase
- Screenshots for landing page, form filled, generated questions, Edge mode, and docs panel
- Blog post (Markdown and HTML) with inline screenshots

### Changed

- **Foundry Local SDK** updated from 0.3.0 to 0.9.0
- **Chat engine** (`chatEngine.js`) fully rewritten to use the native `ChatClient` API — no OpenAI shim layer
- **Web server** (`server.js`) fully rewritten with Express middleware, SSE streaming, and comprehensive error handling
- All user-facing documentation updated to UK English spelling and grammar
- README expanded with RAG technique deep-dive, architecture diagram, and adaptation guide

### Removed

- CLI interface (`src/cli.js`) — the web UI is now the sole interface
- `openai` npm package dependency (replaced by the SDK's native `ChatClient`)

### Fixed

- Chrome file picker not opening (`hidden` attribute replaced with `style="display:none"`)
- SSE init overlay stuck on "Waiting for server…" (event name mismatch, field name mismatch, stray parenthesis)
- Upload status showing literal `&ndash;` (switched to Unicode escapes in template literals)
- PDF parser now validates magic bytes and handles extraction errors gracefully

### Security

- Parameterised SQL queries verified throughout (all use `?` placeholders, no string concatenation)
- File upload validation with extension check and PDF magic byte verification
- Path sanitisation using `path.basename()` with filename normalisation
- XSS protection via `textContent` for user input and `esc()` for all HTML interpolation, including score values
- Localhost-only binding (`127.0.0.1`) prevents unintended remote access
- No hardcoded secrets, API keys, or credentials

## [1.0.0] – 2025-01-01

### Added

- Initial release with Foundry Local SDK 0.3.0
- RAG pipeline with TF-IDF vectors and cosine similarity
- SQLite-backed vector store via sql.js
- PDF text extraction with pdf-parse
- Express web server with REST API
- Single-file web UI (HTML/CSS/JS)
- Document ingestion for Markdown and PDF files
- CLI interface for terminal-based usage
- Unit tests with Node.js built-in test runner
