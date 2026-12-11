"use strict";
const marks = {
  book: "M3 5c3.5-.9 6.4-.4 9 1.4 2.6-1.8 5.5-2.3 9-1.4v14c-3.5-.9-6.4-.4-9 1.4C9.4 18.6 6.5 18.1 3 19z M12 6.4v14",
  note: "M3 4h18v13H9l-5 4v-4H3z M7 9h10 M7 12h6",
  pen: "M4 16 16 4l4 4L8 20l-5 1z M13.5 6.5l4 4",
  user: "M12 3.7a3.7 3.7 0 1 0 .1 0z M4 21v-2a8 8 0 0 1 16 0v2",
  arrow: "M5 12h14 M14 7l5 5-5 5",
  down: "M7 10l5 5 5-5",
  external: "M8 5h11v11 M19 5 5 19",
  close: "M5 5l14 14 M19 5 5 19",
  link: "m9 14 6-6 M8 9l-3 3a4 4 0 0 0 6 6l3-3 M10 9l3-3a4 4 0 0 1 6 6l-3 3",
  plus: "M12 4v16 M4 12h16",
  search: "M10 3a7 7 0 1 0 .1 0z M15 15l6 6",
};
const ico = (k) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + marks[k] + '"/></svg>';
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const persons = [
  {
    id: "mara",
    name: "Mara Ellis",
    role: "Fund counsel",
    bio: "I read valuation provisions alongside the records that make board oversight possible.",
  },
  {
    id: "theo",
    name: "Theo Lin",
    role: "Investment management attorney",
    bio: "My notes focus on the relationship between statutory duties and implementing rules.",
  },
];
const examples = [
  {
    id: "n1",
    author: "mara",
    anchor: "v41b",
    tags: ["v41b", "r2rev", "r31a"],
    title: "Reading the definition beside the methodology rule",
    body: "When I read this clause, I keep Rule 2a-5(a)(2)(ii) open beside it. The statute supplies the good-faith language. The rule gives the reader a specific question to bring to the board materials: when did the valuation team last review the appropriateness and accuracy of the selected methodology?\n\nFor an example file, I would trace one investment across the methodology review and the records kept under Rule 31a-4(a). Seeing those materials together makes the relationship between the provisions easier to discuss.",
    date: "2026-12-08",
  },
  {
    id: "n2",
    author: "theo",
    anchor: "r2rev",
    tags: ["r2rev", "v41b"],
    title: "A question to carry into a methodology review",
    body: "The phrase “appropriateness and accuracy” prompts two different questions in my reading. Does the selected method still suit the holding? What evidence shows how it performed? I would bring both questions to a discussion of a methodology change.",
    date: "2026-12-07",
  },
];
const paths = new Map(chapters.flatMap((ch) => ch.parts.map((p) => [p.id, { p, ch }])));
const cn = (id) => chapters.find((ch) => ch.id === id);
const localKey = "regfund.open-treatise.beta.v1";
let store = { profile: null, notes: [], drafts: {} },
  persistent = true;
try {
  const obj = JSON.parse(localStorage.getItem(localKey) || "{}");
  if (obj.profile?.id === "local" && typeof obj.profile.name === "string")
    store.profile = obj.profile;
  if (Array.isArray(obj.notes))
    store.notes = obj.notes.filter(
      (n) =>
        n.author === "local" &&
        paths.has(n.anchor) &&
        Array.isArray(n.tags) &&
        typeof n.body === "string",
    );
  if (obj.drafts && typeof obj.drafts === "object") store.drafts = obj.drafts;
} catch {
  persistent = false;
}
const notes = () => [...store.notes, ...examples];
const people = () => (store.profile ? [store.profile, ...persons] : persons);
const person = (id) => people().find((a) => a.id === id);
const anchoredNotes = (id) => notes().filter((n) => n.anchor === id);
const passageNotes = (id) => notes().filter((n) => n.anchor === id || n.tags.includes(id));
const noteDate = (iso) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
const initials = (s) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join("");
const profileLink = (id) =>
  '<a href="#people/' + id + '">' + esc(person(id)?.name || "Reader") + "</a>";
const announce = (m) => {
  document.querySelector("#status").textContent = m;
};
function save() {
  try {
    localStorage.setItem(localKey, JSON.stringify(store));
    persistent = true;
  } catch {
    persistent = false;
    announce("Browser storage is unavailable. Your work will last for this session.");
  }
}
function locationParts() {
  const [path, tag] = location.hash.slice(1).split("?");
  const [view, id] = path.split("/");
  return { view: view || "read", id, tag: new URLSearchParams(tag).get("tag") || "" };
}
const content = document.querySelector("#content"),
  dialog = document.querySelector("#sheet"),
  inner = document.querySelector("#sheet-inner");
