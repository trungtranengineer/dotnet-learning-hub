#!/usr/bin/env node
/*
 * Validates every content file listed in index.html:
 *   - the file parses and registers a track
 *   - required fields, levels and stages are valid
 *   - topic ids are unique across all tracks and `related` links resolve
 *   - inline markdown (`code`, **bold**) is balanced
 *   - code samples use a known language and highlight without errors
 *   - every topic has at least one https source link
 *   - every topic has an "In depth" explanation, and one code example per key point
 *
 * Usage: node tools/validate.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="(content\/[^"]+)"/g)].map((m) => m[1]);

const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);

const errors = [];
const warnings = [];

for (const f of files) {
  const full = path.join(root, f);
  if (!existsSync(full)) { errors.push(`${f}: file is missing`); continue; }
  const src = readFileSync(full, 'utf8');
  const before = ctx.DN ? ctx.DN.tracks.length : 0;
  try {
    vm.runInContext(src, ctx, { filename: f });
  } catch (e) {
    errors.push(`${f}: ${e.message}`);
    continue;
  }
  const isTrack = !['content/_registry.js', 'content/links.js'].includes(f) && !f.startsWith('content/deep-dive/');
  if (isTrack && ctx.DN.tracks.length !== before + 1) errors.push(`${f}: must call DN.track() exactly once`);
  // "${" inside a code sample is a JS interpolation; the safe escape is ${'$'}
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    if (/\$\{(?!'\$'\})/.test(line) && !line.includes('${t') && f !== 'content/_registry.js') {
      warnings.push(`${f}:${i + 1}: contains "\${" which JavaScript will interpolate`);
    }
  });
}

vm.runInContext(readFileSync(path.join(root, 'assets/js/highlight.js'), 'utf8'), ctx, { filename: 'highlight.js' });
const HL = ctx.HL;
const DN = ctx.DN;
const ids = new Map();
const LEVELS = [1, 2, 3, 4];
let codeCount = 0;
let qaCount = 0;
let linkCount = 0;
let exampleCount = 0;
let detailWords = 0;

const checkCode = (where, s) => {
  codeCount++;
  const lang = s.lang || 'cs';
  if (!HL.languages.includes(lang)) errors.push(`${where}: unknown lang "${lang}"`);
  if (typeof s.src !== 'string' || !s.src.trim()) errors.push(`${where}: empty src`);
  else {
    try { HL.render(s.src, lang); } catch (e) { errors.push(`${where}: highlight failed: ${e.message}`); }
  }
};

const checkMd = (where, text) => {
  if (typeof text !== 'string' || !text.trim()) { errors.push(`${where}: empty text`); return; }
  if ((text.match(/`/g) || []).length % 2) errors.push(`${where}: unbalanced backtick in "${text.slice(0, 60)}..."`);
  if ((text.match(/\*\*/g) || []).length % 2) errors.push(`${where}: unbalanced ** in "${text.slice(0, 60)}..."`);
};

