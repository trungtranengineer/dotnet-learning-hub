# .NET Field Guide

A static study site for learning and reviewing .NET, from the first line of C# to the runtime internals, plus every classic design pattern and the architecture patterns used in modern .NET systems.

**234 topics · 18 tracks · 1,335 code samples (1,053 of them key-point examples) · about 62,000 words of in-depth explanation · 249 flashcards · 497 source links**, written against **.NET 10 / C# 14** (December 2026).

## What's inside

| Stage | Tracks |
| --- | --- |
| Foundations | Platform & Runtime, C# Essentials |
| Language mastery | Intermediate C#, Advanced C# & Runtime |
| Building applications | Async & Concurrency, ASP.NET Core, Data Access |
| Quality and delivery | Testing, Tooling & DevOps |
| Ecosystem | Popular Libraries, Performance & Security |
| Design | Design Principles (SOLID and more), Creational, Structural and Behavioral patterns (all 23 GoF) |
| Architecture | Enterprise Patterns, Architecture & DDD, Distributed Systems Patterns |

Every topic has a level (Beginner to Expert), an **In depth** explanation that builds the background before the key points, key points that each come with a realistic code example (an online shop, invoices, payments, imports and similar domains, not shapes and animals), the topic's own code samples, notes and pitfalls, **sources** (official Microsoft Learn docs, library repos, and the canonical pattern catalogues by Fowler, refactoring.guru and the Azure Architecture Center) and links to related topics. Pattern topics add when to use and avoid them, and where .NET itself uses them.

## Features

- **Learning path** home page with progress rings per track and stage
- **Command palette** (`⌘K`, `Ctrl K` or `/`) to search topics, tags and tracks
- **Flashcards** built from each topic's review questions (kept out of the topic pages, so they stay a real test), scheduled with Leitner boxes
- **Quiz** that hides the topic name in its description and asks you to pick it
- **Progress tracking**: mark topics learned, save topics for later (stored in your browser only)
- **Code examples** switch on each topic to show or hide the example under every key point
- IDE-style code panels with tabs, line numbers, copy button and a built-in highlighter (C#, shell, JSON, XML, YAML, Dockerfile, SQL, IL, assembly)
- Dark and light themes, keyboard shortcuts, a mobile layout, reduced-motion support
- No build step and no dependencies apart from Google Fonts

## Run it

Open `index.html` in a browser. Everything loads from plain `<script>` tags, so no server is needed.

If your browser restricts local files, serve the folder instead:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `⌘K` / `Ctrl K` / `/` | Search |
| `[` `]` | Previous or next topic |
| `L` | Mark the open topic as learned |
| `S` | Save the open topic |
| `T` | Toggle dark mode |
| `Space` | Flip a flashcard |
| `1` `2` `3` | Grade a flashcard (again, good, easy) |
| `1`–`4` | Answer a quiz question |
| `?` | Show all shortcuts |

## Project structure

```
index.html                 app shell; lists content files in roadmap order
assets/css/styles.css      design tokens, light and dark themes, layout
assets/js/highlight.js     tiny syntax highlighter
assets/js/app.js           router, views, search, progress, flashcards, quiz
content/_registry.js       DN registry, roadmap stages, topic schema docs
content/NN-*.js            one file per track
content/deep-dive/NN-*.js  "In depth" text and one code example per key point, keyed by topic id
content/links.js           sources for every topic, keyed by topic id
tools/validate.mjs         content validator
tools/check-links.mjs      checks every source URL responds
```

## Adding or editing content

1. Edit a file in `content/` (or add a new one and list it in `index.html`). The topic schema is documented at the top of `content/_registry.js`. Every topic needs at least one source in `content/links.js`.
2. Every topic also needs a deep dive in `content/deep-dive/` with `details` (paragraphs; a line starting with `### ` becomes a subheading) and an `examples` array with exactly one example per key point, in the same order. If you add, remove or reorder a key point, update its example too. The schema is documented in `content/_registry.js`.
3. Code samples use the `c` tag (`String.raw`), so backslashes stay literal. Do not put backticks or `${` inside samples; write `${'$'}` for a literal `${`.
4. Run the validator. It checks syntax, required fields, unique IDs, related links, balanced inline markdown, code languages, and that every topic has a deep dive with one example per key point:

```sh
node tools/validate.mjs       # structure, IDs, links, markdown
node tools/check-links.mjs    # requests every source URL (takes a few minutes; throttled per host)
```

## Hosting

The site is published with GitHub Pages from the `main` branch root:
**https://trungtranengineer.github.io/dotnet-learning-hub/**

The empty `.nojekyll` file stops GitHub Pages from running Jekyll, which would otherwise skip files that start with `_` (such as `content/_registry.js`).

## Accuracy notes

- Content reflects .NET 10 (LTS) and C# 14. .NET 11 shipped in November 2026; check the release notes for anything newer.
- Library licences changed in 2025 for MediatR, AutoMapper, MassTransit 9 and FluentAssertions 8; the relevant topics call this out. Verify current terms before adopting a package.
- Samples are written to illustrate one idea each. Many are fragments that assume surrounding types, so not every sample compiles on its own. The riskier API usages in the key-point examples were compile-checked against the .NET 10 SDK and the named package versions, but not every snippet was compiled.