let lastTrigger = null,
  returnSelector = "",
  returnHash = "",
  currentAnchor = "";
function tableContents(selected) {
  const groups = ["Investment Company Act", "Implementing rules"];
  return groups
    .map(
      (g) =>
        "<h3>" +
        esc(g) +
        "</h3>" +
        chapters
          .filter((ch) => ch.group === g)
          .map(
            (ch) =>
              '<a href="#read/' +
              ch.id +
              '" ' +
              (selected === ch.id ? 'aria-current="page"' : "") +
              "><b>" +
              esc(ch.label) +
              "</b><span>" +
              esc(ch.name) +
              "</span></a>",
          )
          .join(""),
    )
    .join("");
}
function asQuote(s, word, hl) {
  const at = s.indexOf(word);
  if (at < 0 || !hl) return esc(s);
  return esc(s.slice(0, at)) + "<mark>" + esc(word) + "</mark>" + esc(s.slice(at + word.length));
}
function para(p) {
  const count = passageNotes(p.id).length;
  return (
    '<div class="para" id="para-' +
    p.id +
    '"><p><b class="marker">' +
    esc(p.marker) +
    "</b>" +
    asQuote(p.text, p.quote, count > 0) +
    '</p><button class="margin-btn ' +
    (count ? "active" : "") +
    '" data-thread="' +
    p.id +
    '" aria-label="' +
    esc(
      (count ? count + " " + (count === 1 ? "annotation" : "annotations") : "Annotate") +
        " on " +
        p.ref,
    ) +
    '">' +
    ico(count ? "note" : "plus") +
    (count ? "<span>" + count + "</span>" : "") +
    "</button></div>"
  );
}
const official = (url, label) =>
  '<a class="external" href="' +
  esc(url) +
  '" target="_blank" rel="noopener noreferrer">' +
  esc(label) +
  ico("external") +
  "</a>";
