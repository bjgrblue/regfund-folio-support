import { getReaderNeighbors, readerNavigation, readerSubsections } from "./reader-navigation.js?v=520788e2cce0";

const app = document.querySelector("#main");
const status = document.querySelector("#announce");
const pathRoutes = document.documentElement.dataset.routes === "paths";
const pageSize = 40;
const appBase = new URL(".", import.meta.url);
const localKey = "regfund.web.saved.v1";
const favoriteFundPrefix = "regfund.web.favorite.v1.";
const color = {
  news: "#b76346",
  rulemaking: "#47759b",
  orders: "#80648a",
  transactions: "#978144",
  history: "#846e54",
};
const fundAccent = new Map([
  ["Equity", "#216548"],
  ["Money market", "#006B70"],
  ["Fixed income", "#315A8A"],
  ["Private credit", "#934325"],
  ["Municipal bonds", "#56651E"],
  ["Mixed assets", "#714C85"],
  ["Pooled funds", "#944665"],
  ["Target date", "#865511"],
  ["Cash and short-term", "#32697C"],
]);
const webIds = { rules: "rulemaking" };
const labels = {
  home: "Research desk",
  library: "Library",
  authorities: "Core Authorities",
  regulations: "Rules and Regulations",
  sources: "Linked Sources",
  activity: "Recent activity",
  search: "Search",
  proposals: "Proposal history",
};
const descriptions = {
  library: "Browse statutory provisions, regulations, and the guidance linked from them.",
  authorities:
    "Browse the federal statutes affecting registered funds and business development companies.",
  regulations: "Read the regulations and find the federal securities laws they implement.",
  sources: "Read guidance, interpretive releases, correspondence, and other linked materials.",
  rulemaking:
    "Review SEC proposals and adoptions from the past twelve months, with related releases, fact sheets, and press materials.",
  history:
    "Explore enactments and amendments to the core statutes by year and follow the congressional record.",
  proposals:
    "Trace distinct SEC proposals by vehicle, then open the release and its related documents.",
  news: "Follow developments affecting registered funds and business development companies.",
  forms: "Read official SEC forms and instructions for mutual funds, closed-end funds and business development companies.",
  filings:
    "Open the SEC’s filing search for a mutual fund, closed-end fund, or business development company.",
  funds:
    "Browse mutual funds, closed-end funds and BDCs ranked within each vehicle by reported net assets.",
  transactions:
    "Follow fund mergers and reorganizations through announcements, proxy statements, and related filings.",
  orders: "Read granted relief through the underlying applications, notices, and final orders.",
  saved: "Records you’ve bookmarked in this browser.",
  activity:
    "Browse the latest items across News, Rulemaking, Recent Transactions, and Recent Exemptive Orders.",
};
const icons = {
  home: "M3 10.5 12 3l9 7.5 M5.5 9v11h5v-6h3v6h5V9",
  library: "M4 4h4v16H4z M10 4h4v16h-4z M16 5l3-1 4 15-3 1z",
  authorities:
    "M3 4.5c3.4-.8 5.8-.4 9 1.7 3.2-2.1 5.6-2.5 9-1.7v14.8c-3.2-.8-5.8-.4-9 1.6-3.2-2-5.8-2.4-9-1.6z M12 6.2v14",
  regulations: "M5 4h13a1.5 1.5 0 0 1 1.5 1.5V21H7a2 2 0 0 1-2-2z M5 17h14 M8.5 8h7 M8.5 11.5h5",
  sources:
    "M9.2 8.5l2.6-2.6a4.3 4.3 0 0 1 6.1 6.1l-2.3 2.3 M14.8 15.5l-2.6 2.6a4.3 4.3 0 0 1-6.1-6.1l2.3-2.3 M8.7 15.3l6.6-6.6",
  news: "M3 6h14v14H5a2 2 0 0 1-2-2z M17 9h4v9a2 2 0 0 1-2 2h-2 M6 9h8 M6 12h3v3H6z M11.5 12H14 M11.5 15H14 M6 17.5h8",
  rulemaking: "M2 9l10-6 10 6z M5 11v7 M10 11v7 M14 11v7 M19 11v7 M3 20h18",
  history: "M4 6h16v15H4z M7 3v5 M17 3v5 M4 11h16 M8 15h2 M13 15h2",
  forms: "M5 3h9l5 5v13H5z M14 3v6h5 M8 12h2m2 0h4 M8 16h2m2 0h4",
  filings: "M4 3h10l4 4v4 M14 3v5h4 M4 3v17h7 M10 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M17 16l4 5",
  funds: "M3 3v17h18 M7 16v-5 M12 16V7 M17 16v-7",
  star: "m12 3 2.8 5.7 6.3.9-4.55 4.45 1.08 6.28L12 17.36l-5.63 2.97 1.08-6.28L2.9 9.6l6.3-.9z",
  transactions: "M4 4l5 5v4l5 5h6 M4 19l5-5 M14 5h6v6 M20 5l-8 8 M16 15l4 3-4 3",
  orders:
    "M12 2.8l2.5 2 3.3.1 1 3.1 2 2.6-1.4 3 .2 3.2-3 1.4-2.1 2.6-3.3-.7-3.2.7-2.2-2.6-3-1.4.3-3.2-1.4-3 2-2.6 1-3.1 3.3-.1z M8.2 11.9l2.5 2.7 5.2-5.5",
  saved: "M6 3.5h12v17l-6-4-6 4z",
  search: "M10.5 3.5a7 7 0 1 0 0 14a7 7 0 1 0 0-14 M16 16l5 5",
  arrow: "M4 12h15 M14 7l5 5-5 5",
  chev: "M7 10l5 5 5-5",
  right: "M9 5l7 7-7 7",
  external: "M6 18 18 6 M7 6h11v11",
  menu: "M3.5 6h17 M3.5 12h17 M3.5 18h17",
  close: "M5 5l14 14 M19 5 5 19",
  save: "M6 3.5h12v17l-6-4-6 4z",
  download: "M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4",
  check: "M4 12.5 9.5 18 20 6",
  clock: "M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19 M12 6v6l4 2",
  activity: "M2 13h5l2.4-6 4.4 11 3-7 1 2H22",
};
const icon = (name, size = "") =>
  '<svg class="ico ' +
  size +
  '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' +
  (icons[name] || icons.library) +
  '"></path></svg>';
