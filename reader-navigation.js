function getReaderNeighbors(rows, record) {
  if (!["authorities", "regulations"].includes(record.section) || !record.collection) return {};
  const siblings = rows.filter(row => row.section === record.section &&
    row.collection === record.collection && row.authority === record.authority);
  const index = siblings.findIndex(row => row.id === record.id);
  return index < 0 ? {} : { previous: siblings[index - 1], next: siblings[index + 1] };
}

function readerNavigation(record, neighbors, recordHref, escape) {
  if (!neighbors.previous && !neighbors.next) return "";
  const unit = record.section === "regulations" ? "rule" : "section";
  const link = (target, forward) => {
    if (!target) return "";
    const direction = forward ? "Next" : "Previous";
    return '<a rel="' + (forward ? "next" : "prev") + '" href="' + escape(recordHref(target)) +
      '"><span class="reader-direction"><span aria-hidden="true">' + (forward ? "→" : "←") +
      '</span> ' + direction + ' ' + unit + '</span><strong>' + escape(target.citation) +
      '</strong><span class="reader-neighbor-title">' + escape(target.title) + '</span></a>';
  };
  return '<nav class="reader-neighbors" aria-label="Adjacent ' +
    (unit === "rule" ? "rules" : "sections") + '">' + link(neighbors.previous, false) +
    link(neighbors.next, true) + '</nav>';
}