function reader(ch) {
  const active = ch.parts.find((p) => passageNotes(p.id).length) || ch.parts[0];
  const first = anchoredNotes(active.id)[0] || passageNotes(active.id)[0];
  const toc = tableContents(ch.id);
  return `<div class="reader-layout"><aside class="contents"><div class="rubric">${ico("book")} Contents</div>${toc}</aside>
 <details class="mobile-toc"><summary>${ico("book")} Contents <span>${esc(ch.label)}</span>${ico("down")}</summary><nav aria-label="Contents">${toc}</nav></details>
 <article class="reading"><header class="chapter-head"><div class="rubric">${esc(ch.fullname)}</div><h1>${esc(ch.name)}</h1>
 <div class="citation">${esc(ch.label)}<span>·</span>${esc(ch.cite)}</div></header>
 <div class="leaf"><div class="leaf-head"><span class="rubric">Official text · Selected excerpts</span>${official(ch.url, ch.source)}</div>
 ${ch.parts.map((p) => (ch.id === "value" && p.id === "v41a" ? '<details class="intervening"><summary>' + ico("down") + " Read paragraph (A)</summary>" + para(p) + "</details>" : para(p))).join("")}</div>
 <section class="related"><h2>Related authorities</h2>${ch.related
   .map((id) => {
     const r = cn(id);
     return (
       '<a href="#read/' +
       r.id +
       '"><span><b>' +
       esc(r.label) +
       "</b> " +
       esc(r.name) +
       "</span>" +
       ico("arrow") +
       "</a>"
     );
   })
   .join("")}
 <div class="release">${official("https://www.sec.gov/files/rules/final/2020/ic-34128.pdf", "SEC adopting release IC-34128")}</div></section></article>
 <aside class="margin"><div class="rubric">${ico("note")} In the margins</div>
 <p class="distinction">Contributor commentary</p>
 ${first ? `<button class="margin-card" data-thread="${active.id}" data-note="${esc(first.id)}"><span class="ref">${esc(active.ref)} · ${active.id === first.anchor ? "Anchored" : "Cross-referenced"}</span><strong>${esc(first.title)}</strong><span class="byline">${esc(person(first.author)?.name)} · ${first.author === "local" ? "Local profile" : "Fictional contributor"} ${ico("arrow")}</span></button>` : "<p class='no-margin'>This excerpt is open for its first annotation.</p>"}
 <button class="outline write" data-compose="${active.id}">${ico("pen")} Write an annotation</button></aside></div>`;
}
function badge(p) {
  return (
    '<span class="avatar ' +
    (p.id === "theo" ? "blue" : p.id === "local" ? "rust" : "") +
    '" aria-hidden="true">' +
    esc(initials(p.name)) +
    "</span>"
  );
}
function tagChip(id) {
  const q = paths.get(id);
  return q ? '<a class="tag" href="#notes?tag=' + id + '">' + esc(q.p.ref) + "</a>" : "";
}
function noteCard(n, full = false) {
  const p = person(n.author);
  if (!p) return "";
  const origin = paths.get(n.anchor);
  const summary = n.body.slice(0, 170) + (n.body.length > 170 ? "…" : "");
  return `<article class="note-card" id="note-${esc(n.id)}"><div class="identity">${badge(p)}<div>${profileLink(p.id)}<small>${p.id === "local" ? "Local profile" : "Fictional contributor"} · ${esc(noteDate(n.date))}</small></div></div>
 <h3>${full ? esc(n.title) : '<button data-thread="' + n.anchor + '" data-note="' + esc(n.id) + '">' + esc(n.title) + "</button>"}</h3>
 <p class="note-body">${esc(full ? n.body : summary)}</p><div class="tags">${n.tags.map(tagChip).join("")}</div>
 ${full ? "" : '<button class="quiet" data-thread="' + n.anchor + '" data-note="' + esc(n.id) + '">Read at ' + esc(origin.p.ref) + " " + ico("arrow") + "</button>"}</article>`;
}
function indexPage(tag) {
  const found = tag ? notes().filter((n) => n.tags.includes(tag)) : notes();
  return `<section class="directory"><div class="directory-head"><div class="rubric">Contributor commentary</div><h1>Annotation index</h1><p>Find notes by the provisions they discuss.</p></div>
 <label class="filter">Provision <select id="tag-filter"><option value="">All provisions</option>${[...paths].map(([id, { p }]) => '<option value="' + id + '" ' + (id === tag ? "selected" : "") + ">" + esc(p.ref) + "</option>").join("")}</select></label>
 <div class="result-count">${found.length} ${found.length === 1 ? "annotation" : "annotations"}</div>
 <div class="note-list">${found.map((n) => noteCard(n)).join("") || '<p class="blank">No annotations have tagged this provision.</p>'}</div></section>`;
}
function profiles(id) {
  const p = person(id);
  if (p) {
    const authored = notes().filter((n) => n.author === id);
    return `<section class="directory"><a class="quiet" href="#people">← All contributors</a><div class="profile-head">${badge(p)}<div><div class="rubric">${p.id === "local" ? "Your local profile" : "Fictional contributor"}</div><h1>${esc(p.name)}</h1><p>${esc(p.role)}</p></div></div><p class="bio">${esc(p.bio || "")}</p><h2>Annotations <span>${authored.length}</span></h2><div class="note-list">${authored.map((n) => noteCard(n)).join("") || '<p class="blank">This profile has no annotations yet.</p>'}</div></section>`;
  }
  return `<section class="directory"><div class="directory-head"><div class="rubric">Contributor directory</div><h1>Contributors</h1><p>Browse the sample authors and any profile you create in this browser.</p></div><div class="profile-list">${people()
    .map(
      (p) =>
        '<a href="#people/' +
        p.id +
        '">' +
        badge(p) +
        "<span><strong>" +
        esc(p.name) +
        "</strong><small>" +
        esc(p.role || "Treatise reader") + " · " + (p.id === "local" ? "Local profile" : "Fictional contributor") +
        "</small></span>" +
        ico("arrow") +
        "</a>",
    )
    .join("")}</div></section>`;
}
function render(focus = false) {
  const r = locationParts(),
    view = ["read", "notes", "people"].includes(r.view) ? r.view : "read";
  document.querySelectorAll("[data-view]").forEach((a) => {
    if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const account = document.querySelector("#account");
  account.innerHTML = ico("user") + "<span>" + esc(store.profile?.name || "Create local profile") + "</span>";
  content.innerHTML =
    view === "notes"
      ? indexPage(r.tag)
      : view === "people"
        ? profiles(r.id)
        : reader(cn(r.id) || chapters[0]);
  document.title =
    (view === "read"
      ? (cn(r.id) || chapters[0]).name
      : view === "notes"
        ? "Annotation index"
        : person(r.id)?.name || "Contributors") + " | Open Source Treatise (beta)";
  if (focus) {
    window.scrollTo(0, 0);
    content.focus({ preventScroll: true });
  }
}
function shell(title, body) {
  inner.innerHTML =
    '<div class="sheet-header"><div><div class="rubric">Open Source Treatise</div><h2 id="sheet-title">' +
    esc(title) +
    '</h2></div><button type="button" class="close" data-close aria-label="Close">' +
    ico("close") +
    "</button></div>" +
    body;
}
function openModal() {
  if (!dialog.open) {
    lastTrigger = document.activeElement;
    const data = lastTrigger?.dataset || {};
    returnSelector = lastTrigger?.id
      ? "#" + CSS.escape(lastTrigger.id)
      : data.thread
        ? '[data-thread="' +
          CSS.escape(data.thread) +
          '"]' +
          (data.note ? '[data-note="' + CSS.escape(data.note) + '"]' : "")
        : data.compose
          ? '[data-compose="' + CSS.escape(data.compose) + '"]'
          : "";
    returnHash = location.hash;
    dialog.showModal();
    document.body.classList.add("has-sheet");
  }
}
function focusSheet() {
  inner.querySelector("[data-close]")?.focus({ preventScroll: true });
}
function quoteBox(p, ch) {
  return `<div class="quote-box"><div class="quote-head"><span class="rubric">Anchored passage</span>${official(p.source || ch.url, ch.source)}</div><div class="ref">${esc(p.ref)} · ${esc(ch.cite)}</div><blockquote>${esc(p.quote)}</blockquote></div>`;
}
function thread(anchor, selected = "") {
  const route = paths.get(anchor);
  if (!route) return;
  const { p, ch } = route;
  currentAnchor = anchor;
  const siblings = anchoredNotes(anchor),
    linked = notes().filter((n) => n.anchor !== anchor && n.tags.includes(anchor));
  shell(
    "Passage annotations",
    quoteBox(p, ch) +
      `<div class="sheet-scroll"><div class="thread-lead"><h3>Contributor commentary</h3><span>${siblings.length} anchored</span></div>
 ${siblings.map((n) => noteCard(n, true)).join("") || '<p class="blank">No one has annotated this passage yet.</p>'}
 ${linked.length ? '<h3 class="cross-heading">Tagged from another passage</h3>' + linked.map((n) => noteCard(n)).join("") : ""}</div>
 <div class="sheet-foot"><button class="quiet" data-passage="${p.id}">Go to passage ${ico("arrow")}</button><button class="primary" data-compose="${p.id}">${ico("pen")} Write annotation</button></div>`,
  );
  openModal();
  focusSheet();
  if (selected) {
    const n = [...inner.querySelectorAll(".note-card")].find((x) => x.id === "note-" + selected);
    n?.scrollIntoView({ block: "nearest" });
  }
}
function field(label, id, value, max = "") {
  return (
    '<label class="field">' +
    esc(label) +
    '<input name="' +
    id +
    '" type="text" ' +
    (max ? 'maxlength="' + max + '" ' : "") +
    'required value="' +
    esc(value) +
    '"></label>'
  );
}
function profileEditor(after = "") {
  currentAnchor = after;
  shell(
    "Create a local profile",
    `<form id="profile-form" class="split-form"><div class="sheet-scroll"><p class="field-intro">Choose the byline for your notes. Your profile, drafts, and saved annotations stay in this browser.</p>
 ${field("Display name", "name", "", 80)}
 <label class="field">Role <span>(optional)</span><input name="role" maxlength="100" placeholder="e.g. Fund counsel"></label>
 <label class="field">About <span>(optional)</span><textarea name="bio" rows="3" maxlength="600"></textarea></label></div>
 <div class="sheet-foot"><button type="button" class="quiet" ${after ? 'data-thread="' + after + '"' : "data-close"}>${after ? "Back to passage" : "Cancel"}</button><button class="primary" type="submit">Create local profile</button></div></form>`,
  );
  openModal();
  inner.querySelector('[name="name"]').focus({ preventScroll: true });
}
function compose(anchor) {
  const route = paths.get(anchor);
  if (!route) return;
  if (!store.profile) {
    profileEditor(anchor);
    return;
  }
  const { p, ch } = route;
  currentAnchor = anchor;
  const draft = store.drafts[anchor] || { title: "", body: "", tags: [anchor] };
  shell(
    "Write an annotation",
    quoteBox(p, ch) +
      `<form id="note-form" class="split-form"><div class="sheet-scroll"><div class="compose-by">Writing as <strong>${esc(store.profile.name)}</strong></div>${field("Title", "title", draft.title, 180)}
 <label class="field">Annotation<textarea name="body" rows="8" required placeholder="Write your commentary…">${esc(draft.body)}</textarea></label>
 <fieldset><legend>Tagged provisions</legend><p>The anchored passage is included. Select any other statutes or rules discussed in your note.</p>
 ${[...paths].map(([id, { p, ch }]) => '<label class="check"><input type="checkbox" name="tags" value="' + id + '" ' + (id === anchor ? "checked disabled" : draft.tags.includes(id) ? "checked" : "") + "><span>" + esc(p.ref) + "</span></label>").join("")}</fieldset></div>
 <div class="sheet-foot"><span id="draft-state">${persistent ? "Local draft" : "Session draft"}</span><button type="submit" class="primary">Save in this browser ${ico("arrow")}</button></div></form>`,
  );
  openModal();
  focusSheet();
}
function keepDraft(f) {
  const anchor = currentAnchor;
  const data = new FormData(f);
  const draft = {
    title: data.get("title"),
    body: data.get("body"),
    tags: [...new Set([anchor, ...data.getAll("tags")])],
  };
  store.drafts[anchor] = draft;
  save();
  const state = document.querySelector("#draft-state");
  if (state)
    state.textContent = persistent ? "Draft saved in this browser" : "Draft kept for this session";
  return draft;
}
function goPassage(anchor) {
  const route = paths.get(anchor);
  if (!route) return;
  if (dialog.open) {
    lastTrigger = null;
    returnSelector = "";
    returnHash = null;
    dialog.close();
  }
  const hash = "#read/" + route.ch.id;
  const reveal = () => {
    const el = document.getElementById("para-" + anchor);
    const fold = el?.closest("details");
    if (fold) fold.open = true;
    el?.scrollIntoView({ block: "center" });
    el?.querySelector("button")?.focus({ preventScroll: true });
  };
  if (location.hash === hash) reveal();
  else {
    window.addEventListener("hashchange", reveal, { once: true });
    location.hash = hash;
  }
}
dialog.addEventListener("close", () => {
  document.body.classList.remove("has-sheet");
  currentAnchor = "";
  if (returnHash === location.hash) {
    const target = lastTrigger?.isConnected
      ? lastTrigger
      : (returnSelector ? document.querySelector(returnSelector) : null) || content;
    const fold = target?.closest(".intervening");
    if (fold) fold.open = true;
    target?.focus({ preventScroll: true });
  }
  lastTrigger = null;
  returnSelector = "";
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      dialog.close();
  }
});
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("button,a");
  if (!el) return;
  if (el.closest("dialog") && el.matches('a[href^="#"]')) {
    dialog.close();
    return;
  }
  if (el.id === "account") {
    if (store.profile) location.hash = "people/local";
    else profileEditor();
    return;
  }
  if (el.hasAttribute("data-close")) {
    dialog.close();
    return;
  }
  if (el.dataset.thread) {
    thread(el.dataset.thread, el.dataset.note);
    return;
  }
  if (el.dataset.compose) {
    compose(el.dataset.compose);
    return;
  }
  if (el.dataset.passage) goPassage(el.dataset.passage);
});
document.addEventListener("input", (ev) => {
  if (ev.target.form?.id === "note-form") keepDraft(ev.target.form);
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "tag-filter")
    location.hash = "notes" + (ev.target.value ? "?tag=" + ev.target.value : "");
});
document.addEventListener("submit", (ev) => {
  const f = ev.target;
  if (!["profile-form", "note-form"].includes(f.id)) return;
  ev.preventDefault();
  const data = new FormData(f);
  for (const name of f.id === "profile-form" ? ["name"] : ["title", "body"]) {
    const input = f.elements.namedItem(name);
    if (!input.value.trim()) {
      input.setCustomValidity("Enter text to continue.");
      input.reportValidity();
      input.setCustomValidity("");
      return;
    }
  }
  if (f.id === "profile-form") {
    const after = currentAnchor;
    store.profile = {
      id: "local",
      name: data.get("name").trim(),
      role: data.get("role").trim() || "Treatise reader",
      bio: data.get("bio").trim(),
    };
    save();
    render();
    if (after) compose(after);
    else {
      dialog.close();
      location.hash = "people/local";
    }
    return;
  }
  const anchor = currentAnchor,
    draft = keepDraft(f);
  const entry = {
    id:
      "local-" +
      (globalThis.crypto?.randomUUID?.() ||
        String(Date.now()) + "-" + Math.random().toString(36).slice(2)),
    author: "local",
    anchor,
    tags: draft.tags,
    title: draft.title.trim(),
    body: draft.body.trim(),
    date: new Date().toISOString(),
  };
  store.notes.unshift(entry);
  delete store.drafts[anchor];
  save();
  render();
  thread(anchor, entry.id);
  announce(
    persistent ? "Annotation saved in this browser." : "Annotation kept for this session.",
  );
});
window.addEventListener("hashchange", () => {
  if (dialog.open) dialog.close();
  render(true);
});
render();
