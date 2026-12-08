/*
 * Content registry.
 *
 * Every file in /content calls DN.track({...}) once. Tracks appear in the
 * order their <script> tags are listed in index.html.
 *
 * Code samples use the global tag `c` (String.raw), so backslashes such as
 * "\n" stay literal. Avoid backticks and "${" inside samples; write ${'$'}
 * when you need a literal "${" (for example GitHub Actions expressions).
 *
 * Topic shape (all fields except id, title, level and summary are optional):
 * {
 *   id: 'unique-kebab-id',         // unique across ALL tracks
 *   title: 'Readable title',
 *   level: 1,                       // 1 Beginner, 2 Intermediate, 3 Advanced, 4 Expert
 *   tags: ['tag'],
 *   summary: 'One or two sentences. Supports `code` and **bold**.',
 *   points: ['Key point'],
 *   use: ['When to use (patterns)'],
 *   avoid: ['When not to use (patterns)'],
 *   code: [{ name: 'File.cs', lang: 'cs', src: c`...` }],   // lang: cs | sh | json | xml | yaml | docker | sql | text
 *   table: { head: ['A', 'B'], rows: [['1', '2']] },
 *   compare: {                      // optional side-by-side comparison section
 *     title: 'X vs Y', intro: 'Paragraph.', note: 'Closing paragraph.',
 *     head: ['', 'X', 'Y'], rows: [['Aspect', 'X does...', 'Y does...']],
 *     code: [{ label: 'X', name: 'File.cs', src: c`...` }, { label: 'Y', name: 'file.yaml', lang: 'yaml', src: c`...` }]
 *   },
 *   tip: 'Pro tip', warn: 'Common pitfall',
 *   real: 'Where this shows up in .NET itself',
 *   qa: [['Question', 'Answer']],   // feeds the flashcards
 *   links: [['Title', 'https://...']],   // sources; or put them in content/links.js keyed by id
 *   related: ['other-topic-id']
 * }
 *
 * Each topic also has a deep dive in content/deep-dive/<track>.js, keyed by
 * topic id. It holds the "In depth" explanation shown before the key points,
 * and one code example per key point, in the same order as `points`:
 *
 *   DN.deepDive({
 *     'topic-id': {
 *       details: [
 *         'A paragraph. Supports `code` and **bold**.',
 *         '### A subheading',
 *         'Another paragraph.'
 *       ],
 *       examples: [
 *         c`...`,                                  // C# (the default)
 *         { lang: 'sh', src: c`...` },             // any other language
 *         { name: 'Program.cs', src: c`...` }      // optional file name
 *       ]
 *     }
 *   });
 */
window.DN = {
  tracks: [],
  track(t) { this.tracks.push(t); },
  deep: {},
  deepDive(map) { Object.assign(this.deep, map); },

  /* Roadmap stages, in learning order. Each track names its stage. */
  stages: {
    'Foundations': 'How .NET runs your code, and the C# you will write every day.',
    'Language mastery': 'Generics, LINQ, delegates and the low-level features that make C# fast.',
    'Building applications': 'Async code, web APIs with ASP.NET Core, and talking to databases.',
    'Quality and delivery': 'Testing, tooling, diagnostics, containers and observability.',
    'Ecosystem': 'The NuGet libraries most teams reach for, plus performance and security practice.',
    'Design': 'Principles and the classic Gang of Four patterns, each with a C# implementation.',
    'Architecture': 'Enterprise patterns, application architecture, DDD and distributed systems.'
  }
};
window.c = String.raw;