const e = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const num = (n) => Number(n || 0).toLocaleString("en-US");
const humanDate = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || "");
  return m
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(m[0] + "T00:00:00Z"))
    : "";
};
const safeUrl = (raw) => {
  try {
    const u = new URL(raw);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
function href(key, args = {}) {
  const params = new URLSearchParams(Object.entries(args).filter(([, value]) => value != null && value !== ""));
  if (!pathRoutes) return "#" + key + (params.size ? "?" + params : "");
  if (key === "read") {
    const path = "/read/" + encodeURIComponent(args.s) + "/" + encodeURIComponent(args.id) + "/";
    return path + (args.anchor ? "#passage-" + encodeURIComponent(args.anchor) : "");
  }
  const path = key === "home" ? "/" : "/" + key + "/";
  const page = Number(params.get("page"));
  params.delete("page");
  // The public page number belongs in the URL. Search and filter terms stay in the fragment.
  return path + (Number.isSafeInteger(page) && page > 1 ? "?page=" + page : "") +
    (params.size ? "#" + params : "");
}
function legacyRoute() {
  const match = /^#([a-z]+)(?:\?(.*))?$/.exec(location.hash);
  if (!match || (!["home", "read", "search"].includes(match[1]) && !Object.hasOwn(descriptions, match[1]))) return null;
  return {key: match[1], params: Object.fromEntries(new URLSearchParams(match[2]))};
}
function currentRoute() {
  if (!pathRoutes) return legacyRoute() || {key: "home", params: {}};
  const [key = "home", section, id] = location.pathname.split("/").filter(Boolean);
  const fragment = location.hash.slice(1);
  if (key === "read") {
    let anchor = "";
    if (fragment.startsWith("passage-")) {
      try { anchor = decodeURIComponent(fragment.slice(8)); } catch { /* Malformed text fragment. */ }
    }
    return {key, params: {s: decodeURIComponent(section || ""), id: decodeURIComponent(id || ""), anchor}};
  }
  const params = fragment.includes("=") ? Object.fromEntries(new URLSearchParams(fragment)) : {};
  const page = new URLSearchParams(location.search).get("page");
  if (page) params.page = page;
  return {key, params};
}
function openLegacyRoute() {
  const route = pathRoutes && legacyRoute();
  if (!route) return false;
  if (route.key === "read" && (!route.params.id || !route.params.s)) return false;
  // A full navigation obtains the corresponding public document and its metadata.
  location.replace(href(route.key, route.params));
  return true;
}
const recordHref = (r, anchor = "") => href("read", { s: r.section, id: r.id, anchor });
function link(id, text, cls = "", args = {}) {
  return '<a class="' + cls + '" href="' + e(href(id, args)) + '">' + text + "</a>";
}
const sourceLink = (url, text, cls = "") =>
  safeUrl(url)
    ? '<a class="' +
      cls +
      '" href="' +
      e(safeUrl(url)) +
      '" target="_blank" rel="noopener noreferrer">' +
      e(text) +
      " " +
      icon("external", "small") +
      "</a>"
    : "";
let catalog = null,
  menuEntries = [],
  pageToken = 0,
  currentQuery = "",
  sectionFilters = {},
  maxShown = pageSize,
  activeRecord = null,
  lastChecked = 0,
  refreshJob = null,
  readCache = new Map(),
  searchJob = null,
  localSaved = {};
try {
  const s = JSON.parse(localStorage.getItem(localKey) || "{}");
  if (s && typeof s === "object" && !Array.isArray(s)) localSaved = s;
} catch {}
const favoriteFunds = new Set();
try {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(favoriteFundPrefix) && localStorage.getItem(key) === "1")
      favoriteFunds.add(key.slice(favoriteFundPrefix.length));
  }
} catch {}
function title(k) {
  return menuEntries.find((entry) => entry.id === k)?.title || labels[k] || k;
}
function sectionLabel(id) {
  return { orders: "Exemptive orders", transactions: "Transactions" }[id] || title(id);
}
function meta(r) {
  const tone = r.section === "funds"
    ? (fundAccent.get(r.category) ?? "#5D6467")
    : (color[r.section] || "#52734e");
  return (
    '<span class="kind"><i class="dot" style="--tone:' +
    tone +
    '"></i>' +
    e(sectionLabel(r.section)) +
    "</span>" +
    (r.section !== "funds" && r.date
      ? ' <span aria-hidden="true">·</span> <time datetime="' +
        e(r.date) +
        '">' +
        e(humanDate(r.date)) +
        "</time>"
      : "")
  );
}
function citation(r) {
  return (
    r.citation +
    (r.citation && r.authority && !r.citation.includes(r.authority) ? " (" + r.authority + ")" : "")
  );
}
function renderMenus() {
  const route = currentRoute(),
    active = route.key === "read" ? route.params.s : route.key;
  const rest = menuEntries.filter((x) => !["library", "rulemaking", "news"].includes(x.id));
  const primary = [
    ["home", "Home"],
    ["library", title("library")],
    ["news", title("news")],
    ["rulemaking", title("rulemaking")],
  ];
  const isHere = (k) =>
    k === active ||
    (k === "library" && ["authorities", "regulations", "sources"].includes(active)) ||
    (k === "history" && active === "proposals");
  const navLink = (k, t, cls, withIcon) =>
    '<a class="' +
    cls +
    '" href="' +
    e(href(k)) +
    '"' +
    (isHere(k) ? ' aria-current="page"' : "") +
    ">" +
    (withIcon ? icon(k) : "") +
    e(t) +
    "</a>";
  document.querySelector("#topnav").innerHTML =
    primary.map(([k, t]) => navLink(k, t, "nav-item", false)).join("") +
    '<div class="nav-wrap"><button class="nav-item" id="more-nav" type="button" aria-expanded="false" aria-controls="more-sections">More ' +
    icon("chev", "small") +
    '</button><div id="more-sections" class="popover" hidden>' +
    rest.map((x) => navLink(x.id, x.title, "", true)).join("") +
    "</div></div>";
  document.querySelector("#mobile-nav").innerHTML =
    '<div class="mobile-grid">' +
    [["home", "Home"], ...menuEntries.map((x) => [x.id, x.title])]
      .map(([k, t]) => navLink(k, t, "", true))
      .join("") +
    "</div>";
  closeMenus();
}
function closeMenus() {
  const m = document.querySelector("#more-nav");
  if (m) m.setAttribute("aria-expanded", "false");
  const p = document.querySelector("#more-sections");
  if (p) p.hidden = true;
  document.querySelector("#mobile-nav").hidden = true;
  const toggle = document.querySelector("#nav-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Open navigation");
  toggle.innerHTML = icon("menu");
}
function announce(t) {
  status.textContent = t;
}
function searchForm(value = "", onHome = false) {
  return (
    '<form class="search" id="search-form" role="search">' +
    icon("search") +
    '<label class="sr-only" for="global-query">Search RegFund</label><input id="global-query" type="search" name="q" placeholder="' +
    (onHome ? "Search all of RegFund" : "Search the research library") +
    '" value="' +
    e(value) +
    '" autocomplete="off" enterkeyhint="search" required><button type="submit">Search</button></form>'
  );
}
const cardInfo = [
  ["authorities", "provisions", "authorities", ""],
  ["regulations", "regulations", "regulations", "rules"],
  ["sources", "sources", "sources", "sources"],
];
function libraryCards() {
  return (
    '<div class="cards">' +
    cardInfo
      .map(([k, unit, art, c]) =>
        link(
          k,
          '<span class="tile-art ' +
            c +
            '">' +
            icon(art, "big") +
            '</span><span><span class="card-title">' +
            e(title(k)) +
            '</span><span class="card-note">' +
            num(catalog.counts[k]) +
            " " +
            unit +
            '</span></span><span class="card-arrow">' +
            icon("right", "small") +
            "</span>",
          "resource-card",
        ),
      )
      .join("") +
    "</div>"
  );
}
function nyDate() {
  const bits = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return [bits.year, bits.month, bits.day].join("-");
}
function activeRows(rows, day = nyDate()) {
  return rows.filter((x) => !x.expires || day < x.expires);
}
function home() {
  const shortcuts = ["authorities", "regulations"]
    .map((id) => link(id, e(title(id)) + icon("right", "small")))
    .join("");
  const sections = menuEntries
    .map(({ id, title: caption }) =>
      link(
        id,
        `<span class="shelf-icon">${icon(id)}</span><span>${e(caption)}</span>`,
        "shelf-link shelf-" + id,
      ),
    )
    .join("");
  return `<section class="home-screen" aria-labelledby="home-title">
    <div class="home-search">
      <h1 id="home-title"><img src="${new URL("assets/regfund-mark.png", appBase).pathname}" width="84" height="84" alt="">RegFund</h1>
      ${searchForm("", true)}
      <nav class="library-shortcuts" aria-labelledby="home-library-title"><h2 id="home-library-title">Research library</h2>${shortcuts}</nav>
    </div>
    <nav class="home-shelves" aria-labelledby="browse-title">
      <h2 id="browse-title">Browse sections</h2>
      <div class="shelf-row">${sections}</div>
    </nav>
  </section>`;
}
const crumbs = (parts) =>
  '<nav class="crumbs" aria-label="Breadcrumb">' +
  link("home", "Home") +
  parts
    .map(
      ([k, t]) =>
        icon("right", "small") +
        (k ? link(k, e(t)) : '<span aria-current="page">' + e(t) + "</span>"),
    )
    .join("") +
  "</nav>";