for (const t of DN.tracks) {
  const tw = `track ${t.id}`;
  for (const k of ['id', 'title', 'stage', 'blurb']) if (!t[k]) errors.push(`${tw}: missing ${k}`);
  if (!DN.stages[t.stage]) errors.push(`${tw}: unknown stage "${t.stage}"`);
  if (!Array.isArray(t.topics) || !t.topics.length) { errors.push(`${tw}: no topics`); continue; }
  for (const p of t.topics) {
    const w = `${t.id}/${p.id}`;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id || '')) errors.push(`${w}: id must be kebab-case`);
    if (ids.has(p.id)) errors.push(`${w}: duplicate id (also in ${ids.get(p.id)})`);
    ids.set(p.id, t.id);
    if (!p.title) errors.push(`${w}: missing title`);
    if (!LEVELS.includes(p.level)) errors.push(`${w}: level must be 1-4`);
    checkMd(`${w} summary`, p.summary);
    for (const key of ['points', 'use', 'avoid']) (p[key] || []).forEach((x, i) => checkMd(`${w} ${key}[${i}]`, x));
    for (const key of ['tip', 'warn', 'real']) if (p[key] !== undefined) checkMd(`${w} ${key}`, p[key]);
    (p.qa || []).forEach((qa, i) => {
      if (!Array.isArray(qa) || qa.length !== 2) errors.push(`${w} qa[${i}]: must be [question, answer]`);
      else { checkMd(`${w} qa[${i}] q`, qa[0]); checkMd(`${w} qa[${i}] a`, qa[1]); qaCount++; }
    });
    if (!p.qa || !p.qa.length) warnings.push(`${w}: no flashcards (qa)`);
    if (!p.code) warnings.push(`${w}: no code sample`);
    const links = p.links || (DN.links || {})[p.id];
    if (!links || !links.length) errors.push(`${w}: no sources (add links in content/links.js)`);
    linkCount += (links || []).length;
    (links || []).forEach((l, i) => {
      if (!Array.isArray(l) || l.length !== 2 || typeof l[0] !== 'string' || !l[0].trim()) { errors.push(`${w} links[${i}]: must be [title, url]`); return; }
      try { if (new URL(l[1]).protocol !== 'https:') errors.push(`${w} links[${i}]: use https`); }
      catch { errors.push(`${w} links[${i}]: invalid URL "${l[1]}"`); }
    });
    [].concat(p.code || []).forEach((s, i) => checkCode(`${w} code[${i}]`, s));
    const deep = (DN.deep || {})[p.id];
    if (!deep) errors.push(`${w}: no deep dive (add it in content/deep-dive/)`);
    else {
      const details = deep.details || [];
      if (!details.length) errors.push(`${w}: deep dive has no details`);
      details.forEach((x, i) => { checkMd(`${w} details[${i}]`, x); if (typeof x === 'string') detailWords += x.split(/\s+/).length; });
      const ex = deep.examples || [];
      const pts = (p.points || []).length;
      if (ex.length !== pts) errors.push(`${w}: ${ex.length} examples for ${pts} key points (need one per point, same order)`);
      ex.forEach((x, i) => {
        const s = typeof x === 'string' ? { src: x } : x;
        if (!s || typeof s !== 'object') { errors.push(`${w} examples[${i}]: must be a code string or { lang, src }`); return; }
        exampleCount++;
        checkCode(`${w} examples[${i}]`, s);
      });
    }
    if (p.compare) {
      const c = p.compare;
      if (!c.title || !Array.isArray(c.head) || !Array.isArray(c.rows)) errors.push(`${w} compare: needs title, head and rows`);
      else {
        const cols = c.head.length;
        c.rows.forEach((r, i) => { if (r.length !== cols) errors.push(`${w} compare row ${i}: ${r.length} cells, expected ${cols}`); r.forEach((cell, j) => checkMd(`${w} compare[${i}][${j}]`, cell)); });
      }
      [c.intro, c.note].filter(Boolean).forEach((x) => checkMd(`${w} compare text`, x));
      [].concat(c.code || []).forEach((x, i) => checkCode(`${w} compare.code[${i}]`, x));
    }
    if (p.table) {
      const cols = p.table.head.length;
      p.table.rows.forEach((r, i) => { if (r.length !== cols) errors.push(`${w} table row ${i}: ${r.length} cells, expected ${cols}`); r.forEach((cell, j) => checkMd(`${w} table[${i}][${j}]`, cell)); });
    }
  }
}
for (const id of Object.keys(DN.links || {})) if (!ids.has(id)) errors.push(`content/links.js: "${id}" is not a topic id`);
for (const id of Object.keys(DN.deep || {})) if (!ids.has(id)) errors.push(`content/deep-dive: "${id}" is not a topic id`);
for (const t of DN.tracks) for (const p of t.topics) for (const r of p.related || []) {
  if (!ids.has(r)) errors.push(`${t.id}/${p.id}: related "${r}" does not exist`);
}

const topics = DN.tracks.reduce((n, t) => n + t.topics.length, 0);
console.log(`Tracks: ${DN.tracks.length}  Topics: ${topics}  Code samples: ${codeCount} (${exampleCount} key-point examples)  Flashcards: ${qaCount}  Sources: ${linkCount}  In-depth words: ${detailWords}`);
for (const t of DN.tracks) console.log(`  ${t.stage.padEnd(22)} ${t.title.padEnd(32)} ${t.topics.length}`);
if (warnings.length) { console.log(`\nWarnings (${warnings.length}):`); warnings.forEach((x) => console.log('  - ' + x)); }
if (errors.length) { console.log(`\nErrors (${errors.length}):`); errors.forEach((x) => console.log('  x ' + x)); process.exit(1); }
console.log('\nAll content is valid.');
