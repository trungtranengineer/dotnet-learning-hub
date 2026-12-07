/*
 * Tiny dependency-free syntax highlighter.
 * Each language is an ordered list of [tokenClass, RegExp]. Rules are merged
 * into one alternation; the first rule that matches at a position wins.
 * Rule sources must only use non-capturing groups.
 */
(() => {
  'use strict';

  const words = (list) => new RegExp('\\b(?:' + list.trim().split(/\s+/).join('|') + ')\\b');

  const CS_KEYWORDS = words(`
    abstract as async await base bool break byte case catch char checked class const continue
    decimal default delegate do double dynamic else enum event explicit extern false finally fixed
    float for foreach goto if implicit in int interface internal is lock long namespace new null
    object operator out override params private protected public readonly ref return sbyte sealed
    short sizeof stackalloc static string struct switch this throw true try typeof uint ulong
    unchecked unsafe ushort using var virtual void volatile while yield record init required get
    set value when where with and or not nameof global partial scoped nint nuint unmanaged notnull
    let from select group by into orderby join on equals ascending descending extension allows field`);

  const LANGS = {
    cs: [
      ['c', /\/\/[^\n]*|\/\*[\s\S]*?\*\//],
      ['s', /\$*"""[\s\S]*?"""|(?:\$@|@\$|@)"(?:[^"]|"")*"|\$?"(?:[^"\\\n]|\\.)*"(?:u8)?|'(?:[^'\\\n]|\\.){1,6}'/],
      ['p', /^[ \t]*#(?:region|endregion|if|else|elif|endif|define|undef|nullable|pragma|warning|error|line)\b[^\n]*/],
      ['n', /\b0[xX][\da-fA-F_]+[uUlL]*\b|\b0[bB][01_]+\b|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[fFdDmMuUlL]*\b/],
      ['k', CS_KEYWORDS],
      ['t', /(?<=\bnew\s+)[A-Z]\w*/],
      ['f', /\b[A-Za-z_]\w*(?=\s*(?:<[\w\s,.<>?\[\]]*>)?\s*\()/],
      ['t', /\b[A-Z]\w*\b/],
      ['o', /=>|\?\?=?|\?\.|::/]
    ],
    sh: [
      ['c', /(?:^|(?<=\s))#[^\n]*/],
      ['s', /"(?:[^"\\]|\\.)*"|'[^']*'/],
      ['p', /\$\{[^}]*\}|\$\w+/],
      ['f', /^[ \t]*(?:dotnet|docker|git|gh|npm|npx|az|kubectl|curl|cd|mkdir|export|echo|sudo|brew|winget|choco)\b/],
      ['k', /(?<=\s)--?[A-Za-z][\w-]*/],
      ['n', /\b\d+(?:\.\d+)*\b/]
    ],
    json: [
      ['c', /\/\/[^\n]*/],
      ['f', /"(?:[^"\\]|\\.)*"(?=\s*:)/],
      ['s', /"(?:[^"\\]|\\.)*"/],
      ['k', /\b(?:true|false|null)\b/],
      ['n', /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/]
    ],
    xml: [
      ['c', /<!--[\s\S]*?-->/],
      ['o', /<\/?|\/?>/],
      ['s', /"[^"]*"/],
      ['k', /(?<=<\/?)[\w:.-]+/],
      ['f', /\b[\w:.-]+(?==)/],
      ['p', /\$\([\w.]+\)/]
    ],
    yaml: [
      ['c', /(?:^|(?<=\s))#[^\n]*/],
      ['p', /\$\{\{[^}]*\}\}/],
      ['s', /"(?:[^"\\]|\\.)*"|'[^']*'/],
      ['f', /(?<=^[ \t]*(?:- )?)[\w.\/-]+(?=:(?:\s|$))/],
      ['k', /\b(?:true|false|null|yes|no)\b/],
      ['n', /\b\d+(?:\.\d+)*\b/]
    ],
    docker: [
      ['c', /^[ \t]*#[^\n]*/],
      ['k', /^[ \t]*(?:FROM|RUN|COPY|WORKDIR|ENV|EXPOSE|ENTRYPOINT|CMD|ARG|USER|LABEL|ADD|HEALTHCHECK|VOLUME)\b|\bAS\b/],
      ['s', /"(?:[^"\\]|\\.)*"|'[^']*'/],
      ['p', /--[\w-]+(?:=\S+)?|\$\{[^}]*\}|\$\w+/],
      ['n', /\b\d+(?:\.\d+)*\b/]
    ],
    sql: [
      ['c', /--[^\n]*/],
      ['s', /'(?:[^']|'')*'/],
      ['p', /@\w+/],
      ['k', words(`SELECT FROM WHERE AND OR NOT INSERT INTO VALUES UPDATE SET DELETE JOIN INNER LEFT RIGHT
        OUTER ON GROUP BY ORDER HAVING AS CREATE TABLE INDEX PRIMARY KEY FOREIGN REFERENCES NULL IS
        IN EXISTS TOP LIMIT OFFSET FETCH NEXT ROWS ONLY DISTINCT COUNT SUM AVG MIN MAX BEGIN COMMIT
        ROLLBACK TRANSACTION WITH UNION ALL CASE WHEN THEN ELSE END INT NVARCHAR VARCHAR BIT
        DATETIME2 ROWVERSION UNIQUEIDENTIFIER DEFAULT OUTPUT INSERTED DELETED MERGE USING MATCHED`)],
      ['n', /\b\d+(?:\.\d+)?\b/]
    ],
    il: [
      ['c', /\/\/[^\n]*|\bIL_[0-9a-f]{4}:/],
      ['p', /\.\w+/],
      ['k', words('public private hidebysig static instance cil managed int32 int64 bool string void class valuetype')],
      ['t', /\b[A-Z]\w*\b/],
      ['f', /\b[a-z]+(?:\.[a-z0-9]+)*\b/]
    ],
    asm: [
      ['c', /;[^\n]*/],
      ['f', /^[ \t]*[a-z]+\b/],
      ['k', /\b(?:[re]?[abcd]x|[re]?[sd]i|[re]?[sb]p|r\d+[dwb]?|[abcd]l|xmm\d+)\b/],
      ['n', /\b0x[\da-f]+\b|\b\d+\b/],
      ['o', /[\[\]+]/]
    ],
    text: []
  };

  const compiled = {};
  function compile(lang) {
    if (compiled[lang]) return compiled[lang];
    const rules = LANGS[lang] || [];
    const re = rules.length
      ? new RegExp(rules.map(([, r]) => '(' + r.source + ')').join('|'), 'gm')
      : null;
    return (compiled[lang] = { re, classes: rules.map(([k]) => k) });
  }

  const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

  /** Remove the first/last blank lines and the common indentation. */
  function clean(src) {
    const lines = String(src).replace(/\t/g, '    ').replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
    const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length);
    const cut = indents.length ? Math.min(...indents) : 0;
    return lines.map((l) => l.slice(cut)).join('\n');
  }

  function tokenize(src, lang) {
    const { re, classes } = compile(lang);
    if (!re) return [[null, src]];
    const out = [];
    let last = 0;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(src))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      if (m.index > last) out.push([null, src.slice(last, m.index)]);
      let cls = null;
      for (let i = 1; i < m.length; i++) {
        if (m[i] !== undefined) { cls = classes[i - 1]; break; }
      }
      out.push([cls, m[0]]);
      last = m.index + m[0].length;
    }
    if (last < src.length) out.push([null, src.slice(last)]);
    return out;
  }

  /** Returns HTML: one <span class="line"> per source line. */
  function render(src, lang = 'cs', alreadyClean = false) {
    const text = alreadyClean ? src : clean(src);
    const lines = [[]];
    for (const [cls, chunk] of tokenize(text, lang)) {
      chunk.split('\n').forEach((part, i) => {
        if (i > 0) lines.push([]);
        if (part) lines[lines.length - 1].push(cls ? `<span class="tk-${cls}">${esc(part)}</span>` : esc(part));
      });
    }
    return lines.map((l) => `<span class="line">${l.join('') || ' '}</span>`).join('');
  }

  window.HL = { render, clean, tokenize, languages: Object.keys(LANGS) };
})();