function intro(k) {
  const tabNav = ["history", "proposals"].includes(k)
    ? '<nav class="mode-tabs" aria-label="History view">' +
      [
        ["history", "Statutory amendments"],
        ["proposals", "Rule proposals"],
      ]
        .map(
          ([id, t]) =>
            '<a class="pill" href="' +
            href(id) +
            '"' +
            (k === id ? ' aria-current="page"' : "") +
            ">" +
            t +
            "</a>",
        )
        .join("") +
      "</nav>"
    : "";
  return (
    '<div class="page-intro"><h1>' +
    e(title(k)) +
    "</h1>" +
    (descriptions[k] ? '<p class="page-lead">' + e(descriptions[k]) + "</p>" : "") +
    (k === "funds" && catalog.fundEdition?.cutoff
      ? '<p class="formal">Directory cutoff ' +
        e(humanDate(catalog.fundEdition.cutoff)) +
        ". Select a fund to open its EDGAR filings. Star a fund to keep it at the top in this browser.</p>"
      : "") +
    tabNav +
    "</div>"
  );
}
function page(k, content) {
  const path = (
    ["authorities", "regulations", "sources"].includes(k) ? [["library", title("library")]] : []
  ).concat([[null, title(k)]]);
  return '<div class="wrap page">' + crumbs(path) + intro(k) + content + "</div>";
}
function libraryOverview() {
  const lawDate = humanDate(catalog.libraryEdition?.retrieved);
  const historyDate = humanDate(catalog.amendmentEdition?.through);
  const dates = [
    ["Legal library retrieved", lawDate],
    ["Statutory amendments through", historyDate],
    ["Fund directory cutoff", humanDate(catalog.fundEdition?.cutoff)],
  ].filter(([, date]) => date);
  const edition = dates
    .map(([label, date]) => `<div><dt>${e(label)}</dt><dd>${e(date)}</dd></div>`)
    .join("");
  return `<div class="library-home">${libraryCards()}</div>
    <section class="library-guide"><h2>Following a citation</h2><p>Open a provision and select an underlined passage to read the linked adopting release or guidance. Previous and Next open the neighboring section or rule. Select a paragraph number or subsection letter to browse its neighbors. Use <a href="${href("sources")}">Linked Sources</a> to search the indexed materials. Each record includes a link to the publisher’s original.</p>
    <h2>Sources and editions</h2><dl class="detail-labels">${edition}</dl></section>`;
}
function pending() {
  return '<p class="empty" role="status">Loading records…</p>';
}
function readJson(path) {
  if (!readCache.has(path)) {
    const promise = fetch(new URL(path, appBase))
      .then((r) => {
        if (!r.ok) throw new Error("Research file unavailable");
        return r.json();
      })
      .catch((err) => {
        readCache.delete(path);
        throw err;
      });
    readCache.set(path, promise);
  }
  return readCache.get(path);
}
function records(k) {
  return Object.hasOwn(catalog.sections, k)
    ? readJson(catalog.sections[k].path)
    : Promise.resolve([]);
}
const options = (arr) =>
  [...new Set(arr.filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), undefined, { numeric: true }),
  );
