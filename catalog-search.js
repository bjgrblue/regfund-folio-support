// Read the edition's shared index only when a reader searches. Body terms are requested by bucket.
const jsonFiles = new Map();
const prepared = new WeakMap();

function load(path) {
  if (!jsonFiles.has(path)) {
    const promise = fetch(path).then(response => {
      if (!response.ok) throw new Error("Could not load research search data.");
      return response.json();
    }).catch(error => { jsonFiles.delete(path); throw error; });
    jsonFiles.set(path, promise);
  }
  return jsonFiles.get(path);
}

function normalize(value) {
  return String(value ?? "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[–—−]/g, "-").replace(/\bu\.?\s*s\.?\s*c\.?\b/g, "usc")
    .replace(/\b(?:c\.?\s*f\.?\s*r\.?|fcr)\b/g, "cfr")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function prepare(record) {
  if (!prepared.has(record)) {
    const title = normalize(record.title), citation = normalize(record.citation);
    const fields = [record.id, record.title, record.citation, record.summary, record.formalTitle, record.authority,
      record.collection, record.kind, record.stage, record.source, record.category, record.cik, record.series,
      record.listedReason, ...(record.tags || []), ...(record.statutes || []), ...(record.vehicles || []), ...(record.listedVehicles || []),
      ...(record.labels || []).map(x => x.value), ...(record.links || []).map(x => x.title)];
    const words = normalize(fields.filter(Boolean).join(" "));
    prepared.set(record, {title, citation, words, wordSet: new Set(words.split(" "))});
  }
  return prepared.get(record);
}

function bucket(term) {
  const chars = [...term];
  return String((chars[0].codePointAt(0) * 31 + (chars[1]?.codePointAt(0) || 0)) % 127);
}

function citationKey(raw) {
  const query = raw.trim().toLowerCase().replace(/[–—−]/g, "-")
    .replace(/\s+\([^()]*act[^()]*\)\s*$/i,"")
    .replace(/\bc\.?\s*f\.?\s*r\.?|\bfcr/g,"cfr")
    .replace(/\bu\.?\s*s\.?\s*c\.?/g,"usc");
  const shorthand = query.match(/^(?:rule\s+)?(\d+[a-z][a-z\d]*-\d+)$/);
  if (shorthand) return "cfr-270." + shorthand[1];
  const cfr = query.match(/^(?:(?:17\s*)?cfr\s*)?(?:§\s*)?(\d+\.[a-z\d()-]+)$/);
  if (cfr) return "cfr-" + cfr[1];
  const usc = query.match(/^(\d+)\s*usc\s*§?\s*([a-z\d-]+)(?:\s*\([a-z\d]+\))*$/);
  if (usc) return "usc-" + usc[1] + "-" + usc[2];
  const section = query.match(/^(?:(?:1940 act|investment company act(?: of 1940)?|ica)\s*)?(?:section|sec\.|§)\s*(\d+[a-z]?)(?:\s*\([a-z\d]+\))*$/);
  return section ? "act-1879-" + section[1] : "";
}

async function postings(term, bucketPaths, readJson) {
  const path = bucketPaths[bucket(term)];
  const matches = new Set();
  if (!path) return matches;
  const terms = await readJson(path);
  // The native linked-source index accepts token prefixes. Every term of two or
  // more characters that shares this prefix lives in this same bucket.
  const keys = term.length > 1 ? Object.keys(terms).filter(key => key.startsWith(term))
    : (Object.hasOwn(terms,term) ? [term] : []);
  for (const key of keys) {
    let index = -1;
    for (const delta of terms[key]) { index += delta; matches.add(index); }
  }
  return matches;
}

/** Search citation, title, metadata, provision text, archived documents, and indexed linked-source terms. */
export async function searchCatalog(catalog, query, {limit = 60, section = null, readJson = load} = {}) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const terms = [...new Set(phrase.split(" "))];
  const [records, paths] = await Promise.all([readJson(catalog.search.index), readJson(catalog.search.terms)]);
  const bodies = await Promise.all(terms.map(term => postings(term, paths, readJson)));
  const exactId = citationKey(query);
  const results = [];
  records.forEach((record,index) => {
    if (section && record.section !== section) return;
    const data = prepare(record);
    const direct = exactId && record.id.toLowerCase() === exactId;
    let score = direct ? 1000 : 0;
    if (!direct) {
      for (let i=0;i<terms.length;i++) {
        const term = terms[i];
        if (data.wordSet.has(term)) score += 8;
        else if (bodies[i].has(index)) score += 2;
        else if (term.length >= 3 && data.words.includes(" " + term)) score += 1;
        else return;
      }
    }
    if (data.title === phrase || data.citation === phrase) score += 200;
    else if (data.title.includes(phrase) || data.citation.includes(phrase)) score += 75;
    if (data.words.includes(phrase)) score += 12;
    results.push({score,index,record});
  });
  return results.sort((a,b) => b.score-a.score || a.index-b.index).slice(0,limit).map(r=>r.record);
}
