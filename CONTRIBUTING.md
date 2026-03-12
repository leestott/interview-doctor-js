# Contributing to Interview Doctor

Thank you for your interest in contributing to Interview Doctor! This guide will help you get started.

## Code of Conduct

Please be respectful and constructive in all interactions. We are committed to providing a welcoming and inclusive experience for everyone.

## Getting Started

1. Fork and clone the repository
2. Install dependencies: `npm install`
3. Index the sample documents: `npm run ingest`
4. Start the development server: `npm run dev`
5. Run tests: `npm test`

## Development Guidelines

### Architecture

- **ES modules** throughout – use `import`/`export` syntax
- **No TypeScript** – plain JavaScript, no build step
- **Single-file frontend** – `public/index.html` contains all HTML, CSS, and JS inline
- **No frontend frameworks** – vanilla JavaScript only

### Key Rules

1. **Stay offline** – never introduce cloud dependencies, external API calls, or features requiring internet connectivity
2. **Use parameterised SQL** – never concatenate user input into queries; always use `?` placeholders
3. **Validate file paths** – ensure uploads and reads stay within allowed directories
4. **Keep the frontend framework-free** – a single HTML file with inline CSS and JS
5. **Tests use `node:test`** – no external test framework dependencies

### Code Style

- Use UK English in documentation and user-facing strings (e.g. "colour", "organised", "behavioural")
- Use en dashes (–) rather than em dashes (—)
- Keep functions small and focused
- Add comments only where logic is not self-evident

### Foundry Local SDK

- Use the native `ChatClient` from `foundry-local-sdk` – do not add the `openai` npm package
- Never hardcode ports or endpoints – the SDK manages the connection
- Use `FoundryLocalManager.create()` (async factory) rather than constructor + init

## Making Changes

1. Create a feature branch from `main`
2. Make your changes, keeping commits focused and well-described
3. Add or update tests in `test/` for any new functionality
4. Run `npm test` and ensure all tests pass
5. Submit a pull request with a clear description of the changes

## Testing

Tests use the Node.js built-in test runner:

```bash
npm test
```

- Unit tests go in `test/*.test.js`
- Use `describe()` and `it()` from `node:test`
- Use `assert` from `node:assert/strict`
- Tests should not require Foundry Local to be running

## Reporting Issues

When reporting a bug, please include:

- Node.js version (`node --version`)
- Operating system
- Steps to reproduce
- Expected vs actual behaviour
- Any error messages or logs

## Licence

By contributing, you agree that your contributions will be licensed under the [MIT Licence](LICENSE).