function select(label, key, values, placeholder) {
  if (!values.length) return "";
  return (
    "<label><span>" +
    e(label) +
    '</span><select data-filter="' +
    key +
    '"><option value="">' +
    e(placeholder) +
    "</option>" +
    values
      .map(
        (v) =>
          '<option value="' +
          e(v) +
          '"' +
          (sectionFilters[key] === String(v) ? " selected" : "") +
          ">" +
          e(v) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function categoryField(k) {
  return k === "regulations"
    ? "statutes"
    : k === "authorities"
      ? "authority"
      : k === "funds"
        ? "category"
        : k === "history"
          ? "tags"
          : "kind";
}
function matches(row, field, value) {
  if (!value) return true;
  const v = row[field];
  return Array.isArray(v) ? v.includes(value) : String(v ?? "") === String(value);
}
const norm = (s) =>
  String(s || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
function filterList(rows, k, ignoreYear = false) {
  const q = norm(sectionFilters.q).trim();
  const useIndex = usesSectionIndex(k) && Boolean(q);
  return rows.filter(
    (r) =>
      (useIndex
        ? scopedIds?.has(r.id)
        : !q ||
          norm(
            [
              r.title,
              r.formalTitle,
              r.summary,
              r.authority,
              r.citation,
              r.kind,
              r.category,
              ...(r.tags || []),
              ...(r.vehicles || []),
              ...(r.tickers || []),
            ]
              .filter(Boolean)
              .join(" "),
          ).includes(q)) &&
      matches(r, categoryField(k), sectionFilters.category) &&
      matches(r, sectionFilters.listed ? "listedVehicles" : "vehicles", sectionFilters.vehicle) &&
      (ignoreYear || matches(r, "year", sectionFilters.year)) &&
      matches(r, "section", sectionFilters.section) &&
      (!sectionFilters.listed || r.listedReason || (r.listedVehicles || []).length),
  );
}
function resultRow(r) {
  const sub = citation(r);
  const external = (r.section === "funds" || r.section === "filings") && safeUrl(r.url);
  const destination =
    external
      ? 'href="' + e(external) + '" target="_blank" rel="noopener noreferrer"'
      : 'href="' + e(recordHref(r)) + '"';
  const tags = r.section === "forms" ? (r.vehicles || []).join(" · ") : r.category
    ? [r.category, r.vehicle, "#" + r.vehicleRank + " in vehicle"].filter(Boolean).join(" · ")
    : "";
  const summary = r.summary && r.summary !== r.title ? r.summary : "";
  return (
    '<a class="result" ' +
    destination +
    '><div class="metadata">' +
    meta(r) +
    (sub ? "<span>· " + e(sub) + "</span>" : "") +
    '</div><div class="result-title"><h2>' +
    e(r.title) +
    "</h2>" +
    icon(external ? "external" : "right", "small") +
    "</div>" +
    (r.formalTitle && r.formalTitle !== r.title
      ? '<p class="formal">' + e(r.formalTitle) + "</p>"
      : "") +
    (summary ? '<p class="result-summary">' + e(summary) + "</p>" : "") +
    (tags ? '<p class="formal">' + e(tags) + "</p>" : "") +
    "</a>"
  );
}
function fundRow(r) {
  const selected = favoriteFunds.has(r.id);
  const action = selected ? "Remove from favorites" : "Add to favorites";
  return `<div class="fund-row${selected ? " is-favorite" : ""}" style="--tone:${fundAccent.get(r.category) || "#5D6467"}">
    <button type="button" class="fund-star" data-favorite-fund="${e(r.id)}"
      aria-label="Favorite ${e(r.title)}" aria-pressed="${selected}" title="${action}">${icon("star")}</button>
    ${resultRow(r)}
  </div>`;
}
function fundGroups(favorites, ranked, emptyMatch) {
  const empty = favoriteFunds.size && emptyMatch
    ? "No favorites match these filters." : "Star a fund below to keep it here.";
  return `<section id="fund-favorites" aria-labelledby="fund-favorites-label">
    <h2 id="fund-favorites-label" class="fund-group-title">Favorites <span>${favorites.length}</span></h2>
    ${favorites.length ? favorites.map(fundRow).join("") : '<p class="favorites-empty">' + empty + '</p>'}
  </section>` + (ranked.length ? `<section id="fund-ranked" aria-labelledby="fund-ranked-label">
    <h2 id="fund-ranked-label" class="fund-group-title">Ranked funds</h2>
    ${ranked.map(fundRow).join("")}
  </section>` : "");
}
let listedRows = [],
  listKey = "",
  cancelFundFlight = null;

// An inert copy of the compact row stays attached to the viewport while the
// directory scrolls. Even a fund several pages down travels to a visible slot.
function flyToFavorites(start, row) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fromVisiblePage = start.bottom > 0 && start.top < innerHeight;
  if (reduced || !fromVisiblePage || !row.animate) {
    row.scrollIntoView({ block: "nearest", behavior: "instant" });
    return;
  }
  const flight = row.cloneNode(true);
  flight.className = "favorite-flight";
  flight.inert = true;
  flight.setAttribute("aria-hidden", "true");
  // The flight is purely visual; never duplicate a real link or favorite button.
  flight.querySelectorAll("a,button").forEach(control => {
    const span = document.createElement("span");
    span.className = control.className;
    span.append(...control.childNodes);
    control.replaceWith(span);
  });
  flight.querySelector(".result").className = "flight-link";
  flight.querySelector(".fund-star").classList.add("star-filled");
  const bounds = row.getBoundingClientRect();
  const origin = Math.max(4, Math.min(innerHeight - bounds.height - 4,
    start.top + (start.height - bounds.height) / 2));
  Object.assign(flight.style, { left: start.left + "px", top: origin + "px", width: start.width + "px" });
  document.body.append(flight);
  row.classList.add("favorite-landing");
  const initialScroll = scrollY;
  // Aim toward the upper part of the viewport, exposing the section heading
  // when practical. Do not scroll away from a destination already higher up.
  const landingY = Math.min(innerHeight * .20, Math.max(16, origin - 84));
  const targetTop = bounds.top >= 12 && bounds.top < landingY ? bounds.top : landingY;
  const lastScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const targetScroll = Math.min(lastScroll, Math.max(0, initialScroll + bounds.top - targetTop));
  const distance = targetScroll - initialScroll;
  const longTrip = Math.abs(distance) > innerHeight * 1.3;
  let veil;
  if (longTrip) {
    // Crossfade past the middle instead of rushing through thousands of pixels.
    veil = document.createElement("div");
    veil.className = "favorite-travel-veil";
    veil.ariaHidden = "true";
    flight.before(veil);
  }
  const dy = bounds.top + initialScroll - targetScroll - origin;
  const dx = bounds.left - start.left;
  const duration = 490;
  const animation = flight.animate([
    { transform: "translate(0,0) scale(1.025)", width: start.width + "px", opacity: .98 },
    { transform: `translate(${dx * .5}px,${dy * .48 - 14}px) scale(1.018)`, offset: .42 },
    { transform: `translate(${dx}px,${dy}px) scale(1)`, width: bounds.width + "px" },
  ], { duration, easing: "cubic-bezier(.3,.04,.17,1)", fill: "both" });
  let frame = 0;
  function cleanup() {
    cancelAnimationFrame(frame);
    animation.cancel();
    flight.remove();
    veil?.remove();
    row.classList.remove("favorite-landing");
    cancelFundFlight = null;
    for (const name of ["wheel", "touchstart", "pointerdown", "keydown"])
      window.removeEventListener(name, cleanup, true);
  }
  cancelFundFlight = cleanup;
  for (const name of ["wheel", "touchstart", "pointerdown", "keydown"])
    window.addEventListener(name, cleanup, { capture: true, passive: true });
  function follow() {
    const t = Math.min(1, Number(animation.currentTime) / duration);
    let scroll = initialScroll + distance * t * t * (3 - 2 * t);
    if (longTrip) {
      const direction = Math.sign(distance);
      scroll = t < .5 ? initialScroll + direction * 48 * (t / .5) ** 2
        : targetScroll - direction * 72 * ((1 - t) / .5) ** 2;
      veil.style.opacity = String(Math.max(0, Math.min(1, (t - .22) / .24, (.80 - t) / .26)));
    }
    window.scrollTo({ top: scroll, behavior: "instant" });
    if (t < 1) frame = requestAnimationFrame(follow);
    else {
      cleanup();
      row.animate([{ backgroundColor: "#eee4ca" }, { backgroundColor: "transparent" }],
        { duration: 540, easing: "ease-out" });
    }
  }
  frame = requestAnimationFrame(follow);
}
function filterControls(k, rows) {
  const c = categoryField(k);
  const names = {
    statutes: "Core authority",
    authority: "Core authority",
    category: "Asset category",
    tags: "Core statute",
    kind: "Document type",
  };
  let cvals = options(rows.flatMap((r) => r[c] || []));
  const vehicle = options(
    rows.flatMap(
      (r) => (k === "news" && sectionFilters.listed ? r.listedVehicles : r.vehicles) || [],
    ),
  );
  const listed =
    k === "news"
      ? '<button type="button" class="pill" data-listed aria-pressed="' +
        Boolean(sectionFilters.listed) +
        '">Listed CEFs/BDCs</button>'
      : "";
  const category =
    cvals.length > 1 && !["activity", "saved", "search"].includes(k)
      ? select(
          names[c],
          "category",
          cvals,
          "All " +
            {
              statutes: "authorities",
              authority: "authorities",
              category: "categories",
              tags: "statutes",
              kind: "types",
            }[c],
        )
      : "";
  return (
    '<div class="tools">' +
    (k === "search"
      ? ""
      : '<label><span>Filter records</span><input id="within" type="search" placeholder="Search this section" value="' +
        e(sectionFilters.q || "") +
        '"></label>') +
    category +
    (vehicle.length ? select("Impacted vehicle", "vehicle", vehicle, "All vehicles") : "") +
    (k === "activity" || k === "search" || k === "saved"
      ? select("Section", "section", options(rows.map((r) => r.section)), "All sections")
      : "") +
    listed +
    "</div>"
  );
}
function yearChart(rows) {
  const years = new Map();
  rows.forEach((r) => {
    if (r.year) years.set(r.year, (years.get(r.year) || 0) + 1);
  });
  if (!years.size) return "";
  const peak = Math.max(...years.values());
  return (
    '<div class="timeline" role="group" aria-label="Filter by enactment year">' +
    [...years.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(
        ([y, n]) =>
          '<button class="year-btn" data-year="' +
          y +
          '" aria-label="' +
          y +
          ", " +
          n +
          ' enactments" aria-pressed="' +
          (String(y) === sectionFilters.year) +
          '"><strong>' +
          n +
          '</strong><span class="year-bar" style="height:' +
          Math.max(6, Math.round((41 * n) / peak)) +
          'px"></span>' +
          y +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
const usesSectionIndex = (k) => ["sources", "authorities", "regulations", "rulemaking"].includes(k);
let scopedIds = null,
  scopeVersion = 0,
  scopeTimer = null;
function loadSearch() {
  searchJob ||= import("./catalog-search.js?v=6d9c8e172da1").catch((err) => {
    searchJob = null;
    throw err;
  });
  return searchJob;
}
async function updateScopedResults() {
  const version = ++scopeVersion,
    query = sectionFilters.q?.trim(),
    key = listKey;
  clearTimeout(scopeTimer);
  if (!query || !usesSectionIndex(key)) {
    scopedIds = null;
    renderRows();
    return;
  }
  const target = document.querySelector("#list-area");
  if (target) target.innerHTML = pending();
  scopeTimer = setTimeout(async () => {
    try {
      const { searchCatalog } = await loadSearch();
      const records = await searchCatalog(catalog, query, { section: key, limit: Infinity, readJson });
      if (version !== scopeVersion || key !== listKey) return;
      scopedIds = new Set(records.map((r) => r.id));
      renderRows();
    } catch {
      if (version === scopeVersion && target)
        target.innerHTML = '<p class="empty">Could not load the search index.</p>';
    }
  }, 125);
}
function proposalTimeline(rows) {
  if (!rows.length) return "";
  return (
    '<div class="proposal-timeline" aria-label="Proposals by release date">' +
    [...rows]
      .reverse()
      .map(
        (r) =>
          '<a href="' +
          e(recordHref(r)) +
          '"><i></i><time datetime="' +
          e(r.date) +
          '">' +
          e(humanDate(r.date)) +
          "</time><span>" +
          e(r.title) +
          "</span></a>",
      )
      .join("") +
    "</div>"
  );
}
function pageLinks(section, start, shown, total, publicPages) {
  const links = [];
  if (publicPages && start > 0) {
    links.push(link(section, "Previous page", "action-btn", {page: start / pageSize}));
  }
  if (start + shown < total) {
    if (publicPages) {
      const next = href(section, {page: 1 + (start + shown) / pageSize});
      links.push('<a class="action-btn" role="button" data-more href="' + e(next) + '">Show more results</a>');
    } else links.push('<button class="action-btn" data-more>Show more results</button>');
  }
  return links.length ? '<nav class="load-wrap" aria-label="Results pages">' + links.join(" ") + '</nav>' : "";
}
function renderRows() {
  if (!document.querySelector("#list-area")) return;
  cancelFundFlight?.();
  const found = filterList(listedRows, listKey);
  const isFunds = listKey === "funds";
  const ranked = isFunds ? found.filter(r => !favoriteFunds.has(r.id)) : found;
  const publicPages = pathRoutes && !["search", "saved"].includes(listKey) &&
    Object.entries(sectionFilters).every(([key, value]) => key === "page" || !value);
  const totalPages = Math.max(1, Math.ceil(ranked.length / pageSize));
  const page = publicPages ? Math.min(totalPages, Math.max(1, Number(sectionFilters.page) || 1)) : 1;
  const start = (page - 1) * pageSize;
  const visible = ranked.slice(start, start + maxShown);
  document.querySelector("#list-area").innerHTML =
    (listKey === "history"
      ? yearChart(filterList(listedRows, listKey, true))
      : listKey === "proposals"
        ? proposalTimeline(found)
        : "") +
    '<div class="tool-foot"><span>' +
    num(found.length) +
    " " +
    (found.length === 1 ? "record" : "records") +
    (sectionFilters.year ? " · " + e(sectionFilters.year) : "") +
    "</span>" +
    (found.length
      ? '<button class="action-btn" data-export-list>' +
        icon("download", "small") +
        "Export CSV</button>"
      : "") +
    '</div><div class="list">' +
    (isFunds && found.length ? fundGroups(found.filter(r => favoriteFunds.has(r.id)), visible, found.length < listedRows.length)
      : visible.map(resultRow).join("")) +
    (!found.length
      ? '<p class="empty">' +
        (listKey === "saved" && !listedRows.length
          ? "Open a record and select Save to keep it here."
          : "No matching records.") +
        "</p>"
      : "") +
    "</div>" +
    pageLinks(listKey, start, maxShown, ranked.length, publicPages);
}
function mountList(k, rows) {
  rows = activeRows(rows);
  listKey = k;
  listedRows = rows;
  const target = document.querySelector("#results");
  if (!target) return;
  if (k === "funds") {
    const counts = new Map();
    for (const fund of rows) counts.set(fund.vehicle, (counts.get(fund.vehicle) || 0) + 1);
    const lead = app.querySelector(".page-intro .page-lead");
    if (lead) lead.textContent =
      `Browse ${num(counts.get("Mutual fund"))} mutual funds, ${num(counts.get("CEF"))} closed-end funds and ${num(counts.get("BDC"))} BDCs ranked within each vehicle by reported net assets.`;
  }
  target.innerHTML = filterControls(k, rows) + '<div id="list-area"></div>';
  target
    .querySelectorAll('select[data-filter="section"] option[value]:not([value=""])')
    .forEach((o) => (o.textContent = title(o.value)));
  updateScopedResults();
}
function safeArticle(html) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const allowed = new Set(
    "a abbr b blockquote br caption cite code dd details div dl dt em h2 h3 h4 h5 h6 i li ol p pre section small span strong sub summary sup table tbody td th thead tr u ul".split(
      " ",
    ),
  );
  const clean = (node) => {
    for (const child of [...node.children]) {
      const tag = child.localName;
      if (
        [
          "script",
          "style",
          "template",
          "iframe",
          "object",
          "embed",
          "form",
          "svg",
          "math",
        ].includes(tag)
      ) {
        child.remove();
        continue;
      }
      clean(child);
      if (!allowed.has(tag)) {
        child.replaceWith(...child.childNodes);
        continue;
      }
      const id = child.getAttribute("id"),
        url = child.getAttribute("href");
      for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
      if (id && /^[\w.-]+$/.test(id)) child.id = "passage-" + id;
      if (tag === "a" && url) {
        if (safeUrl(url)) {
          child.href = safeUrl(url);
          child.target = "_blank";
          child.rel = "noopener noreferrer";
        } else if (/^#[\w.-]+$/.test(url)) {
          child.href = pathRoutes ? "#passage-" + url.slice(1) : location.hash;
          child.dataset.passage = url.slice(1);
        }
      }
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}
const isEdition = field => String(field.label).trim().toLowerCase() === "edition";
function exportText(r) {
  const body = document.querySelector(".detail-body")?.cloneNode(true);
  body?.querySelectorAll(".reader-subsections").forEach(controls => controls.remove());
  const detail = body?.textContent.trim() || "";
  return [
    r.title,
    citation(r),
    r.formalTitle,
    r.date,
    r.summary,
    detail,
    ...(r.labels || []).filter(x => !isEdition(x)).map(x => x.label + " — " + x.value),
    ...(r.links || []).map((x) => x.title + " " + x.url),
    r.url,
    ...(r.labels || []).filter(isEdition).map(x => "Edition — " + x.value),
  ]
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .join("\n\n");
}
function download(filename, data, type) {
  const file = new Blob([data], { type });
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function csvCell(value) {
  let s = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function safeFilename(name) {
  return (
    String(name || "RegFund")
      .replace(/[^\p{L}\p{N} -]+/gu, " ")
      .trim()
      .slice(0, 85) || "RegFund"
  );
}
function bookmarkButton(id) {
  const saved = Object.hasOwn(localSaved, id);
  return (
    '<button class="action-btn" data-bookmark aria-pressed="' +
    saved +
    '">' +
    icon(saved ? "check" : "save", "small") +
    (saved ? "Saved" : "Save") +
    "</button>"
  );
}
function uniqLinks(items) {
  const seen = new Set();
  return items.filter((x) => {
    if (!safeUrl(x.url) || seen.has(x.url)) return false;
    seen.add(x.url);
    return true;
  });
}
function formPDFPath(r) {
  if (r.section !== "forms" || !/^form-[a-z0-9-]+$/.test(r.id)) return "";
  return (pathRoutes ? "" : "https://regfund.org") + "/form-pdf/" + r.id + ".pdf";
}
function recordActions(r) {
  const pdf = formPDFPath(r);
  const caption = r.section === "forms" ? "Open PDF at the SEC"
    : r.section === "funds" ? "View filings on EDGAR"
    : r.section === "filings" ? "Open SEC search" : "Open original";
  return '<div class="detail-actions">' +
    (pdf ? '<a class="action-btn solid" href="' + pdf + '">View full PDF</a>' : "") +
    sourceLink(r.url, caption, pdf ? "action-btn" : "action-btn solid") +
    bookmarkButton(r.id) + '<button class="action-btn" data-export-record>' + icon("download", "small") +
    'Export text</button></div>';
}

function detailView(r, d, rows) {
  const pdf = formPDFPath(r);
  const neighbors = readerNavigation(r, getReaderNeighbors(rows, r), recordHref, e);
  const moreLinks = uniqLinks([...(r.links || []), ...(d.links || [])]);
  const lbls = [...(r.labels || []), ...(d.labels || [])];
  const seen = new Set();
  const metadata = [], edition = [];
  for (const field of lbls) {
    if (!field.label || !field.value || (r.section === "funds" && field.label === "Report date")) continue;
    const isEditionField = isEdition(field);
    const key = (isEditionField ? "Edition" : field.label) + "\0" + field.value;
    if (seen.has(key)) continue;
    seen.add(key);
    (isEditionField ? edition : metadata).push(isEditionField ? { label: "Edition", value: field.value } : field);
  }
  const labelList = (fields, cls = "") => fields.length ? '<dl class="detail-labels' + cls + '">' +
    fields.map(x => "<div><dt>" + e(x.label) + "</dt><dd>" + e(x.value) + "</dd></div>").join("") + "</dl>" : "";
  const summary = r.summary !== r.title ? r.summary : "";
  const body = d.html ? readerSubsections(safeArticle(d.html), r, recordHref, e) : d.text ? "<pre>" + e(d.text) + "</pre>" : "";
  return (
    '<div class="wrap page"><article class="detail">' +
    crumbs([
      [r.section, title(r.section)],
      [null, "Record"],
    ]) +
    '<div class="metadata">' +
    meta(r) +
    "</div><h1>" +
    e(r.title) +
    "</h1>" +
    (citation(r) ? '<p class="page-lead">' + e(citation(r)) + "</p>" : "") +
    (r.formalTitle && r.formalTitle !== r.title
      ? '<p class="formal">' + e(r.formalTitle) + "</p>"
      : "") +
    (summary ? '<p class="page-lead">' + e(summary) + "</p>" : "") +
    recordActions(r) +
    neighbors +
    labelList(metadata) +
    (pdf ? '<iframe class="form-preview" title="' + e("Official SEC PDF — " + r.title) +
      '" src="' + pdf + '" referrerpolicy="no-referrer"></iframe>' : "") +
    (body ? '<div class="detail-body">' + body + "</div>" + neighbors : "") +
    (moreLinks.length
      ? '<section class="sources-area"><h2>Documents and sources</h2><ul class="source-links">' +
        moreLinks.map((x) => "<li>" + sourceLink(x.url, x.title || x.url) + "</li>").join("") +
        "</ul></section>"
      : "") +
    labelList(edition, " reader-edition") +
    "</article></div>"
  );
}
function moveToAnchor(id) {
  if (!id) return;
  const target = document.getElementById("passage-" + id);
  if (!target) return;
  // Edition and widget links may land on the source block containing a numbered label.
  const marker = target.matches(".reader-passage") ? target : target.querySelector(".reader-passage");
  target.scrollIntoView({ block: "start" });
  marker?.focus({ preventScroll: true });
}
function routeAlive(token) {
  return token === pageToken;
}
function routeError() {
  return (
    '<div class="wrap page">' +
    crumbs([[null, "Unavailable"]]) +
    '<h1>Unable to open this page</h1><p class="page-lead">Check your connection or return to the research desk.</p><div class="detail-actions"><button class="action-btn" data-retry>Try again</button>' +
    link("home", "Research desk", "action-btn") +
    "</div></div>"
  );
}
function sourceFor(k) {
  return k === "proposals" ? "rulemaking" : k;
}
function knownRoute(k) {
  return (
    k === "home" ||
    k === "library" ||
    k === "search" ||
    k === "activity" ||
    k === "read" ||
    k === "saved" ||
    k === "proposals" ||
    Object.hasOwn(catalog.sections, k)
  );
}
async function render(keepState = false) {
  if (!catalog) return;
  cancelFundFlight?.();
  scopeVersion++;
  clearTimeout(scopeTimer);
  const token = ++pageToken;
  const hasPublicContent = app.hasAttribute("data-ssr");
  const r = currentRoute(),
    k = r.key;
  if (!keepState) {
    sectionFilters = { ...r.params };
    maxShown = pageSize;
    activeRecord = null;
  }
  currentQuery = r.params.q || "";
  document.body.classList.toggle("is-home", k === "home");
  document.querySelector(".home-help").open = false;
  renderMenus();
  if (!pathRoutes) document.title = (k === "read" ? "Record" : title(k)) + " | RegFund";
  try {
    if (!knownRoute(k)) {
      app.innerHTML = routeError();
      return;
    }
    if (k === "home") {
      app.innerHTML = home();
      return;
    }
    if (k === "library") {
      app.innerHTML = page(k, libraryOverview());
      return;
    }
    if (k === "read") {
      if (!keepState && !hasPublicContent) app.innerHTML = '<div class="wrap page">' + pending() + "</div>";
      const rows = await records(r.params.s);
      const rec = rows.find(row => row.id === r.params.id);
      if (!routeAlive(token)) return;
      if (!rec) {
        app.innerHTML =
          '<div class="wrap page">' +
          crumbs([[null, "Record"]]) +
          '<h1>Record unavailable</h1><p class="page-lead">This record does not appear in the current edition.</p><div class="detail-actions">' +
          link("search", "Search RegFund", "action-btn") +
          "</div></div>";
        return;
      }
      const d = rec.detail ? (await readJson(rec.detail))[rec.id] || {} : {};
      if (!routeAlive(token)) return;
      activeRecord = { ...rec, labels: [...(rec.labels || []), ...(d.labels || [])] };
      // Add Save/Export around the SSR viewer without reloading the PDF a second time.
      const actions = app.querySelector("[data-form-actions]");
      if (rec.section === "forms" && hasPublicContent && actions && !keepState)
        actions.outerHTML = recordActions(rec);
      else app.innerHTML = detailView(rec, d, rows);
      if (!pathRoutes) document.title = rec.title + " | RegFund";
      moveToAnchor(currentRoute().params.anchor);
      return;
    }
    const isSearch = k === "search";
    if (isSearch && !keepState) {
      sectionFilters = {};
      maxShown = pageSize;
    }
    const listPage = () => page(k, (isSearch ? searchForm(currentQuery) : "") + '<div id="results">' + pending() + "</div>");
    if (keepState && document.querySelector("#results")) {
      // Navigation labels also belong to the edition and may have been renamed.
      const introPanel = app.querySelector(".page-intro");
      if (introPanel) introPanel.outerHTML = intro(k);
      const crumb = app.querySelector('.crumbs [aria-current="page"]');
      if (crumb) crumb.textContent = title(k);
    } else if (!hasPublicContent) app.innerHTML = listPage();
    let rows;
    if (isSearch) {
      if (!currentQuery.trim()) {
        if (hasPublicContent) app.innerHTML = listPage();
        document.querySelector("#results").innerHTML =
          '<p class="empty">Enter a citation, fund name, or research topic.</p>';
        return;
      }
      const { searchCatalog } = await loadSearch();
      rows = await searchCatalog(catalog, currentQuery, { limit: Infinity, readJson });
    } else if (k === "saved") {
      const groups = options(Object.values(localSaved).map((s) => s.section));
      rows = (await Promise.all(groups.map(records)))
        .flat()
        .filter((x) => Object.hasOwn(localSaved, x.id))
        .sort((a, b) => (localSaved[b.id].at || 0) - (localSaved[a.id].at || 0));
    } else if (k === "activity") {
      rows = (await Promise.all(Object.keys(catalog.highlights).map(records)))
        .flat()
        .sort((a, b) => b.date.localeCompare(a.date));
    } else if (k === "proposals") {
      rows = (await records(sourceFor(k))).filter((x) => x.stage === "Proposed");
    } else rows = await records(k);
    if (!routeAlive(token)) return;
    if (hasPublicContent && (!keepState || !document.querySelector("#results"))) app.innerHTML = listPage();
    mountList(k, rows);
    if (!keepState) announce(num(rows.length) + " records available");
  } catch (err) {
    if (routeAlive(token)) {
      if (hasPublicContent) showCatalogIssue();
      else app.innerHTML = routeError();
      announce("Research data could not be loaded.");
      console.warn("RegFund could not open the selected data.", err);
    }
  }
}
function setMenuState() {
  const toggle = document.querySelector("#nav-toggle"),
    mobile = document.querySelector("#mobile-nav");
  const open = mobile.hidden;
  closeMenus();
  mobile.hidden = !open;
  toggle.innerHTML = icon(open ? "close" : "menu");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}
document.addEventListener("click", (event) => {
  const el = event.target.closest("a,button");
  if (!el) {
    if (!event.target.closest(".nav-wrap")) closeMenus();
    return;
  }
  if (el.classList.contains("skip")) {
    event.preventDefault();
    app.focus();
    return;
  }
  if (el.id === "more-nav") {
    const open = el.getAttribute("aria-expanded") !== "true";
    closeMenus();
    el.setAttribute("aria-expanded", String(open));
    document.querySelector("#more-sections").hidden = !open;
    return;
  }
  if (el.id === "nav-toggle") {
    setMenuState();
    return;
  }
  if (!el.closest(".nav-wrap") || el.matches("a")) closeMenus();
  if (el.hasAttribute("data-favorite-fund")) {
    cancelFundFlight?.();
    const start = el.closest(".fund-row").getBoundingClientRect();
    const id = el.dataset.favoriteFund;
    const adding = !favoriteFunds.has(id);
    if (adding) favoriteFunds.add(id);
    else favoriteFunds.delete(id);
    let message = adding ? "Fund added to favorites." : "Fund removed from favorites.";
    try {
      // Separate keys keep edits to different funds independent across tabs.
      if (adding) localStorage.setItem(favoriteFundPrefix + id, "1");
      else localStorage.removeItem(favoriteFundPrefix + id);
    } catch {
      message += " This change applies to this session only.";
    }
    renderRows();
    const button = document.querySelector(`[data-favorite-fund="${CSS.escape(id)}"]`);
    if (adding && button) {
      button.focus({ preventScroll: true });
      flyToFavorites(start, button.closest(".fund-row"));
    } else {
      const focus = button || document.querySelector("[data-favorite-fund]");
      focus?.focus({ preventScroll: event.detail !== 0 });
    }
    announce(message);
    return;
  }
  if (el.hasAttribute("data-more")) {
    if (el.matches("a") && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();
    const previous = maxShown;
    maxShown += pageSize;
    renderRows();
    const results = listKey === "funds" ? "#fund-ranked .result" : ".result";
    document.querySelectorAll(results)[previous]?.focus({ preventScroll: true });
    return;
  }
  if (el.hasAttribute("data-listed")) {
    sectionFilters.listed = sectionFilters.listed ? "" : "yes";
    sectionFilters.vehicle = "";
    maxShown = pageSize;
    mountList(listKey, listedRows);
    document.querySelector("[data-listed]")?.focus({ preventScroll: true });
    return;
  }
  if (el.hasAttribute("data-year")) {
    sectionFilters.year = el.dataset.year === sectionFilters.year ? "" : el.dataset.year;
    maxShown = pageSize;
    renderRows();
    document.querySelector('[data-year="' + el.dataset.year + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (el.hasAttribute("data-bookmark") && activeRecord) {
    const r = activeRecord,
      wasSaved = Object.hasOwn(localSaved, r.id);
    if (wasSaved) delete localSaved[r.id];
    else localSaved[r.id] = { section: r.section, at: Date.now() };
    try {
      localStorage.setItem(localKey, JSON.stringify(localSaved));
      announce(wasSaved ? "Removed from Saved." : "Saved in this browser.");
    } catch {
      announce("Saved for this session. Browser storage is unavailable.");
    }
    el.outerHTML = bookmarkButton(r.id);
    document.querySelector("[data-bookmark]")?.focus({ preventScroll: true });
    return;
  }
  if (el.hasAttribute("data-export-record") && activeRecord) {
    download(
      safeFilename(activeRecord.title) + ".txt",
      exportText(activeRecord),
      "text/plain;charset=utf-8",
    );
    return;
  }
  if (el.hasAttribute("data-export-list")) {
    const fields = [
      ["Section", "section"],
      ["Title", "title"],
      ["Date", "date"],
      ["Citation", "citation"],
      ["Authority", "authority"],
      ["Summary", "summary"],
      ["Original URL", "url"],
    ];
    const out = [
      fields.map(([h]) => csvCell(h)).join(","),
      ...filterList(listedRows, listKey).map((r) =>
        fields.map(([, field]) => csvCell(r[field])).join(","),
      ),
    ].join("\r\n");
    download("RegFund " + safeFilename(title(listKey)) + ".csv", out, "text/csv;charset=utf-8");
    return;
  }
  if (el.hasAttribute("data-retry")) {
    if (catalog) render();
    else refreshCatalog(true);
    return;
  }
  if (el.dataset.passage && !pathRoutes) {
    event.preventDefault();
    moveToAnchor(el.dataset.passage);
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "within") {
    sectionFilters.q = event.target.value;
    maxShown = pageSize;
    updateScopedResults();
  }
});
document.addEventListener("change", (event) => {
  const el = event.target;
  if (el.dataset.filter) {
    sectionFilters[el.dataset.filter] = el.value;
    maxShown = pageSize;
    renderRows();
  }
});
document.addEventListener("submit", (event) => {
  if (event.target.id !== "search-form") return;
  event.preventDefault();
  const q = new FormData(event.target).get("q")?.trim();
  if (!q) return;
  const dest = href("search", { q });
  if (location.href === new URL(dest, location.href).href) render();
  else location.assign(dest);
});
document.addEventListener("keydown", (event) => {
  if (event.key === " " && event.target.matches("a[data-more]")) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (event.key === "Escape") {
    const a = document.activeElement;
    const menu = a?.closest("#mobile-nav")
      ? document.querySelector("#nav-toggle")
      : a?.closest(".nav-wrap")
        ? document.querySelector("#more-nav")
        : null;
    closeMenus();
    menu?.focus();
  }
});
window.addEventListener("hashchange", () => {
  if (openLegacyRoute()) return;
  const route = currentRoute();
  if (route.key === "read" && (pathRoutes ||
      (route.params.id === activeRecord?.id && route.params.s === activeRecord?.section))) {
    if (route.params.anchor) moveToAnchor(route.params.anchor);
    else { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
    return;
  }
  render();
  window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
});
window.addEventListener("storage", (event) => {
  if (event.key === null || event.key.startsWith(favoriteFundPrefix)) {
    if (event.key === null) favoriteFunds.clear();
    else {
      const id = event.key.slice(favoriteFundPrefix.length);
      if (event.newValue === "1") favoriteFunds.add(id);
      else favoriteFunds.delete(id);
    }
    if (currentRoute().key === "funds" && listKey === "funds") renderRows();
  }
  if (event.key !== localKey) return;
  try {
    const s = JSON.parse(event.newValue || "{}");
    if (!s || typeof s !== "object" || Array.isArray(s)) return;
    localSaved = s;
    const k = currentRoute().key;
    if (k === "saved" || k === "read") render(true);
  } catch {}
});
function showCatalogIssue() {
  let notice = document.querySelector("#catalog-error");
  if (!notice && app.hasAttribute("data-ssr")) {
    notice = document.createElement("div");
    notice.id = "catalog-error";
    notice.className = "wrap";
    notice.innerHTML = '<p>Interactive features are temporarily unavailable.</p><button class="action-btn" data-retry>Try again</button>';
    app.append(notice);
  }
  if (notice) notice.hidden = false;
  else app.innerHTML = routeError();
}
async function refreshCatalog(force = false) {
  if (refreshJob) return refreshJob;
  if (!force && Date.now() - lastChecked < 60000) return;
  lastChecked = Date.now();
  refreshJob = (async () => {
    try {
      const response = await fetch(new URL("data/catalog.json", appBase), { cache: "no-cache" });
      if (!response.ok) throw Error("Edition unavailable");
      const next = await response.json();
      if (next.schema !== 1 || !next.revision || !next.sections || !Array.isArray(next.navigation))
        throw Error("Unsupported edition");
      if (catalog && next.revision === catalog.revision) return;
      const hadEdition = Boolean(catalog);
      catalog = next;
      readCache = new Map();
      menuEntries = next.navigation.map((x) => ({ id: webIds[x.id] || x.id, title: x.title }));
      await render(hadEdition);
      if (hadEdition) announce("Research content updated.");
    } catch (err) {
      if (!catalog) showCatalogIssue();
      else console.warn("Using the last loaded RegFund edition.", err);
    } finally {
      refreshJob = null;
    }
  })();
  return refreshJob;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshCatalog();
});
window.addEventListener("focus", () => refreshCatalog());
setInterval(() => {
  if (!document.hidden) refreshCatalog();
}, 300000);
if (!openLegacyRoute()) refreshCatalog(true);