// Offsets refer to the original HTML, in UTF-16. Keep the published text and its source IDs intact.
function readerOutline(html, record) {
  if (!["authorities", "regulations"].includes(record.section)) return [];
  const flat = record.section === "regulations" || record.id.startsWith("pl-104publ290-");
  const wrapperDepth = record.id.startsWith("pl-104publ290-") ? 1 : 0;
  const frames = [];
  const flatBlocks = [];
  const marks = [];
  const seen = new Set();
  const ambiguous = new Set();
  let excluded = 0;
  // eCFR paragraphs are flat. Inner roman (i), (v) and (x) also look like letters.
  // Accept the next printed alphabetical heading in sequence. Italicized inner numbers are a different tier.
  const nextLetter = (value) => {
    if (!value) return "a";
    const code = value.charCodeAt(0);
    return code === 122 ? "a".repeat(value.length + 1) : String.fromCharCode(code + 1).repeat(value.length);
  };
  const register = (path, start, token, block) => {
    const key = path.join("-");
    if (seen.has(key)) { ambiguous.add(key); return; }
    seen.add(key);
    marks.push({ path, start, end: start + token.length, blockStart: block.index, blockEnd: block.index + block[0].length });
  };
  const tags = /<(\/?)(div|details|table)\b[^>]*>/gi;
  for (const block of html.matchAll(tags)) {
    const [, closing, tag] = block;
    if (tag !== "div") { excluded += closing ? -1 : 1; continue; }
    if (closing) { frames.pop(); continue; }
    const parent = frames.at(-1);
    const depth = frames.length;
    const frame = {};
    frames.push(frame);
    if (excluded || (flat && depth !== wrapperDepth)) continue;
    // Act/USC numbers are bold labels in the source tree. An intervening unlabeled
    // block can contain quoted amendments and does not establish a citation hierarchy.
    const offset = block.index + block[0].length;
    const prefix = html.slice(offset, offset + 320);
    const lead = flat
      ? /^\s*((?:\([a-z0-9]+\)\s*)+)/.exec(prefix)
      : /^\s*<b(?:\s[^>]*)?>\s*((?:\([A-Za-z0-9]+\)\s*)+)/.exec(prefix);
    const tokens = [];
    if (lead) {
      const start = offset + lead[0].indexOf(lead[1]);
      for (const token of lead[1].matchAll(/\(([A-Za-z0-9]+)\)/g)) {
        tokens.push({ value: token[1], start: start + token.index, text: token[0] });
      }
      // Some CFR provisions print “(h) <i>Heading</i>—(1)” in one line.
      if (flat && tokens.length === 1 && /^[a-z]+$/.test(tokens[0].value)) {
        const inline = /^<i>[^<]+<\/i>\s*[.—–:-]\s*(\(1\))/.exec(prefix.slice(lead[0].length));
        if (inline) tokens.push({ value: "1", start: offset + lead[0].length + inline[0].lastIndexOf("(1)"), text: "(1)" });
      }
    }
    if (flat) { flatBlocks.push({ block, tokens }); continue; }
    if (parent && !parent.path) continue;
    let path = parent?.path || [];
    for (const token of tokens) {
      path = [...path, token.value];
      frame.path = path;
      register(path, token.start, token.text, block);
    }
  }

  let letter = "", lastNumber = 0, uncertain = false;
  for (let i = 0; i < flatBlocks.length; i++) {
    const { block, tokens } = flatBlocks[i];
    for (const [j, token] of tokens.entries()) {
      const value = token.value;
      if (value === nextLetter(letter)) {
        if (/^(?:i{1,3}|v|x{1,3})$/.test(value)) {
          // A roman subclause is printed at the same indentation as an alphabetic
          // heading. Look for its numbered child or the immediately following letter.
          const following = tokens[j + 1]?.value ?? flatBlocks[i + 1]?.tokens[0]?.value;
          if (following !== "1" && following !== nextLetter(value)) {
            const nextBlock = flatBlocks[i + 1]?.block;
            const child = nextBlock && /^\s*\((?:[A-Z]|<i>)/.test(html.slice(nextBlock.index + nextBlock[0].length, nextBlock.index + nextBlock[0].length + 30));
            if (!child && (!following || !/^[ivxlcdm]+$/.test(following))) uncertain = true;
            continue;
          }
        }
        letter = value;
        uncertain = false;
        lastNumber = 0;
        register([letter], token.start, token.text, block);
      } else if (uncertain && value === nextLetter(nextLetter(letter))) {
        // A missing or ambiguous heading must not attach later text to the last known letter.
        letter = value;
        uncertain = false;
        lastNumber = 0;
        register([letter], token.start, token.text, block);
      } else if (!uncertain && /^[1-9]\d*$/.test(value) && Number(value) === lastNumber + 1) {
        lastNumber = Number(value);
        register(letter ? [letter, value] : [value], token.start, token.text, block);
      } else break;
    }
  }
  return marks.filter(mark => !mark.path.some((_, i) => ambiguous.has(mark.path.slice(0, i + 1).join("-"))));
}

function readerSubsections(html, record, recordHref, escape) {
  const outline = readerOutline(html, record);
  if (!outline.length) return html;
  const groups = new Map();
  for (const mark of outline) {
    const parent = mark.path.slice(0, -1).join("-");
    if (!groups.has(parent)) groups.set(parent, []);
    const siblings = groups.get(parent);
    mark.index = siblings.length;
    siblings.push(mark);
  }
  const label = path => path.map(part => "(" + part + ")").join("");
  const anchor = path => "subsection-" + path.join("-");
  const parts = [];
  let offset = 0;
  for (const mark of outline) {
    const path = mark.path;
    const siblings = groups.get(path.slice(0, -1).join("-"));
    const unit = path.length === 1 && /^[a-z]+$/.test(path[0]) ? "subsection" : "paragraph";
    const link = (neighbor, forward) => {
      if (!neighbor) return "";
      const direction = forward ? "Next" : "Previous";
      const target = label(neighbor.path);
      return '<a href="' + escape(recordHref(record, anchor(neighbor.path))) + '" aria-label="' +
        direction + ' ' + unit + ' ' + target + '">' +
        (forward ? target + ' →' : '← ' + target) + '</a>';
    };
    const controls = link(siblings[mark.index - 1], false) + link(siblings[mark.index + 1], true);
    parts.push(html.slice(offset, mark.start), '<span class="reader-passage" tabindex="-1" id="passage-',
      anchor(path), '"><a class="reader-marker" aria-label="', unit === "subsection" ? "Subsection " : "Paragraph ",
      label(path), '" href="', escape(recordHref(record, anchor(path))), '">', html.slice(mark.start, mark.end), '</a>',
      controls ? '<span role="navigation" aria-label="Adjacent provisions for ' + label(path) +
        '" class="reader-subsections">' + controls + '</span>' : '', '</span>');
    offset = mark.end;
  }
  parts.push(html.slice(offset));
  return parts.join("");
}

export { getReaderNeighbors, readerNavigation, readerOutline, readerSubsections };
