var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// kbdb/src/transient-error.ts
function isTransientD1Error(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /overloaded|too many resources|resource(s)? consumed|timed? ?out|network connection lost|connection (reset|closed)|temporarily unavailable|storage operation exceeded|internal error while starting up|request that has since ended|can never settle/i.test(msg);
}
var init_transient_error = __esm({
  "kbdb/src/transient-error.ts"() {
    "use strict";
  }
});

// kbdb/src/storage/front-stats.ts
function sqlShape(sql) {
  return sql.replace(/\s+/g, " ").trim().replace(/'(?:[^']|'')*'/g, "?").replace(/\b\d+(?:\.\d+)?\b/g, "?").replace(/\(\s*\?(?:\s*,\s*\?)+\s*\)/g, "(?\u2026)").slice(0, 300);
}
function noteStatement(sql, rowsRead, rowsReturned, caller, now = Date.now()) {
  if (!/^\s*select\b/i.test(sql)) return false;
  if (rowsRead < SCAN_MIN_ROWS || rowsRead < Math.max(1, rowsReturned) * SCAN_RATIO) return false;
  const key = sqlShape(sql);
  let s = scanShapes.get(key);
  if (!s) {
    if (scanShapes.size >= SCAN_SHAPE_MAX) {
      let victim = null;
      let min = Infinity;
      for (const [k, v] of scanShapes) if (v.max_rows_read < min) {
        min = v.max_rows_read;
        victim = k;
      }
      if (victim !== null) scanShapes.delete(victim);
    }
    s = { shape: key, hits: 0, max_rows_read: 0, last_rows_returned: 0, last_caller: "", last_at: "" };
    scanShapes.set(key, s);
  }
  s.hits++;
  s.max_rows_read = Math.max(s.max_rows_read, rowsRead);
  s.last_rows_returned = rowsReturned;
  s.last_caller = caller;
  s.last_at = new Date(now).toISOString();
  if (s.hits === 1) {
    try {
      console.warn(`[kbdb scan] ${JSON.stringify({ shape: key, rows_read: rowsRead, rows_returned: rowsReturned, caller })}`);
    } catch {
    }
  }
  return true;
}
function isKnownScan(sql) {
  if (scanShapes.size === 0) return false;
  return scanShapes.has(sqlShape(sql));
}
function listScanShapes() {
  return [...scanShapes.values()].sort((a, b) => b.max_rows_read - a.max_rows_read);
}
function bump(s, f) {
  s.requests++;
  s.rows_read += f.rowsRead;
  s.rows_written += f.rowsWritten;
  s.statements += f.statements;
  s.d1_ms += f.d1Ms;
  s.gate_wait_ms += f.gateWaitMs;
  s.gate_wait_max_ms = Math.max(s.gate_wait_max_ms, f.gateWaitMs);
  s.gate_queued += f.gateQueued;
  s.read_hits += f.readHits ?? 0;
  if (f.status === 503) {
    s.status_503++;
    s.last_503_reason = f.busyReason ?? "unknown";
  }
  if (f.status === 429) s.status_429++;
}
function noteSource(f, now = Date.now()) {
  {
    const day = new Date(now).toISOString().slice(0, 10);
    let pk = `${day}${f.caller}${f.op}`;
    if (!pending.has(pk) && pending.size >= PENDING_MAX) pk = `${day}(other)(other)`;
    let p = pending.get(pk);
    if (!p) {
      const [, c, o] = pk.split("");
      p = { day, caller: c, op: o, requests: 0, rows_read: 0, rows_written: 0, statements: 0, d1_ms: 0, gate_wait_ms: 0, gate_wait_max_ms: 0, gate_queued: 0, read_hits: 0, status_503: 0, status_429: 0, last_503_reason: null, since: new Date(now).toISOString() };
      pending.set(pk, p);
    }
    bump(p, f);
  }
  const key = `${f.caller}${f.op}`;
  let s = sources.get(key);
  if (!s) {
    if (sources.size >= SOURCE_MAX) {
      let victim = null;
      let min = Infinity;
      for (const [k, v] of sources) if (v.requests < min) {
        min = v.requests;
        victim = k;
      }
      if (victim !== null) sources.delete(victim);
    }
    s = {
      caller: f.caller,
      op: f.op,
      requests: 0,
      rows_read: 0,
      rows_written: 0,
      statements: 0,
      d1_ms: 0,
      gate_wait_ms: 0,
      gate_wait_max_ms: 0,
      gate_queued: 0,
      read_hits: 0,
      status_503: 0,
      status_429: 0,
      last_503_reason: null,
      since: sinceIso
    };
    sources.set(key, s);
  }
  bump(s, f);
}
function pendingStats() {
  let requests = 0;
  let oldestDay = null;
  for (const p of pending.values()) {
    requests += p.requests;
    if (!oldestDay || p.day < oldestDay) oldestDay = p.day;
  }
  return { entries: pending.size, requests, oldestDay };
}
function takePending() {
  const out = [...pending.values()];
  pending.clear();
  return out;
}
function peekPending() {
  return [...pending.values()];
}
function restorePending(items) {
  for (const it of items) {
    const key = `${it.day}${it.caller}${it.op}`;
    const p = pending.get(key);
    if (!p) {
      pending.set(key, { ...it });
      continue;
    }
    p.requests += it.requests;
    p.rows_read += it.rows_read;
    p.rows_written += it.rows_written;
    p.statements += it.statements;
    p.d1_ms += it.d1_ms;
    p.gate_wait_ms += it.gate_wait_ms;
    p.gate_wait_max_ms = Math.max(p.gate_wait_max_ms, it.gate_wait_max_ms);
    p.gate_queued += it.gate_queued;
    p.read_hits += it.read_hits ?? 0;
    p.status_503 += it.status_503;
    p.status_429 += it.status_429;
    p.last_503_reason = p.last_503_reason ?? it.last_503_reason;
  }
}
function listSources(sort = "requests", limit = 50) {
  return [...sources.values()].sort((a, b) => b[sort] - a[sort]).slice(0, limit);
}
function listCallers(sort = "requests", limit = 50) {
  const m = /* @__PURE__ */ new Map();
  for (const s of sources.values()) {
    const c = m.get(s.caller) ?? { ...s, requests: 0, rows_read: 0, rows_written: 0, statements: 0, d1_ms: 0, gate_wait_ms: 0, gate_wait_max_ms: 0, gate_queued: 0, read_hits: 0, status_429: 0, status_503: 0 };
    c.requests += s.requests;
    c.rows_read += s.rows_read;
    c.rows_written += s.rows_written;
    c.statements += s.statements;
    c.d1_ms += s.d1_ms;
    c.gate_wait_ms += s.gate_wait_ms;
    c.gate_wait_max_ms = Math.max(c.gate_wait_max_ms, s.gate_wait_max_ms);
    c.gate_queued += s.gate_queued;
    c.read_hits += s.read_hits;
    c.status_503 += s.status_503;
    c.status_429 += s.status_429;
    m.set(s.caller, c);
  }
  return [...m.values()].sort((a, b) => b[sort] - a[sort]).slice(0, limit);
}
var SCAN_MIN_ROWS, SCAN_RATIO, SCAN_SHAPE_MAX, SOURCE_MAX, scanShapes, sources, pending, sinceIso, PENDING_MAX;
var init_front_stats = __esm({
  "kbdb/src/storage/front-stats.ts"() {
    "use strict";
    SCAN_MIN_ROWS = 2e3;
    SCAN_RATIO = 20;
    SCAN_SHAPE_MAX = 100;
    SOURCE_MAX = 300;
    scanShapes = /* @__PURE__ */ new Map();
    sources = /* @__PURE__ */ new Map();
    pending = /* @__PURE__ */ new Map();
    sinceIso = (/* @__PURE__ */ new Date()).toISOString();
    PENDING_MAX = 600;
  }
});

// kbdb/src/actions/kind.ts
function belongsRowId(entryId, templateId) {
  return `relb_${entryId}_${templateId}`;
}
function entryRowStatement(row, opts = {}) {
  const cols = [LEGACY_COLUMN];
  const params = [LEGACY_FILL];
  for (const c of WRITABLE_COLUMNS) {
    if (row[c] !== void 0) {
      cols.push(c);
      params.push(row[c]);
    }
  }
  const verb = opts.ignore ? "INSERT OR IGNORE" : "INSERT";
  return { sql: `${verb} INTO entries (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, params };
}
async function insertEntryRow(db, row, opts = {}) {
  const st = entryRowStatement(row, opts);
  await db.run(st.sql, st.params);
}
function belongsStatement(entryId, templateId, ownerId) {
  return {
    sql: `INSERT OR IGNORE INTO entries (${LEGACY_COLUMN}, id, owner_id, src_id, rel_id, dst_id, created_at, updated_at)
     SELECT ?, ?, ?, e.id, '${SYS_BELONGS}', ?, e.created_at, e.created_at FROM entries e WHERE e.id = ?`,
    params: [LEGACY_FILL, belongsRowId(entryId, templateId), ownerId, templateId, entryId]
  };
}
async function insertBelongs(db, entryId, templateId, ownerId) {
  const st = belongsStatement(entryId, templateId, ownerId);
  await db.run(st.sql, st.params);
}
function notStructureSql() {
  return `(src_id IS NULL AND substr(id, 1, 4) <> 'sys_' AND (content IS NOT NULL OR metadata_json IS NOT NULL) AND (owner_id IS NOT NULL OR page_name IS NOT NULL OR metadata_json IS NOT NULL OR NOT EXISTS (SELECT 1 FROM entries st WHERE st.src_id = entries.id AND (st.rel_id = '${SYS_FIELD_OF}' OR st.dst_id = '${SYS_ROOT}'))))`;
}
function belongsToNamedSql(entryIdExpr = "entries.id") {
  return `EXISTS (SELECT 1 FROM entries bt WHERE bt.src_id = ${entryIdExpr} AND +bt.rel_id = '${SYS_BELONGS}' AND +bt.dst_id IN (SELECT id FROM templates WHERE name = ?))`;
}
function belongsToSql(entryIdExpr = "entries.id") {
  return `EXISTS (SELECT 1 FROM entries bt WHERE bt.src_id = ${entryIdExpr} AND +bt.rel_id = '${SYS_BELONGS}' AND +bt.dst_id = ?)`;
}
function membersOf(tplId, ownerId) {
  const params = [tplId];
  let ownerSql = "";
  if (ownerId) {
    ownerSql = " AND +owner_id = ?";
    params.push(ownerId);
  }
  return {
    from: `(SELECT src_id AS k_id, created_at AS k_created, rowid AS k_rowid FROM entries
             WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}'${ownerSql}) m
           JOIN entries ON entries.id = m.k_id`,
    params
  };
}
async function templateIdByName(db, name) {
  return (await db.first("SELECT id FROM templates WHERE name = ?", [name]))?.id;
}
async function templateNamesOf(db, entryIds) {
  const out = /* @__PURE__ */ new Map();
  const ids = [...new Set(entryIds)];
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await db.all(
      `SELECT b.src_id AS src_id, t.name AS name, b.rowid AS rid
         FROM entries b JOIN templates t ON t.id = b.dst_id
        WHERE b.src_id IN (${chunk.map(() => "?").join(",")}) AND b.rel_id = '${SYS_BELONGS}'`,
      [...chunk]
    );
    for (const r of [...res.results ?? []].sort((a, b) => a.rid - b.rid)) {
      const list = out.get(r.src_id) ?? [];
      list.push(r.name);
      out.set(r.src_id, list);
    }
  }
  return out;
}
async function withTemplates(db, rows) {
  const names = rows.length > 0 ? await templateNamesOf(db, rows.map((r) => String(r.id))) : /* @__PURE__ */ new Map();
  return rows.map((r) => {
    const rest = { ...r };
    delete rest[LEGACY_COLUMN];
    const all = names.get(String(r.id)) ?? [];
    return { ...rest, template: all[0] ?? null, templates: all };
  });
}
var SYS_ROOT, SYS_BELONGS, SYS_FIELD_OF, LEGACY_COLUMN, LEGACY_FILL, RETIRED_KIND_PARAM, WRITABLE_COLUMNS;
var init_kind = __esm({
  "kbdb/src/actions/kind.ts"() {
    "use strict";
    SYS_ROOT = "sys_root";
    SYS_BELONGS = "sys_belongs";
    SYS_FIELD_OF = "sys_field_of";
    LEGACY_COLUMN = "entry_type";
    LEGACY_FILL = "";
    RETIRED_KIND_PARAM = LEGACY_COLUMN;
    WRITABLE_COLUMNS = [
      "id",
      "content",
      "owner_id",
      "parent_id",
      "page_name",
      "refs_json",
      "tags_json",
      "task_status",
      "confidence",
      "metadata_json",
      "src_id",
      "rel_id",
      "dst_id",
      "created_at",
      "updated_at",
      "sort_key",
      "origin",
      "created_by",
      "perm_class",
      // 0018：樹的節點欄位（D100 3.3；inkstone/Arcrun#550）
      "props",
      "tpl_id",
      "fmt"
      // 0017：一張卡一列（props＝屬性 JSON；tpl_id＝所屬 template；fmt＝格式版本）
    ];
  }
});

// kbdb/src/actions/entity-canon.ts
function unwrapWhole(t) {
  const code = /^(`+)([\s\S]*?)(`+)$/.exec(t);
  if (code) {
    const inner = code[2].trim();
    if (inner && !inner.includes("`")) return inner;
  }
  if (t.startsWith("[[") && t.endsWith("]]") && t.length > 4) {
    const inner = t.slice(2, -2).trim();
    if (inner && !inner.includes("[[") && !inner.includes("]]")) return inner;
  }
  return t;
}
function canonicalEntity(raw2) {
  if (typeof raw2 !== "string") return raw2;
  const fallback = raw2.trim();
  let t = raw2.normalize("NFC").trim();
  if (!t) return fallback;
  for (let i = 0; i < 4; i++) {
    const before = t;
    t = unwrapWhole(t);
    if (t === before) break;
  }
  if (NOTE_EXT.test(t)) {
    t = t.replace(NOTE_EXT, "");
    const cut = Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\"));
    if (cut >= 0) t = t.slice(cut + 1);
  }
  t = t.replace(/\s+/g, " ").trim();
  return t || fallback;
}
function isTripletShaped(slots) {
  return slots.includes("subject") && slots.includes("predicate") && slots.includes("object");
}
function canonicalizeEntityValues(slots, values) {
  if (!isTripletShaped(slots)) return values;
  let touched = false;
  const out = { ...values };
  for (const slot of ENTITY_SLOTS) {
    const v = out[slot];
    if (typeof v !== "string") continue;
    const c = canonicalEntity(v);
    if (c !== v) {
      out[slot] = c;
      touched = true;
    }
  }
  return touched ? out : values;
}
var NOTE_EXT, ENTITY_SLOTS;
var init_entity_canon = __esm({
  "kbdb/src/actions/entity-canon.ts"() {
    "use strict";
    NOTE_EXT = /\.(md|markdown|mdx|txt|org)$/i;
    ENTITY_SLOTS = ["subject", "object"];
  }
});

// kbdb/src/actions/library-predicate.ts
function libraryOf(expr) {
  return `COALESCE(NULLIF(${expr}, ''), '${UNLABELLED_LIBRARY}')`;
}
function libraryOfValue(value) {
  const v = (value ?? "").trim();
  return v === "" ? UNLABELLED_LIBRARY : v;
}
function parseLibraryList(raw2) {
  if (!raw2) return void 0;
  const libs = raw2.split(",").map((s) => s.trim()).filter(Boolean);
  return libs.length > 0 ? libs : void 0;
}
var UNLABELLED_LIBRARY, ENTRY_LIBRARY_EXPR, ENTRY_LIBRARY, ENTRY_UNLABELLED;
var init_library_predicate = __esm({
  "kbdb/src/actions/library-predicate.ts"() {
    "use strict";
    UNLABELLED_LIBRARY = "general";
    ENTRY_LIBRARY_EXPR = "json_extract(metadata_json, '$.library')";
    ENTRY_LIBRARY = libraryOf(ENTRY_LIBRARY_EXPR);
    ENTRY_UNLABELLED = `(${ENTRY_LIBRARY_EXPR} IS NULL OR ${ENTRY_LIBRARY_EXPR} = '')`;
  }
});

// kbdb/src/actions/library-map-store.ts
function mapContent(library, narrative, coreNames) {
  const core = coreNames.length ? coreNames.join("\u3001") : "\uFF08\u5C1A\u7121 entities\uFF09";
  const text = narrative?.trim();
  if (!text) return `${library}\u3002\u6838\u5FC3\uFF1A${core}`;
  const sep = /[。．.！!？?；;]$/.test(text) ? "" : "\u3002";
  return `${library}\uFF1A${text}${sep}\u6838\u5FC3\uFF1A${core}`;
}
async function ensureLibraryMapTemplate(db) {
  const existing = await getTemplate(db, LIBRARY_MAP_TEMPLATE_NAME);
  if (existing) {
    const slots = JSON.parse(existing.slots_json);
    const missing = LIBRARY_MAP_SLOTS.filter((s) => !slots.includes(s));
    const patch = {};
    if (existing.description !== LIBRARY_MAP_TEMPLATE_DESCRIPTION) patch.description = LIBRARY_MAP_TEMPLATE_DESCRIPTION;
    if (missing.length) patch.slots = [...slots, ...missing];
    if (patch.description !== void 0 || patch.slots !== void 0) await updateTemplate(db, existing.id, patch);
    return;
  }
  try {
    await createTemplate(db, {
      id: LIBRARY_MAP_TEMPLATE_ID,
      name: LIBRARY_MAP_TEMPLATE_NAME,
      description: LIBRARY_MAP_TEMPLATE_DESCRIPTION,
      slots: LIBRARY_MAP_SLOTS,
      created_by: "system"
    }, { skipShapeGate: true });
  } catch {
    if (!await getTemplate(db, LIBRARY_MAP_TEMPLATE_NAME)) throw new Error("ensureLibraryMapTemplate failed");
  }
}
async function ensureTripletLibrarySlot(db, tripletTemplate) {
  const tpl = await getTemplate(db, tripletTemplate);
  if (!tpl) throw new Error(`triplet template not found: ${tripletTemplate}`);
  const slots = JSON.parse(tpl.slots_json);
  if (slots.includes("library")) return false;
  await updateTemplate(db, tpl.id, { slots: [...slots, "library"] });
  return true;
}
function setFor(store2, db) {
  let s = store2.get(db);
  if (!s) {
    s = /* @__PURE__ */ new Set();
    store2.set(db, s);
  }
  return s;
}
function ensureTemplateOnce(db) {
  let p = templateReady.get(db);
  if (!p) {
    p = ensureLibraryMapTemplate(db).catch((e) => {
      templateReady.delete(db);
      throw e;
    });
    templateReady.set(db, p);
  }
  return p;
}
function nextWriteSeq() {
  writeSeqCounter += 1;
  return writeSeqCounter;
}
async function hexDigest(input, chars) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, chars);
}
function ownerKey(owner) {
  return owner || "";
}
async function ownerHash(owner) {
  return hexDigest(`owner ${ownerKey(owner)}`, 16);
}
async function mapIdentity(owner, library) {
  const oh = await ownerHash(owner);
  const mh = await hexDigest(`map ${ownerKey(owner)} ${library}`, 32);
  return { id: `lmap_${mh}`, pageName: `${MAP_PAGE_PREFIX}${oh}:${library}` };
}
async function adoptionMarkerId(owner) {
  return `lmapo_${await hexDigest(`adopted ${ownerKey(owner)}`, 32)}`;
}
function parseMeta(raw2) {
  if (!raw2) return null;
  try {
    const v = JSON.parse(raw2);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
function countedLibraryOf(e) {
  if (!e) return null;
  if (e.src_id != null) return null;
  if (!e.templates || e.templates.length === 0) return null;
  if (e.templates.some((t) => NOT_KNOWLEDGE_TEMPLATES.includes(t))) return null;
  if (e.content == null && e.metadata_json == null) return null;
  const meta = parseMeta(e.metadata_json);
  if (meta?.kind === "library_map") return null;
  const lib = meta?.library;
  return libraryOfValue(lib === void 0 || lib === null ? null : String(lib));
}
function countedEntrySql() {
  const names = NOT_KNOWLEDGE_TEMPLATES.map((t) => `'${t}'`).join(", ");
  return `src_id IS NULL
         AND (content IS NOT NULL OR metadata_json IS NOT NULL)
         AND COALESCE(json_extract(metadata_json, '$.kind'), '') <> 'library_map'
         AND EXISTS (SELECT 1 FROM entries kb WHERE kb.src_id = entries.id AND kb.rel_id = '${SYS_BELONGS}' AND kb.dst_id <> '${SYS_ROOT}')
         AND NOT EXISTS (SELECT 1 FROM entries kn JOIN templates kt ON kt.id = kn.dst_id
                          WHERE kn.src_id = entries.id AND kn.rel_id = '${SYS_BELONGS}' AND kt.name IN (${names}))`;
}
function tripletContribution(values) {
  if (!values) return null;
  const status = values.status;
  if (status !== void 0 && status !== null && status !== "active") return null;
  return {
    library: libraryOfValue(values.library),
    subject: values.subject ?? null,
    object: values.object ?? null,
    predicate: values.predicate ?? null
  };
}
function sameContribution(a, b) {
  return a.library === b.library && a.subject === b.subject && a.object === b.object && a.predicate === b.predicate;
}
function parseArray(raw2) {
  if (!raw2) return [];
  try {
    const v = JSON.parse(raw2);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function entitiesToPairs(raw2) {
  const out = [];
  for (const e of parseArray(raw2)) {
    const r = e;
    if (typeof r?.name === "string" && typeof r.degree === "number") out.push([r.name, r.degree]);
  }
  return out;
}
function relationsToPairs(raw2) {
  const out = [];
  for (const e of parseArray(raw2)) {
    const r = e;
    if (typeof r?.predicate === "string" && typeof r.count === "number") out.push([r.predicate, r.count]);
  }
  return out;
}
function sortPairs(pairs) {
  pairs.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
function bump2(pairs, key, delta, capacity) {
  const i = pairs.findIndex((p) => p[0] === key);
  if (i >= 0) {
    pairs[i][1] += delta;
    if (pairs[i][1] <= 0) pairs.splice(i, 1);
    return;
  }
  if (delta <= 0) return;
  if (pairs.length < capacity) {
    pairs.push([key, delta]);
    return;
  }
  let min = 0;
  for (let j = 1; j < pairs.length; j++) {
    if (pairs[j][1] < pairs[min][1] || pairs[j][1] === pairs[min][1] && pairs[j][0] > pairs[min][0]) min = j;
  }
  pairs[min] = [key, pairs[min][1] + delta];
}
function top3Key(raw2) {
  return entitiesToPairs(raw2).slice(0, 3).map((p) => p[0]).join(" ");
}
async function bumpCounter(db, id, delta) {
  await db.run(
    `UPDATE entries
          SET content = CAST(MAX(0, CAST(COALESCE(NULLIF(content, ''), '0') AS INTEGER) + ?) AS TEXT),
              updated_at = unixepoch()
        WHERE id = ?`,
    [delta, id]
  );
}
async function compareAndSetCell(db, id, mutate) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.first("SELECT content FROM entries WHERE id = ?", [id]);
    if (!row) return null;
    const next = mutate(row.content);
    if (next === row.content) return { before: row.content, after: next };
    const res = await db.run("UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ? AND content IS ?", [next, id, row.content]);
    const changes = res?.meta?.changes;
    if (changes === void 0 || changes > 0) return { before: row.content, after: next };
  }
  throw new Error(`library map cell stayed contended after 5 attempts: ${id}`);
}
async function readCellsById(db, ids) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await db.all(`SELECT id, content, updated_at FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, [...chunk]);
    for (const r of res.results ?? []) out.set(r.id, { content: r.content, updated_at: r.updated_at });
  }
  return out;
}
async function refreshMapSentence(db, mapId, library) {
  const cells = await readCellsById(db, [cellId(mapId, "narrative"), cellId(mapId, "top_entities")]);
  const narrative = cells.get(cellId(mapId, "narrative"))?.content ?? "";
  const top = entitiesToPairs(cells.get(cellId(mapId, "top_entities"))?.content ?? null).slice(0, 3).map((p) => p[0]);
  const content = mapContent(library, narrative, top);
  await db.run("UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ? AND content IS NOT ?", [content, mapId, content]);
}
function defaultMapValues(library) {
  return {
    library,
    narrative: "",
    top_entities: "[]",
    relation_profile: "[]",
    bridges: "[]",
    triplet_count: "0",
    commit_hash: "",
    status: "active",
    entry_count: "0"
  };
}
async function createMapRecord(db, owner, library, seed) {
  await ensureTemplateOnce(db);
  const ident = await mapIdentity(owner, library);
  const values = { ...defaultMapValues(library), ...seed };
  const top = entitiesToPairs(values.top_entities).slice(0, 3).map((p) => p[0]);
  await insertEntryRow(db, {
    id: ident.id,
    content: mapContent(library, values.narrative, top),
    owner_id: owner,
    page_name: ident.pageName,
    metadata_json: JSON.stringify({ kind: "library_map", library })
  }, { ignore: true });
  await createRecord(db, {
    template: LIBRARY_MAP_TEMPLATE_NAME,
    record_id: ident.id,
    values,
    owner_id: owner,
    derived_cell_ids: true
  });
  return ident.id;
}
async function ensureMapRecord(db, owner, library) {
  const ident = await mapIdentity(owner, library);
  const known = setFor(knownMaps, db);
  if (known.has(ident.id)) return ident.id;
  const lastSlot = LIBRARY_MAP_SLOTS[LIBRARY_MAP_SLOTS.length - 1];
  const hit = await db.first("SELECT id FROM entries WHERE id = ?", [cellId(ident.id, lastSlot)]);
  if (!hit) await createMapRecord(db, owner, library, {});
  known.add(ident.id);
  return ident.id;
}
async function putStoredMap(db, owner, library, values) {
  const mapId = await createMapRecord(db, owner, library, values);
  for (const [slot, content] of Object.entries(values)) {
    await db.run("UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ? AND content IS NOT ?", [content, cellId(mapId, slot), content]);
  }
  await refreshMapSentence(db, mapId, library);
  setFor(knownMaps, db).add(mapId);
  return mapId;
}
async function putNarrative(db, owner, library, narrative) {
  await ensureOwnerAdopted(db, owner, nextWriteSeq());
  const mapId = await ensureMapRecord(db, owner, library);
  await db.run("UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ?", [narrative, cellId(mapId, "narrative")]);
  await refreshMapSentence(db, mapId, library);
}
function ownerClause(column, owner) {
  if (owner === void 0) return { sql: "", params: [] };
  if (owner === null) return { sql: ` AND +${column} IS NULL`, params: [] };
  return { sql: ` AND +${column} = ?`, params: [owner] };
}
function tripletCellsSql(ownerSql) {
  const cols = TRIPLET_SUMMARY_SLOTS.map((s) => `MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_${s}' THEN v.content END) AS ${s}`).join(",\n            ");
  const rels = TRIPLET_SUMMARY_SLOTS.map((s) => `'fld_' || b.dst_id || '_${s}'`).join(", ");
  return `SELECT b.src_id AS rid,
            ${cols}
          FROM entries b
          LEFT JOIN entries r ON r.src_id = b.src_id AND r.rel_id IN (${rels})
          LEFT JOIN entries v ON v.id = r.dst_id
          WHERE b.rel_id = 'sys_belongs' AND b.dst_id = ?${ownerSql}
          GROUP BY b.src_id`;
}
async function aggregateTripletSummaries(db, tripletTemplateId, owner, opts = {}) {
  const oc = ownerClause("b.owner_id", owner);
  const withPrefix = !!(opts.sourcePrefix && opts.library);
  const labelled = withPrefix ? `CASE WHEN t.library IS NULL AND t.source_uri LIKE ? || '%' THEN ? ELSE ${libraryOf("t.library")} END` : libraryOf("t.library");
  const labelParams = withPrefix ? [opts.sourcePrefix, opts.library] : [];
  const filter = opts.library ? "WHERE library = ?" : "";
  const filterParams = opts.library ? [opts.library] : [];
  const head = `WITH t AS (${tripletCellsSql(oc.sql)}),
      act AS (SELECT subject, object, predicate, ${labelled} AS library FROM t WHERE COALESCE(t.status, 'active') = 'active'),
      lib AS (SELECT * FROM act ${filter})`;
  const params = [tripletTemplateId, ...oc.params, ...labelParams, ...filterParams];
  const [countRes, entRes, relRes] = await Promise.all([
    db.all(`${head} SELECT library, COUNT(*) AS n FROM lib GROUP BY library`, [...params]),
    db.all(
      `${head},
         ent AS (SELECT subject AS name, library FROM lib WHERE subject IS NOT NULL
                 UNION ALL SELECT object AS name, library FROM lib WHERE object IS NOT NULL),
         deg AS (SELECT library, name, COUNT(*) AS n FROM ent GROUP BY library, name),
         ranked AS (SELECT library, name, n, ROW_NUMBER() OVER (PARTITION BY library ORDER BY n DESC, name ASC) AS rn FROM deg)
         SELECT library, name, n FROM ranked WHERE rn <= ? ORDER BY library, rn`,
      [...params, ENTITY_SKETCH_SIZE]
    ),
    db.all(
      `${head},
         deg AS (SELECT library, predicate AS name, COUNT(*) AS n FROM lib WHERE predicate IS NOT NULL GROUP BY library, predicate),
         ranked AS (SELECT library, name, n, ROW_NUMBER() OVER (PARTITION BY library ORDER BY n DESC, name ASC) AS rn FROM deg)
         SELECT library, name, n FROM ranked WHERE rn <= ? ORDER BY library, rn`,
      [...params, PREDICATE_SKETCH_SIZE]
    )
  ]);
  const out = /* @__PURE__ */ new Map();
  const get = (library) => {
    const key = String(library);
    let s = out.get(key);
    if (!s) {
      s = { count: 0, entities: [], relations: [] };
      out.set(key, s);
    }
    return s;
  };
  for (const r of countRes.results ?? []) get(r.library).count = r.n;
  for (const r of entRes.results ?? []) get(r.library).entities.push({ name: r.name, degree: r.n });
  for (const r of relRes.results ?? []) get(r.library).relations.push({ predicate: r.name, count: r.n });
  return out;
}
async function aggregateEntryCounts(db, owner, library) {
  const params = owner === null ? [] : [owner];
  if (library) params.push(library);
  const res = await db.all(
    `SELECT ${ENTRY_LIBRARY} AS library, COUNT(*) AS n
         FROM entries
        WHERE ${owner === null ? "owner_id IS NULL" : "owner_id = ?"}
          AND ${countedEntrySql()}
          ${library ? `AND ${ENTRY_LIBRARY} = ?` : ""}
        GROUP BY ${ENTRY_LIBRARY}`,
    [...params]
  );
  const out = /* @__PURE__ */ new Map();
  for (const r of res.results ?? []) out.set(String(r.library), r.n);
  return out;
}
async function portalLibraryNames(db, owner) {
  const tpl = await getTemplate(db, PORTAL_LIBRARY_TEMPLATE);
  if (!tpl) return [];
  const oc = ownerClause("b.owner_id", owner);
  const res = await db.all(
    `SELECT MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_name' THEN v.content END) AS name
         FROM entries b
         LEFT JOIN entries r ON r.src_id = b.src_id AND r.rel_id = 'fld_' || b.dst_id || '_name'
         LEFT JOIN entries v ON v.id = r.dst_id
        WHERE b.rel_id = 'sys_belongs' AND b.dst_id = ?${oc.sql}
        GROUP BY b.src_id`,
    [tpl.id, ...oc.params]
  );
  return (res.results ?? []).map((r) => r.name?.trim() ?? "").filter(Boolean);
}
async function readLegacyMaps(db, owner) {
  const tpl = await getTemplate(db, LIBRARY_MAP_TEMPLATE_NAME);
  if (!tpl) return { byLibrary: /* @__PURE__ */ new Map(), activeIds: [] };
  const oc = ownerClause("b.owner_id", owner);
  const res = await db.all(
    `WITH m AS (
         SELECT b.src_id AS rid,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_library' THEN v.content END) AS library,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_narrative' THEN v.content END) AS narrative,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_top_entities' THEN v.content END) AS top_entities,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_relation_profile' THEN v.content END) AS relation_profile,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_triplet_count' THEN v.content END) AS triplet_count,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_commit_hash' THEN v.content END) AS commit_hash,
           MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_status' THEN v.content END) AS status,
           MAX(r.created_at) AS ts
         FROM entries b
         LEFT JOIN entries r ON r.src_id = b.src_id AND r.rel_id != 'sys_belongs'
         LEFT JOIN entries v ON v.id = r.dst_id
         WHERE b.rel_id = 'sys_belongs' AND b.dst_id = ?${oc.sql}
           AND substr(b.src_id, 1, 5) != 'lmap_'
         GROUP BY b.src_id)
       SELECT * FROM m WHERE COALESCE(m.status, 'active') = 'active' AND m.library IS NOT NULL
       ORDER BY m.ts DESC`,
    [tpl.id, ...oc.params]
  );
  const byLibrary = /* @__PURE__ */ new Map();
  const activeIds = [];
  for (const r of res.results ?? []) {
    activeIds.push(r.rid);
    if (!byLibrary.has(r.library)) byLibrary.set(r.library, r);
  }
  return { byLibrary, activeIds };
}
async function isOwnerAdopted(db, owner) {
  const key = ownerKey(owner);
  const adopted = setFor(adoptedOwners, db);
  if (adopted.has(key)) return true;
  const hit = await db.first("SELECT id FROM entries WHERE id = ?", [await adoptionMarkerId(owner)]);
  if (hit) adopted.add(key);
  return !!hit;
}
async function ensureOwnerAdopted(db, owner, writeSeq) {
  if (await isOwnerAdopted(db, owner)) return { baselineIncludesWrite: false };
  const key = ownerKey(owner);
  let registry = adoptionJobs.get(db);
  if (!registry) {
    registry = /* @__PURE__ */ new Map();
    adoptionJobs.set(db, registry);
  }
  const jobs = registry;
  let job = jobs.get(key);
  if (!job) {
    const seq = nextWriteSeq();
    const done = adoptOwner(db, owner).finally(() => jobs.delete(key));
    job = { seq, done };
    jobs.set(key, job);
  }
  await job.done;
  setFor(adoptedOwners, db).add(key);
  return { baselineIncludesWrite: job.seq > writeSeq };
}
async function adoptOwner(db, owner) {
  await ensureTemplateOnce(db);
  const tpl = await getTemplate(db, DEFAULT_TRIPLET_TEMPLATE);
  const summaries = tpl ? await aggregateTripletSummaries(db, tpl.id, owner) : /* @__PURE__ */ new Map();
  const entryCounts = await aggregateEntryCounts(db, owner);
  const legacyOwn = await readLegacyMaps(db, owner);
  const emptyLegacy = /* @__PURE__ */ new Map();
  const legacyShared = owner !== null ? (await readLegacyMaps(db, null)).byLibrary : emptyLegacy;
  const portalNames = await portalLibraryNames(db, owner);
  const libraries = /* @__PURE__ */ new Set([
    ...summaries.keys(),
    ...entryCounts.keys(),
    ...legacyOwn.byLibrary.keys(),
    ...portalNames
  ]);
  for (const library of libraries) {
    const s = summaries.get(library);
    const values = {
      triplet_count: String(s?.count ?? 0),
      top_entities: JSON.stringify(s?.entities ?? []),
      relation_profile: JSON.stringify(s?.relations ?? []),
      entry_count: String(entryCounts.get(library) ?? 0)
    };
    const own = legacyOwn.byLibrary.get(library);
    const shared = legacyShared.get(library);
    const narrative = own?.narrative?.trim() || shared?.narrative?.trim();
    if (narrative) values.narrative = narrative;
    const commit = own?.commit_hash || shared?.commit_hash;
    if (commit) values.commit_hash = commit;
    await putStoredMap(db, owner, library, values);
  }
  for (const rid of legacyOwn.activeIds) {
    await updateRecord(db, rid, { status: "superseded" });
    await db.run(
      `UPDATE entries SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.status', 'deprecated'), updated_at = unixepoch()
          WHERE id = ? AND content IS NOT NULL`,
      [rid]
    );
  }
  await insertEntryRow(db, { id: await adoptionMarkerId(owner), owner_id: owner }, { ignore: true });
}
function logMapFailure(what, e) {
  console.error(`[library-map] ${what}\u6C92\u80FD\u8A18\u9032\u5730\u5716\uFF08\u5730\u5716\u6578\u5B57\u53EF\u80FD\u843D\u5F8C\uFF1BPOST /map/recompute?library= \u53EF\u6821\u6B63\uFF09`, e);
}
function isMapTrackedTemplate(templateName) {
  return templateName === DEFAULT_TRIPLET_TEMPLATE || templateName === PORTAL_LIBRARY_TEMPLATE;
}
async function applyTripletContribution(db, owner, c, sign) {
  const mapId = await ensureMapRecord(db, owner, c.library);
  await bumpCounter(db, cellId(mapId, "triplet_count"), sign);
  let sentenceStale = false;
  const names = [c.subject, c.object].filter((n2) => n2 !== null);
  if (names.length) {
    const r = await compareAndSetCell(db, cellId(mapId, "top_entities"), (raw2) => {
      const pairs = entitiesToPairs(raw2);
      for (const n2 of names) bump2(pairs, n2, sign, ENTITY_SKETCH_SIZE);
      sortPairs(pairs);
      return JSON.stringify(pairs.map(([name, degree]) => ({ name, degree })));
    });
    if (r && top3Key(r.before) !== top3Key(r.after)) sentenceStale = true;
  }
  if (c.predicate !== null) {
    const predicate = c.predicate;
    await compareAndSetCell(db, cellId(mapId, "relation_profile"), (raw2) => {
      const pairs = relationsToPairs(raw2);
      bump2(pairs, predicate, sign, PREDICATE_SKETCH_SIZE);
      sortPairs(pairs);
      return JSON.stringify(pairs.map(([p, count]) => ({ predicate: p, count })));
    });
  }
  if (sentenceStale) await refreshMapSentence(db, mapId, c.library);
}
async function noteRecordWrite(db, templateName, ownerId, before, after) {
  if (!isMapTrackedTemplate(templateName)) return;
  const owner = ownerId || null;
  const writeSeq = nextWriteSeq();
  try {
    if (templateName === PORTAL_LIBRARY_TEMPLATE) {
      const name = after?.name?.trim();
      if (!name) return;
      await ensureOwnerAdopted(db, owner, writeSeq);
      await ensureMapRecord(db, owner, name);
      return;
    }
    const b = tripletContribution(before);
    const a = tripletContribution(after);
    if (!b && !a) return;
    if (b && a && sameContribution(b, a)) return;
    const { baselineIncludesWrite } = await ensureOwnerAdopted(db, owner, writeSeq);
    if (baselineIncludesWrite) return;
    if (b) await applyTripletContribution(db, owner, b, -1);
    if (a) await applyTripletContribution(db, owner, a, 1);
  } catch (e) {
    logMapFailure("\u4E09\u5143\u7D44\u7570\u52D5", e);
  }
}
async function noteEntriesChanged(db, changes) {
  const deltas = /* @__PURE__ */ new Map();
  const add2 = (owner, library, delta) => {
    const k = `${ownerKey(owner)} ${library}`;
    const cur = deltas.get(k) ?? { owner, library, delta: 0 };
    cur.delta += delta;
    deltas.set(k, cur);
  };
  for (const { before, after } of changes) {
    const bl = countedLibraryOf(before);
    const al = countedLibraryOf(after);
    const bo = before?.owner_id || null;
    const ao = after?.owner_id || null;
    if (bl !== null && al !== null && bl === al && bo === ao) continue;
    if (bl !== null) add2(bo, bl, -1);
    if (al !== null) add2(ao, al, 1);
  }
  const pending2 = [...deltas.values()].filter((d) => d.delta !== 0);
  const cardChanges = changes.filter((ch) => cardPageChanged(ch.before, ch.after));
  if (!pending2.length && !cardChanges.length) return;
  const writeSeq = nextWriteSeq();
  if (pending2.length) {
    try {
      const byOwner = /* @__PURE__ */ new Map();
      for (const d of pending2) {
        const k = ownerKey(d.owner);
        const g = byOwner.get(k) ?? { owner: d.owner, items: [] };
        g.items.push(d);
        byOwner.set(k, g);
      }
      for (const { owner, items } of byOwner.values()) {
        const { baselineIncludesWrite } = await ensureOwnerAdopted(db, owner, writeSeq);
        if (baselineIncludesWrite) continue;
        for (const d of items) {
          const mapId = await ensureMapRecord(db, owner, d.library);
          await bumpCounter(db, cellId(mapId, "entry_count"), d.delta);
        }
      }
    } catch (e) {
      logMapFailure("\u5361\u7247\u7570\u52D5", e);
    }
  }
  if (cardChanges.length) {
    try {
      await noteCardPagesChanged(db, cardChanges);
    } catch (e) {
      logMapFailure("\u5361\u5F35\u6578\u7570\u52D5", e);
    }
  }
}
async function tallyIdentity(owner, library) {
  const oh = await ownerHash(owner);
  const lh = await hexDigest(`card-tally ${ownerKey(owner)} ${library}`, 32);
  return { id: `lmapt~${lh}`, pageName: `${CARD_TALLY_PAGE_PREFIX}${oh}:${library}` };
}
async function tallySeededMarkerId(owner) {
  return `lmapt~seeded2_${await hexDigest(`card-tally-seeded2 ${ownerKey(owner)}`, 32)}`;
}
async function cardMarkerPrefix(owner, library) {
  return `lmapp~${await hexDigest(`card-mark ${ownerKey(owner)} ${library}`, 24)}~`;
}
async function cardMarkerId(owner, library, page) {
  return `${await cardMarkerPrefix(owner, library)}${await hexDigest(`card-mark-page ${page}`, 32)}`;
}
async function claimCardMarker(db, k) {
  const st = entryRowStatement({ id: await cardMarkerId(k.owner, k.library, k.page), owner_id: k.owner }, { ignore: true });
  return changesOf(await db.run(st.sql, st.params)) > 0;
}
async function releaseCardMarker(db, k) {
  return changesOf(await db.run("DELETE FROM entries WHERE id = ?", [await cardMarkerId(k.owner, k.library, k.page)])) > 0;
}
function activeCardOf(e) {
  if (!e) return null;
  if (e.src_id != null) return null;
  if (!e.templates || !e.templates.includes("block")) return null;
  const page = e.page_name;
  if (!page) return null;
  const meta = parseMeta(e.metadata_json);
  if (meta?.kind === "library_map") return null;
  if (meta?.status === "deprecated") return null;
  const lib = meta?.library;
  return { owner: e.owner_id || null, library: libraryOfValue(lib === void 0 || lib === null ? null : String(lib)), page };
}
function cardPageChanged(before, after) {
  return !sameCardKey(activeCardOf(before), activeCardOf(after));
}
function ownerFilter(owner) {
  return owner === null ? { sql: " AND +owner_id IS NULL", params: [] } : { sql: " AND +owner_id = ?", params: [owner] };
}
async function aggregateCardCounts(db, owner, library) {
  const out = /* @__PURE__ */ new Map();
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl) return out;
  const m = membersOf(blockTpl, owner);
  const oc = owner === null ? " AND +owner_id IS NULL" : "";
  const res = await db.all(
    `SELECT library, COUNT(*) AS n FROM (
         SELECT DISTINCT ${ENTRY_LIBRARY} AS library, page_name
           FROM ${m.from}
          WHERE ${CARD_ACTIVE_SQL}${oc}
            ${library ? `AND ${ENTRY_LIBRARY} = ?` : ""}
       ) GROUP BY library`,
    [...m.params, ...library ? [library] : []]
  );
  for (const r of res.results ?? []) out.set(String(r.library), r.n);
  return out;
}
async function aggregateCardPages(db, owner, library) {
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl) return [];
  const m = membersOf(blockTpl, owner);
  const oc = owner === null ? " AND +owner_id IS NULL" : "";
  const res = await db.all(
    `SELECT DISTINCT ${ENTRY_LIBRARY} AS library, page_name
           FROM ${m.from}
          WHERE ${CARD_ACTIVE_SQL}${oc}
            ${library ? `AND ${ENTRY_LIBRARY} = ?` : ""}`,
    [...m.params, ...library ? [library] : []]
  );
  return (res.results ?? []).map((r) => ({ library: String(r.library), page: String(r.page_name) }));
}
async function syncCardMarkers(db, owner, library, pages) {
  const prefix = await cardMarkerPrefix(owner, library);
  const have = await db.all("SELECT id FROM entries WHERE id >= ? AND id < ?", [prefix, `${prefix}~`]);
  const want = /* @__PURE__ */ new Map();
  for (const page of pages) want.set(await cardMarkerId(owner, library, page), page);
  const haveIds = new Set((have.results ?? []).map((r) => r.id));
  const stale = [...haveIds].filter((id) => !want.has(id));
  const missing = [...want.keys()].filter((id) => !haveIds.has(id));
  for (let i = 0; i < stale.length; i += 50) {
    await db.batch(stale.slice(i, i + 50).map((id) => ({ sql: "DELETE FROM entries WHERE id = ?", params: [id] })));
  }
  for (let i = 0; i < missing.length; i += 50) {
    await db.batch(missing.slice(i, i + 50).map((id) => entryRowStatement({ id, owner_id: owner }, { ignore: true })));
  }
}
async function activeBlocksOfPage(db, blockTpl, k) {
  const oc = ownerFilter(k.owner);
  const row = await db.first(
    `SELECT COUNT(*) AS n FROM entries
        WHERE page_name = ? AND src_id IS NULL${oc.sql}
          AND ${ENTRY_LIBRARY} = ?
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND ${belongsToSql()}`,
    [k.page, ...oc.params, k.library, blockTpl]
  );
  return Number(row?.n ?? 0);
}
async function setTally(db, owner, library, n2) {
  const ident = await tallyIdentity(owner, library);
  const tpl = await ensureKindTemplate(db, CARD_TALLY_TEMPLATE);
  await insertEntryRow(db, { id: ident.id, content: String(n2), owner_id: owner, page_name: ident.pageName }, { ignore: true });
  await insertBelongs(db, ident.id, tpl, owner);
  await db.run("UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ? AND content IS NOT ?", [String(n2), ident.id, String(n2)]);
}
async function bumpTally(db, owner, library, delta) {
  const ident = await tallyIdentity(owner, library);
  const hit = await db.first("SELECT id FROM entries WHERE id = ?", [ident.id]);
  if (!hit) {
    await setTally(db, owner, library, (await aggregateCardCounts(db, owner, library)).get(library) ?? 0);
    return;
  }
  await bumpCounter(db, ident.id, delta);
}
async function ensureCardTalliesSeeded(db, owner) {
  const seeded = setFor(seededTallyOwners, db);
  const key = ownerKey(owner);
  if (seeded.has(key)) return false;
  const markerId = await tallySeededMarkerId(owner);
  const hit = await db.first("SELECT id FROM entries WHERE id = ?", [markerId]);
  if (hit) {
    seeded.add(key);
    return false;
  }
  const pages = await aggregateCardPages(db, owner);
  const byLib = /* @__PURE__ */ new Map();
  for (const { library, page } of pages) byLib.set(library, [...byLib.get(library) ?? [], page]);
  const oh = await ownerHash(owner);
  const lo = `${CARD_TALLY_PAGE_PREFIX}${oh}:`;
  const old = await db.all(
    "SELECT page_name, owner_id FROM entries WHERE page_name >= ? AND page_name < ?",
    [lo, `${CARD_TALLY_PAGE_PREFIX}${oh};`]
  );
  for (const r of old.results ?? []) {
    if ((r.owner_id ?? "") !== ownerKey(owner)) continue;
    const lib = r.page_name.slice(lo.length);
    if (!byLib.has(lib)) await setTally(db, owner, lib, 0);
  }
  for (const [library, libPages] of byLib) {
    await syncCardMarkers(db, owner, library, libPages);
    await setTally(db, owner, library, libPages.length);
  }
  await insertEntryRow(db, { id: markerId, owner_id: owner }, { ignore: true });
  seeded.add(key);
  return true;
}
async function readCardTallies(db, owner) {
  await ensureCardTalliesSeeded(db, owner);
  const oh = await ownerHash(owner);
  const lo = `${CARD_TALLY_PAGE_PREFIX}${oh}:`;
  const hi = `${CARD_TALLY_PAGE_PREFIX}${oh};`;
  const res = await db.all(
    "SELECT page_name, content, owner_id FROM entries WHERE page_name >= ? AND page_name < ?",
    [lo, hi]
  );
  const out = /* @__PURE__ */ new Map();
  for (const r of res.results ?? []) {
    if ((r.owner_id ?? "") !== owner) continue;
    const n2 = toInt(r.content);
    if (n2 > 0) out.set(r.page_name.slice(lo.length), n2);
  }
  return out;
}
async function recomputeCardTally(db, owner, library) {
  const pages = (await aggregateCardPages(db, owner, library)).map((p) => p.page);
  await syncCardMarkers(db, owner, library, pages);
  await setTally(db, owner, library, pages.length);
  return pages.length;
}
async function noteLibraryDeprecated(db, owner, library) {
  try {
    if (!await isCardTallySeeded(db, owner)) return;
    await syncCardMarkers(db, owner, library, []);
    await setTally(db, owner, library, 0);
  } catch (e) {
    logMapFailure("\u6574\u5EAB\u4E0B\u67B6", e);
  }
}
async function isCardTallySeeded(db, owner) {
  const seeded = setFor(seededTallyOwners, db);
  if (seeded.has(ownerKey(owner))) return true;
  const hit = await db.first("SELECT id FROM entries WHERE id = ?", [await tallySeededMarkerId(owner)]);
  if (hit) seeded.add(ownerKey(owner));
  return !!hit;
}
async function cardLibrariesOfPages(db, owner, pages) {
  const out = /* @__PURE__ */ new Map();
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl) return out;
  for (const page of [...new Set(pages)]) {
    const res = await db.all(
      `SELECT DISTINCT ${ENTRY_LIBRARY} AS library FROM entries
          WHERE page_name = ? AND src_id IS NULL AND +owner_id = ?
            AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
            AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
            AND ${belongsToSql()}`,
      [page, owner, blockTpl]
    );
    out.set(page, new Set((res.results ?? []).map((r) => String(r.library))));
  }
  return out;
}
async function noteCardLibrariesDiff(db, owner, before, after) {
  try {
    if (!await isCardTallySeeded(db, owner)) return;
    const d = /* @__PURE__ */ new Map();
    const add2 = (l, n2) => d.set(l, (d.get(l) ?? 0) + n2);
    for (const [page, libs] of before) {
      const now = after.get(page) ?? /* @__PURE__ */ new Set();
      for (const l of libs) if (!now.has(l) && await releaseCardMarker(db, { owner, library: l, page })) add2(l, -1);
      for (const l of now) if (!libs.has(l) && await claimCardMarker(db, { owner, library: l, page })) add2(l, 1);
    }
    for (const [library, delta] of d) if (delta !== 0) await bumpTally(db, owner, library, delta);
  } catch (e) {
    logMapFailure("\u4F9D\u4F86\u6E90\u4E0B\u67B6", e);
  }
}
async function noteCardPagesChanged(db, changes) {
  const net = /* @__PURE__ */ new Map();
  const bump1 = (k, d) => {
    if (!k) return;
    const id = `${ownerKey(k.owner)}\0${k.library}\0${k.page}`;
    const cur = net.get(id) ?? { key: k, blocks: 0 };
    cur.blocks += d;
    net.set(id, cur);
  };
  for (const { before, after } of changes) {
    const b = activeCardOf(before);
    const a = activeCardOf(after);
    if (sameCardKey(b, a)) continue;
    bump1(b, -1);
    bump1(a, 1);
  }
  const touched = [...net.values()].filter((x) => x.blocks !== 0);
  if (!touched.length) return;
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl) return;
  const owners = /* @__PURE__ */ new Map();
  const delta = /* @__PURE__ */ new Map();
  for (const { key } of touched) {
    const ok = ownerKey(key.owner);
    if (!owners.has(ok)) owners.set(ok, await ensureCardTalliesSeeded(db, key.owner));
    if (owners.get(ok)) continue;
    const nowBlocks = await activeBlocksOfPage(db, blockTpl, key);
    const flipped = nowBlocks > 0 ? await claimCardMarker(db, key) : await releaseCardMarker(db, key);
    if (!flipped) continue;
    const dk = `${ok}\0${key.library}`;
    const cur = delta.get(dk) ?? { owner: key.owner, library: key.library, n: 0 };
    cur.n += nowBlocks > 0 ? 1 : -1;
    delta.set(dk, cur);
  }
  for (const d of delta.values()) if (d.n !== 0) await bumpTally(db, d.owner, d.library, d.n);
}
function toInt(raw2) {
  const n2 = Number(raw2 ?? 0);
  return Number.isFinite(n2) ? Math.max(0, Math.floor(n2)) : 0;
}
function entitiesOf(raw2) {
  return entitiesToPairs(raw2 ?? null).map(([name, degree]) => ({ name, degree }));
}
function relationsOf(raw2) {
  return relationsToPairs(raw2 ?? null).map(([predicate, count]) => ({ predicate, count }));
}
async function readStoredRows(db, owner) {
  const oh = owner === void 0 ? "" : await ownerHash(owner);
  const lo = owner === void 0 ? MAP_PAGE_PREFIX : `${MAP_PAGE_PREFIX}${oh}:`;
  const hi = owner === void 0 ? MAP_PAGE_UPPER_ALL : `${MAP_PAGE_PREFIX}${oh};`;
  const res = await db.all("SELECT id, owner_id FROM entries WHERE page_name >= ? AND page_name < ?", [lo, hi]);
  const heads = (res.results ?? []).filter((r) => owner === void 0 || (r.owner_id ?? "") === owner);
  if (!heads.length) return [];
  const cells = await readCellsById(db, heads.flatMap((h) => LIBRARY_MAP_SLOTS.map((s) => cellId(h.id, s))));
  const out = [];
  for (const h of heads) {
    const get = (slot) => cells.get(cellId(h.id, slot));
    const library = get("library")?.content;
    if (!library) continue;
    let updated = 0;
    for (const s of LIBRARY_MAP_SLOTS) updated = Math.max(updated, get(s)?.updated_at ?? 0);
    out.push({
      record_id: h.id,
      owner_id: h.owner_id,
      library,
      narrative: get("narrative")?.content?.trim() || null,
      entities: entitiesOf(get("top_entities")?.content),
      relations: relationsOf(get("relation_profile")?.content),
      triplet_count: toInt(get("triplet_count")?.content),
      entry_count: toInt(get("entry_count")?.content),
      commit_hash: get("commit_hash")?.content || null,
      updated_at: updated
    });
  }
  return out;
}
function legacyToStored(rows, ownerId) {
  return [...rows].map((r) => ({
    record_id: r.rid,
    owner_id: ownerId,
    library: r.library,
    narrative: r.narrative?.trim() || null,
    entities: entitiesOf(r.top_entities),
    relations: relationsOf(r.relation_profile),
    triplet_count: toInt(r.triplet_count),
    entry_count: null,
    commit_hash: r.commit_hash || null,
    updated_at: r.ts ?? 0
  }));
}
function mergeByLibrary(maps) {
  const byLib = /* @__PURE__ */ new Map();
  for (const m of maps) {
    const cur = byLib.get(m.library);
    if (!cur) {
      byLib.set(m.library, { ...m, entities: [...m.entities], relations: [...m.relations] });
      continue;
    }
    cur.triplet_count += m.triplet_count;
    cur.entry_count = cur.entry_count === null || m.entry_count === null ? null : cur.entry_count + m.entry_count;
    cur.narrative = cur.narrative || m.narrative;
    cur.commit_hash = cur.commit_hash || m.commit_hash;
    cur.updated_at = Math.max(cur.updated_at, m.updated_at);
    const ents = cur.entities.map((e) => [e.name, e.degree]);
    for (const e of m.entities) {
      const i = ents.findIndex((p) => p[0] === e.name);
      if (i >= 0) ents[i][1] += e.degree;
      else ents.push([e.name, e.degree]);
    }
    sortPairs(ents);
    cur.entities = ents.slice(0, ENTITY_SKETCH_SIZE).map(([name, degree]) => ({ name, degree }));
    const rels = cur.relations.map((r) => [r.predicate, r.count]);
    for (const r of m.relations) {
      const i = rels.findIndex((p) => p[0] === r.predicate);
      if (i >= 0) rels[i][1] += r.count;
      else rels.push([r.predicate, r.count]);
    }
    sortPairs(rels);
    cur.relations = rels.slice(0, PREDICATE_SKETCH_SIZE).map(([predicate, count]) => ({ predicate, count }));
  }
  return [...byLib.values()];
}
async function readStoredMaps(db, owner) {
  const scope = owner || void 0;
  if (scope !== void 0) {
    if (await isOwnerAdopted(db, scope)) return readStoredRows(db, scope);
    const legacy2 = await readLegacyMaps(db, scope);
    return legacyToStored(legacy2.byLibrary.values(), scope);
  }
  const all = await readStoredRows(db, void 0);
  if (all.length) return mergeByLibrary(all);
  const legacy = await readLegacyMaps(db, void 0);
  return legacyToStored(legacy.byLibrary.values(), null);
}
var LIBRARY_MAP_TEMPLATE_ID, LIBRARY_MAP_TEMPLATE_NAME, LIBRARY_MAP_SLOTS, DEFAULT_TRIPLET_TEMPLATE, PORTAL_LIBRARY_TEMPLATE, ENTITY_SKETCH_SIZE, PREDICATE_SKETCH_SIZE, LIBRARY_MAP_TEMPLATE_DESCRIPTION, NOT_KNOWLEDGE_TEMPLATES, templateReady, adoptedOwners, knownMaps, adoptionJobs, writeSeqCounter, MAP_PAGE_PREFIX, MAP_PAGE_UPPER_ALL, LIBRARY_MAP_ID_PREFIX, NOT_LIBRARY_MAP_ROW, NOT_LIBRARY_MAP_CELL, cellId, TRIPLET_SUMMARY_SLOTS, CARD_TALLY_TEMPLATE, CARD_TALLY_PAGE_PREFIX, changesOf, seededTallyOwners, sameCardKey, CARD_ACTIVE_SQL;
var init_library_map_store = __esm({
  "kbdb/src/actions/library-map-store.ts"() {
    "use strict";
    init_record_crud();
    init_kind();
    init_library_predicate();
    LIBRARY_MAP_TEMPLATE_ID = "tpl-library-map";
    LIBRARY_MAP_TEMPLATE_NAME = "library_map";
    LIBRARY_MAP_SLOTS = [
      "library",
      "narrative",
      "top_entities",
      "relation_profile",
      "bridges",
      "triplet_count",
      "commit_hash",
      "status",
      "entry_count"
    ];
    DEFAULT_TRIPLET_TEMPLATE = "triplet";
    PORTAL_LIBRARY_TEMPLATE = "portal_library";
    ENTITY_SKETCH_SIZE = 128;
    PREDICATE_SKETCH_SIZE = 100;
    LIBRARY_MAP_TEMPLATE_DESCRIPTION = "per-library map block\uFF08\u85CF\u66F8\u5730\u5716\uFF1Atop_entities\uFF0Frelation_profile\uFF0Fbridges\uFF0Ftriplet_count \u7531 graph \u6A5F\u68B0\u5C0E\u51FA\uFF1Bnarrative \u7531 LLM \u8457\u4F5C\uFF0C\u7B97\u4E0D\u51FA\u4F86\u3001\u4E1F\u4E86\u56DE\u4E0D\u4F86\uFF1BArcrun#39\uFF0F#44\uFF09";
    NOT_KNOWLEDGE_TEMPLATES = [
      "execution_log",
      "execution_log_usage",
      "execution_log_retention_config",
      "credential",
      "embed_backfill_usage",
      "kbdb_maintenance_usage",
      "kbdb_entry_write_usage",
      "kbdb_fts_migration_cutoff",
      "recipe_stat",
      // 登入用的 head entry 與私有雲金鑰保管的密文列：都是營運資料，沒有 library，舊版（種類欄時代）漏列了，
      // 於是會被當成「一筆知識」算進 general。種類退場時順手補上（#301）。
      "portal_user_head",
      "credential_secret",
      // 正式 entity 與它的別名（inkstone/Arcrun#294 W2）：是圖上的節點，不是一筆知識卡。
      "entity",
      "alias",
      // 每庫卡張數的存量計數列（inkstone/Arcrun#393）：維護用的機制列，不是一筆知識。
      "library_card_tally"
    ];
    templateReady = /* @__PURE__ */ new WeakMap();
    adoptedOwners = /* @__PURE__ */ new WeakMap();
    knownMaps = /* @__PURE__ */ new WeakMap();
    adoptionJobs = /* @__PURE__ */ new WeakMap();
    writeSeqCounter = 0;
    MAP_PAGE_PREFIX = "library-map@";
    MAP_PAGE_UPPER_ALL = "library-mapA";
    LIBRARY_MAP_ID_PREFIX = "lmap";
    NOT_LIBRARY_MAP_ROW = `(substr(id, 1, 4) != '${LIBRARY_MAP_ID_PREFIX}' AND substr(id, 1, 9) != 'relb_${LIBRARY_MAP_ID_PREFIX}')`;
    NOT_LIBRARY_MAP_CELL = `(substr(id, 1, 4) != '${LIBRARY_MAP_ID_PREFIX}' OR instr(id, '~') = 0)`;
    cellId = (mapId, slot) => derivedCellIds(mapId, slot).value;
    TRIPLET_SUMMARY_SLOTS = ["subject", "object", "predicate", "status", "library", "source_uri"];
    CARD_TALLY_TEMPLATE = "library_card_tally";
    CARD_TALLY_PAGE_PREFIX = "library-cards@";
    changesOf = (res) => Number(res?.meta?.changes ?? 0);
    seededTallyOwners = /* @__PURE__ */ new WeakMap();
    sameCardKey = (a, b) => a === b || !!a && !!b && a.owner === b.owner && a.library === b.library && a.page === b.page;
    CARD_ACTIVE_SQL = `page_name IS NOT NULL AND page_name != ''
       AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
       AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'`;
  }
});

// kbdb/src/actions/library-index.ts
function glossOf(block) {
  if (!block) return null;
  const lines = String(block).split("\n");
  const body = lines.filter((l) => !GLOSS_HEADINGS.some((h) => l.trim().startsWith(h))).map((l) => l.trim()).filter(Boolean);
  if (body.length === 0) return null;
  const text = body.join(" ").replace(/\s+/g, " ").trim();
  return text || null;
}
async function listLibraryCards(db, f) {
  const library = f.library;
  const owner = f.owner_id ?? "";
  const limit = Math.min(Math.max(f.limit ?? DEFAULT_CARD_LIMIT, 1), MAX_CARD_LIMIT);
  const glossLike = GLOSS_HEADINGS.map(() => "content LIKE ?").join(" OR ");
  const glossParams = GLOSS_HEADINGS.map((h) => `${h}%`);
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl) return { library, cards: [], total: 0, has_index_card: false };
  const members = membersOf(blockTpl, f.owner_id);
  const byIndex = !!f.owner_id && library !== "" && library !== UNLABELLED_LIBRARY;
  const from = byIndex ? "entries" : members.from;
  const fromParams = byIndex ? [] : members.params;
  const where = byIndex ? `WHERE owner_id = ?
       AND ${ENTRY_LIBRARY_EXPR} = ?
       AND page_name IS NOT NULL AND page_name != ''
       AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
       AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
       AND EXISTS (SELECT 1 FROM entries bt WHERE bt.src_id = entries.id AND +bt.rel_id = '${SYS_BELONGS}' AND +bt.dst_id = ?)` : `WHERE page_name IS NOT NULL AND page_name != ''
       AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
       AND (? = '' OR owner_id = ?)
       AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
       AND ${ENTRY_LIBRARY} = ?`;
  const whereParams = byIndex ? [owner, library, blockTpl] : [owner, owner, library];
  const storedTotal = f.owner_id ? (await readCardTallies(db, f.owner_id)).get(library) ?? 0 : null;
  const [rowsRes, countRow, indexRow] = await Promise.all([
    db.all(
      `SELECT
           page_name,
           COUNT(*) AS block_count,
           MAX(CASE WHEN ${glossLike} THEN content END) AS gloss_block,
           MAX(json_extract(metadata_json, '$.source_path')) AS source_path,
           MAX(json_extract(metadata_json, '$.source')) AS source,
           MAX(updated_at) AS updated_at,
           MAX(parent_id) AS parent_id,
           MIN(id) AS entry_id
         FROM ${from}
         ${where}
         GROUP BY page_name
         ORDER BY MAX(updated_at) DESC, page_name ASC
         LIMIT ?`,
      [...glossParams, ...fromParams, ...whereParams, limit]
    ),
    storedTotal !== null ? Promise.resolve({ total: storedTotal }) : db.first(`SELECT COUNT(DISTINCT page_name) AS total FROM ${from} ${where}`, [...fromParams, ...whereParams]),
    // 🔴 目錄卡在不在，**不能靠掃上面那一頁**——它照 updated_at 排序，
    //    目錄卡很可能不在前 limit 名內 ⇒ 那樣會回報「沒有目錄」而其實有，
    //    而這個欄位正是呼叫端用來決定「要不要退回導出清單」的開關。
    //    它只有一張、名字固定，所以用卡名直接問一次（EXISTS，成本可忽略）。
    //    🔴 #393：改按頁名索引直接問（命中的只有各庫那一張 00-INDEX），不再從整個 owner 的成員名單走起。
    db.first(
      `SELECT 1 AS hit FROM entries
        WHERE page_name = ? AND src_id IS NULL AND (? = '' OR owner_id = ?)
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND ${ENTRY_LIBRARY} = ?
          AND ${belongsToSql()}
        LIMIT 1`,
      [INDEX_CARD_NAME, owner, owner, library, blockTpl]
    )
  ]);
  const cards = (rowsRes.results ?? []).map((r) => ({
    page_name: r.page_name,
    block_count: Number(r.block_count) || 0,
    gloss: glossOf(r.gloss_block),
    source_path: r.source_path ?? null,
    source: r.source ?? null,
    updated_at: Number(r.updated_at) || 0,
    parent_id: r.parent_id ?? null,
    entry_id: r.entry_id ?? null
  }));
  return {
    library,
    cards,
    total: countRow?.total ?? cards.length,
    has_index_card: !!indexRow
  };
}
async function listRecentCards(db, f) {
  const asked = [...new Set(f.libraries.map((l) => l.trim()).filter((l) => l !== ""))];
  const wantGeneral = asked.includes(UNLABELLED_LIBRARY);
  const libs = asked.filter((l) => l !== UNLABELLED_LIBRARY).slice(0, MAX_RECENT_LIBRARIES);
  const limit = Math.min(Math.max(f.limit ?? DEFAULT_CARD_LIMIT, 1), MAX_CARD_LIMIT);
  const since = Math.max(0, Math.floor(f.since));
  const blockTpl = await templateIdByName(db, "block");
  if (!blockTpl || libs.length === 0 && !wantGeneral) return { cards: [], truncated: false, since };
  const glossLike = GLOSS_HEADINGS.map(() => "content LIKE ?").join(" OR ");
  const glossParams = GLOSS_HEADINGS.map((h) => `${h}%`);
  const rows = [];
  if (libs.length > 0) {
    const res = await db.all(
      `SELECT
           ${ENTRY_LIBRARY_EXPR} AS library,
           page_name,
           COUNT(*) AS block_count,
           MAX(CASE WHEN ${glossLike} THEN content END) AS gloss_block,
           MAX(json_extract(metadata_json, '$.source_path')) AS source_path,
           MAX(json_extract(metadata_json, '$.source')) AS source,
           MAX(updated_at) AS updated_at,
           MAX(parent_id) AS parent_id,
           MIN(id) AS entry_id
         FROM entries
        WHERE owner_id = ?
          AND ${ENTRY_LIBRARY_EXPR} IN (${libs.map(() => "?").join(",")})
          AND created_at >= ?
          AND page_name IS NOT NULL AND page_name != ''
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries bt WHERE bt.src_id = entries.id AND +bt.rel_id = '${SYS_BELONGS}' AND +bt.dst_id = ?)
        GROUP BY ${ENTRY_LIBRARY_EXPR}, page_name
        ORDER BY MAX(updated_at) DESC, page_name ASC
        LIMIT ?`,
      [...glossParams, f.owner_id, ...libs, since, blockTpl, limit + 1]
    );
    rows.push(...res.results ?? []);
  }
  if (wantGeneral) {
    const res = await db.all(
      `SELECT
           '${UNLABELLED_LIBRARY}' AS library,
           page_name,
           COUNT(*) AS block_count,
           MAX(CASE WHEN ${glossLike} THEN content END) AS gloss_block,
           MAX(json_extract(metadata_json, '$.source_path')) AS source_path,
           MAX(json_extract(metadata_json, '$.source')) AS source,
           MAX(updated_at) AS updated_at,
           MAX(parent_id) AS parent_id,
           MIN(id) AS entry_id
         FROM entries
        WHERE owner_id = ?
          AND created_at >= ?
          AND ${ENTRY_LIBRARY} = '${UNLABELLED_LIBRARY}'
          AND page_name IS NOT NULL AND page_name != ''
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries bt WHERE bt.src_id = entries.id AND +bt.rel_id = '${SYS_BELONGS}' AND +bt.dst_id = ?)
        GROUP BY page_name
        ORDER BY MAX(updated_at) DESC, page_name ASC
        LIMIT ?`,
      [...glossParams, f.owner_id, since, blockTpl, limit + 1]
    );
    rows.push(...res.results ?? []);
  }
  rows.sort((a, b) => (Number(b.updated_at) || 0) - (Number(a.updated_at) || 0) || (a.page_name < b.page_name ? -1 : a.page_name > b.page_name ? 1 : 0));
  const cards = rows.slice(0, limit).map((r) => ({
    library: r.library,
    page_name: r.page_name,
    block_count: Number(r.block_count) || 0,
    gloss: glossOf(r.gloss_block),
    source_path: r.source_path ?? null,
    source: r.source ?? null,
    updated_at: Number(r.updated_at) || 0,
    parent_id: r.parent_id ?? null,
    entry_id: r.entry_id ?? null
  }));
  return { cards, truncated: rows.length > limit, since };
}
async function assertCursorBoundary(db, owner, cur) {
  if (!cur) return;
  const hit = await db.first(
    "SELECT 1 AS hit FROM entries WHERE rowid = ? AND created_at = ? AND owner_id = ?",
    [cur.rowid, cur.ts, owner]
  );
  if (!hit) throw new CursorError("bad_cursor");
}
function cursorKey(ts, rowid) {
  return `${String(ts).padStart(12, "0")}${String(rowid).padStart(16, "0")}`;
}
function encodeCursor(ts, rowid) {
  return btoa(JSON.stringify({ v: 1, created_at: ts, rowid })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeCursor(raw2) {
  let o;
  try {
    o = JSON.parse(atob(raw2.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    throw new CursorError("bad_cursor");
  }
  const r = o;
  if (!r || r.v !== 1 || !Number.isInteger(r.created_at) || !Number.isInteger(r.rowid) || r.created_at < 0 || r.rowid < 0) throw new CursorError("bad_cursor");
  return { ts: r.created_at, rowid: r.rowid };
}
async function listLibraryCardsPage(db, f) {
  const limit = f.limit ?? DEFAULT_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) throw new RangeError(`limit \u8981\u662F 1\uFF5E${MAX_PAGE_LIMIT} \u7684\u6574\u6578`);
  const library = f.library;
  const owner = f.owner_id ?? "";
  const cur = f.cursor ? decodeCursor(f.cursor) : null;
  const indexable = !!owner && library !== "" && library !== UNLABELLED_LIBRARY;
  if (!indexable) {
    if (cur) throw new CursorError("bad_cursor");
    const r = await listLibraryCards(db, { library, owner_id: f.owner_id, limit });
    return { library, items: r.cards, next_cursor: null, has_more: false, limit, total: r.total, has_index_card: r.has_index_card, paged: false };
  }
  await assertCursorBoundary(db, owner, cur);
  const blockTpl = await templateIdByName(db, "block");
  const total = (await readCardTallies(db, owner)).get(library) ?? 0;
  if (!blockTpl) return { library, items: [], next_cursor: null, has_more: false, limit, total: 0, has_index_card: false, paged: true };
  const scanCap = limit * PAGE_SCAN_FACTOR;
  const keyset = cur ? "AND (created_at, rowid) < (?, ?)" : "";
  const keysetParams = cur ? [cur.ts, cur.rowid] : [];
  const scan = await db.all(
    `SELECT rowid AS rid, created_at, page_name
         FROM entries
        WHERE owner_id = ?
          AND ${ENTRY_LIBRARY_EXPR} = ?
          ${keyset}
          AND page_name IS NOT NULL AND page_name != ''
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries mb WHERE mb.src_id = entries.id AND +mb.rel_id = '${SYS_BELONGS}' AND +mb.dst_id = ?)
        ORDER BY created_at DESC, rowid DESC
        LIMIT ?`,
    [owner, library, ...keysetParams, blockTpl, scanCap + 1]
  );
  const rows = scan.results ?? [];
  const chosen = [];
  const seen = /* @__PURE__ */ new Set();
  let consumed = 0;
  let cutByLimit = false;
  for (const r of rows.slice(0, scanCap)) {
    if (!seen.has(r.page_name)) {
      if (seen.size >= limit) {
        cutByLimit = true;
        break;
      }
      seen.add(r.page_name);
      chosen.push(r.page_name);
    }
    consumed++;
  }
  const hasMore = cutByLimit || rows.length > scanCap;
  const last = consumed > 0 ? rows[consumed - 1] : null;
  const nextCursor = hasMore && last ? encodeCursor(last.created_at, last.rid) : null;
  let items = [];
  if (chosen.length > 0) {
    const glossLike = GLOSS_HEADINGS.map(() => "content LIKE ?").join(" OR ");
    const glossParams = GLOSS_HEADINGS.map((h) => `${h}%`);
    const agg = await db.all(
      `SELECT
           page_name,
           COUNT(*) AS block_count,
           MAX(CASE WHEN ${glossLike} THEN content END) AS gloss_block,
           MAX(json_extract(metadata_json, '$.source_path')) AS source_path,
           MAX(json_extract(metadata_json, '$.source')) AS source,
           MAX(updated_at) AS updated_at,
           MAX(parent_id) AS parent_id,
           MIN(id) AS entry_id,
           MAX(printf('%012d%016d', created_at, rowid)) AS newest_key
         FROM entries
        WHERE page_name IN (${chosen.map(() => "?").join(",")})
          AND +owner_id = ?
          AND +${ENTRY_LIBRARY_EXPR} = ?
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries mb WHERE mb.src_id = entries.id AND +mb.rel_id = '${SYS_BELONGS}' AND +mb.dst_id = ?)
        GROUP BY page_name`,
      [...glossParams, ...chosen, owner, library, blockTpl]
    );
    const prevKey = cur ? cursorKey(cur.ts, cur.rowid) : null;
    const byName = new Map((agg.results ?? []).map((r) => [r.page_name, r]));
    items = chosen.map((n2) => byName.get(n2)).filter((r) => !!r && (prevKey === null || r.newest_key < prevKey)).map((r) => ({
      page_name: r.page_name,
      block_count: Number(r.block_count) || 0,
      gloss: glossOf(r.gloss_block),
      source_path: r.source_path ?? null,
      source: r.source ?? null,
      updated_at: Number(r.updated_at) || 0,
      parent_id: r.parent_id ?? null,
      entry_id: r.entry_id ?? null
    }));
  }
  let hasIndexCard = false;
  if (!cur) {
    const ix = await db.first(
      `SELECT 1 AS hit FROM entries
        WHERE page_name = ? AND src_id IS NULL AND owner_id = ?
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND ${ENTRY_LIBRARY} = ?
          AND ${belongsToSql()}
        LIMIT 1`,
      [INDEX_CARD_NAME, owner, library, blockTpl]
    );
    hasIndexCard = !!ix;
  }
  return { library, items, next_cursor: nextCursor, has_more: hasMore, limit, total, has_index_card: hasIndexCard, paged: true };
}
async function listRecentCardsPage(db, f) {
  const limit = f.limit ?? DEFAULT_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) throw new RangeError(`limit \u8981\u662F 1\uFF5E${MAX_PAGE_LIMIT} \u7684\u6574\u6578`);
  const asked = [...new Set(f.libraries.map((l) => l.trim()).filter((l) => l !== ""))];
  const wantGeneral = asked.includes(UNLABELLED_LIBRARY);
  const libs = asked.filter((l) => l !== UNLABELLED_LIBRARY).slice(0, MAX_RECENT_LIBRARIES);
  const since = Math.max(0, Math.floor(f.since));
  const until = f.until !== void 0 && Number.isFinite(f.until) && f.until > 0 ? Math.floor(f.until) : null;
  const cur = f.cursor ? decodeCursor(f.cursor) : null;
  await assertCursorBoundary(db, f.owner_id, cur);
  const blockTpl = await templateIdByName(db, "block");
  const empty = { items: [], next_cursor: null, has_more: false, limit, since };
  if (!blockTpl || libs.length === 0 && !wantGeneral) return empty;
  const scanCap = limit * PAGE_SCAN_FACTOR;
  const keyset = cur ? "AND (created_at, rowid) < (?, ?)" : "";
  const keysetParams = cur ? [cur.ts, cur.rowid] : [];
  const all = [];
  for (const lib of libs) {
    const r = await db.all(
      `SELECT rowid AS rid, created_at, page_name, ${ENTRY_LIBRARY_EXPR} AS library
         FROM entries
        WHERE owner_id = ?
          AND ${ENTRY_LIBRARY_EXPR} = ?
          AND created_at >= ?
          ${until !== null ? "AND created_at < ?" : ""}
          ${keyset}
          AND page_name IS NOT NULL AND page_name != ''
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries mb WHERE mb.src_id = entries.id AND +mb.rel_id = '${SYS_BELONGS}' AND +mb.dst_id = ?)
        ORDER BY created_at DESC, rowid DESC
        LIMIT ?`,
      [f.owner_id, lib, since, ...until !== null ? [until] : [], ...keysetParams, blockTpl, scanCap + 1]
    );
    all.push(...r.results ?? []);
  }
  if (wantGeneral) {
    const r = await db.all(
      `SELECT rowid AS rid, created_at, page_name, '${UNLABELLED_LIBRARY}' AS library
         FROM entries
        WHERE owner_id = ?
          AND created_at >= ?
          ${until !== null ? "AND created_at < ?" : ""}
          ${keyset}
          AND ${ENTRY_LIBRARY} = '${UNLABELLED_LIBRARY}'
          AND page_name IS NOT NULL AND page_name != ''
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries mb WHERE mb.src_id = entries.id AND +mb.rel_id = '${SYS_BELONGS}' AND +mb.dst_id = ?)
        ORDER BY created_at DESC, rowid DESC
        LIMIT ?`,
      [f.owner_id, since, ...until !== null ? [until] : [], ...keysetParams, blockTpl, scanCap + 1]
    );
    all.push(...r.results ?? []);
  }
  all.sort((a, b) => b.created_at - a.created_at || b.rid - a.rid);
  const rows = all.slice(0, scanCap + 1);
  const chosen = /* @__PURE__ */ new Map();
  let consumed = 0;
  let cutByLimit = false;
  for (const r of rows.slice(0, scanCap)) {
    const k = `${r.library}\0${r.page_name}`;
    if (!chosen.has(k)) {
      if (chosen.size >= limit) {
        cutByLimit = true;
        break;
      }
      chosen.set(k, { library: r.library, page_name: r.page_name });
    }
    consumed++;
  }
  const hasMore = cutByLimit || rows.length > scanCap;
  const last = consumed > 0 ? rows[consumed - 1] : null;
  const nextCursor = hasMore && last ? encodeCursor(last.created_at, last.rid) : null;
  if (chosen.size === 0) return { items: [], next_cursor: nextCursor, has_more: hasMore, limit, since };
  const glossLike = GLOSS_HEADINGS.map(() => "content LIKE ?").join(" OR ");
  const glossParams = GLOSS_HEADINGS.map((h) => `${h}%`);
  const names = [...new Set([...chosen.values()].map((c) => c.page_name))];
  const chosenLibs = [...new Set([...chosen.values()].map((c) => c.library))];
  const aggRows = [];
  for (let i = 0; i < names.length; i += 40) {
    const part = names.slice(i, i + 40);
    const agg = await db.all(
      `SELECT
           ${ENTRY_LIBRARY} AS library,
           page_name,
           COUNT(*) AS block_count,
           MAX(CASE WHEN ${glossLike} THEN content END) AS gloss_block,
           MAX(json_extract(metadata_json, '$.source_path')) AS source_path,
           MAX(json_extract(metadata_json, '$.source')) AS source,
           MAX(updated_at) AS updated_at,
           MAX(parent_id) AS parent_id,
           MIN(id) AS entry_id,
           MAX(printf('%012d%016d', created_at, rowid)) AS newest_key
         FROM entries
        WHERE page_name IN (${part.map(() => "?").join(",")})
          AND +owner_id = ?
          AND +${ENTRY_LIBRARY} IN (${chosenLibs.map(() => "?").join(",")})
          AND COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
          AND EXISTS (SELECT 1 FROM entries mb WHERE mb.src_id = entries.id AND +mb.rel_id = '${SYS_BELONGS}' AND +mb.dst_id = ?)
        GROUP BY ${ENTRY_LIBRARY}, page_name`,
      [...glossParams, ...part, f.owner_id, ...chosenLibs, blockTpl]
    );
    aggRows.push(...agg.results ?? []);
  }
  const prevKey = cur ? cursorKey(cur.ts, cur.rowid) : null;
  const byKey = new Map(aggRows.map((r) => [`${r.library}\0${r.page_name}`, r]));
  const items = [];
  for (const k of chosen.keys()) {
    const r = byKey.get(k);
    if (!r || prevKey !== null && !(r.newest_key < prevKey)) continue;
    items.push({
      library: r.library,
      page_name: r.page_name,
      block_count: Number(r.block_count) || 0,
      gloss: glossOf(r.gloss_block),
      source_path: r.source_path ?? null,
      source: r.source ?? null,
      updated_at: Number(r.updated_at) || 0,
      parent_id: r.parent_id ?? null,
      entry_id: r.entry_id ?? null
    });
  }
  return { items, next_cursor: nextCursor, has_more: hasMore, limit, since };
}
var DEFAULT_CARD_LIMIT, MAX_CARD_LIMIT, GLOSS_HEADINGS, INDEX_CARD_NAME, MAX_RECENT_LIBRARIES, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, PAGE_SCAN_FACTOR, CursorError;
var init_library_index = __esm({
  "kbdb/src/actions/library-index.ts"() {
    "use strict";
    init_library_predicate();
    init_kind();
    init_library_map_store();
    DEFAULT_CARD_LIMIT = 200;
    MAX_CARD_LIMIT = 500;
    GLOSS_HEADINGS = ["## \u6458\u8981", "## \u4E00\u53E5\u8A71\u5B9A\u7FA9"];
    INDEX_CARD_NAME = "00-INDEX";
    MAX_RECENT_LIBRARIES = 60;
    DEFAULT_PAGE_LIMIT = 30;
    MAX_PAGE_LIMIT = 100;
    PAGE_SCAN_FACTOR = 8;
    CursorError = class extends Error {
    };
  }
});

// kbdb/src/actions/template-guard.ts
function editDistance(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
function looksUnresolved(name) {
  return /\{\{|\}\}|\$\{/.test(name);
}
function forgetTemplateNames(db) {
  nameCache.delete(db);
}
async function templateNames(db, now = Date.now()) {
  const key = db;
  const hit = nameCache.get(key);
  if (hit && now - hit.at < TEMPLATE_NAMES_TTL_MS) return hit.names;
  const res = await db.all("SELECT name FROM templates");
  const names = (res.results ?? []).map((r) => r.name);
  nameCache.set(key, { at: now, names });
  return names;
}
async function similarTemplateNames(db, name) {
  const names = await templateNames(db);
  const target = norm(name);
  const out = [];
  for (const rn of names) {
    const r = { name: rn };
    if (r.name === name) continue;
    const n2 = norm(r.name);
    if (n2 === target || target.length >= 4 && n2.length >= 4 && editDistance(n2, target, 2) <= 2) out.push(r.name);
  }
  return out.slice(0, 5);
}
async function assertKindTemplateWritable(db, name, allowCreate = false) {
  const key = String(name ?? "").trim();
  if (looksUnresolved(key)) {
    throw new TemplateNameError(
      "template_name_unresolved",
      `template \u540D\u7A31 "${key}" \u542B\u6C92\u89E3\u958B\u7684\u53D6\u503C\u5F0F\uFF08{{\u2026}}\uFF09\u2014\u2014\u4E0A\u6E38\u6C92\u6709\u7D66\u51FA\u9019\u500B\u503C\u3002\u4E0D\u6703\u7528\u5B83\u5EFA\u7ACB\u65B0\u7684 template\u3002`
    );
  }
  const hit = await db.first("SELECT id FROM templates WHERE name = ? OR id = ?", [key, key]);
  if (hit || allowCreate) return;
  const near = await similarTemplateNames(db, key);
  if (near.length > 0) {
    throw new TemplateNameError(
      "template_name_suspect",
      `template "${key}" \u4E0D\u5B58\u5728\uFF0C\u4F46\u6709\u5F88\u50CF\u7684\u65E2\u6709\u540D\u5B57\uFF1A${near.join("\u3001")}\u3002\u62FC\u932F\u5C31\u6539\u6210\u90A3\u500B\uFF1B\u771F\u7684\u8981\u65B0\u7A2E\u985E\u8ACB\u5728\u8ACB\u6C42\u5E36 create_template:true\u3002`,
      near
    );
  }
}
async function templateMissingInfo(db, name) {
  const near = await similarTemplateNames(db, name).catch(() => []);
  return {
    template_exists: false,
    error_code: "template_not_found",
    did_you_mean: near,
    hint: `template "${name}" \u4E0D\u5B58\u5728\uFF08\u4E0D\u662F\u300C\u5B58\u5728\u4F46 0 \u7B46\u300D\uFF09\u3002${near.length ? `\u4F60\u662F\u4E0D\u662F\u8981\u627E\uFF1A${near.join("\u3001")}\uFF1F` : "\u6AA2\u67E5\u540D\u5B57\u62FC\u5BEB\uFF0C\u6216\u5148\u5BEB\u5165\u4E00\u7B46\u5EFA\u7ACB\u5B83\u3002"}`
  };
}
var TemplateNameError, norm, TEMPLATE_NAMES_TTL_MS, nameCache;
var init_template_guard = __esm({
  "kbdb/src/actions/template-guard.ts"() {
    "use strict";
    TemplateNameError = class extends Error {
      constructor(code, message, didYouMean = []) {
        super(message);
        this.code = code;
        this.didYouMean = didYouMean;
        this.name = "TemplateNameError";
      }
      code;
      didYouMean;
    };
    norm = (s) => s.trim().toLowerCase().replace(/[_\s-]+/g, "");
    TEMPLATE_NAMES_TTL_MS = 6e4;
    nameCache = /* @__PURE__ */ new WeakMap();
  }
});

// kbdb/src/actions/template-shape.ts
function parseSlots(json) {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
async function findSimilarShapes(db, slots, excludeName) {
  const mine = new Set(slots.map(normSlot).filter(Boolean));
  if (mine.size < SHAPE_MIN_SLOTS) return [];
  const res = await db.all("SELECT id, name, description, slots_json FROM templates");
  const out = [];
  for (const t of res.results ?? []) {
    if (excludeName && t.name === excludeName) continue;
    const theirs = parseSlots(t.slots_json);
    const set = new Set(theirs.map(normSlot).filter(Boolean));
    if (set.size < SHAPE_MIN_SLOTS) continue;
    const sim = jaccard(mine, set);
    if (sim >= SHAPE_SIMILARITY_THRESHOLD) out.push({ id: t.id, name: t.name, description: t.description ?? null, slots: theirs, similarity: Math.round(sim * 100) / 100 });
  }
  out.sort((a, b) => b.similarity - a.similarity);
  return out.slice(0, 5);
}
async function assertNoDuplicateShape(db, name, slots, compared = []) {
  const cands = await findSimilarShapes(db, slots, name);
  if (cands.length === 0) return;
  const seen = new Set(compared.map((s) => String(s).trim().toLowerCase()));
  const unseen = cands.filter((c) => !seen.has(c.name.toLowerCase()) && !seen.has(c.id.toLowerCase()));
  if (unseen.length > 0) throw new DuplicateTemplateShapeError(cands);
}
function tokenize(text) {
  const out = /* @__PURE__ */ new Set();
  const lower = String(text).toLowerCase();
  for (const w of lower.match(/[a-z0-9]+/g) ?? []) if (w.length >= 2) out.add(w);
  for (const run of lower.match(/[㐀-鿿぀-ヿ]+/g) ?? []) {
    const chars = [...run];
    for (let i = 0; i < chars.length - 1; i++) out.add(chars[i] + chars[i + 1]);
    if (chars.length === 1) out.add(chars[0]);
  }
  return [...out];
}
async function searchTemplates(db, query, limit = 8) {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];
  const res = await db.all("SELECT id, name, description, slots_json FROM templates");
  const hits2 = [];
  for (const t of res.results ?? []) {
    const slots = parseSlots(t.slots_json);
    const nameT = new Set(tokenize(t.name.replace(/[_-]+/g, " ")));
    const descT = new Set(tokenize(t.description ?? ""));
    const slotT = new Set(slots.flatMap((s) => tokenize(s.replace(/[_-]+/g, " "))));
    let score = 0;
    for (const q of qTokens) {
      if (nameT.has(q)) score += 3;
      if (descT.has(q)) score += 2;
      if (slotT.has(q)) score += 1;
    }
    if (score === 0) continue;
    hits2.push({ id: t.id, name: t.name, description: t.description ?? null, slots, similarity: 0, score: Math.round(score / (qTokens.length * 3) * 100) / 100 });
  }
  hits2.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return hits2.slice(0, limit);
}
var SHAPE_SIMILARITY_THRESHOLD, SHAPE_MIN_SLOTS, DuplicateTemplateShapeError, normSlot;
var init_template_shape = __esm({
  "kbdb/src/actions/template-shape.ts"() {
    "use strict";
    SHAPE_SIMILARITY_THRESHOLD = 0.8;
    SHAPE_MIN_SLOTS = 2;
    DuplicateTemplateShapeError = class extends Error {
      constructor(candidates) {
        super(
          `\u6B04\u4F4D\u5F62\u72C0\u8DDF\u73FE\u6709 template \u76F8\u540C\u6216\u5E7E\u4E4E\u76F8\u540C\uFF1A${candidates.map((c) => `${c.name}\uFF08${Math.round(c.similarity * 100)}%\uFF09`).join("\u3001")}\u3002\u80FD\u7528\u73FE\u6709\u7684\u5C31\u7528\u73FE\u6709\u7684\uFF1B\u78BA\u5B9A\u8981\u53E6\u5EFA\uFF0C\u8ACB\u5728\u8ACB\u6C42\u5E36 compared\uFF08\u5217\u51FA\u4F60\u770B\u904E\u7684\u9019\u5E7E\u5F35\u7684 name \u6216 id\uFF09\u3002`
        );
        this.candidates = candidates;
        this.name = "DuplicateTemplateShapeError";
      }
      candidates;
      code = "template_shape_duplicate";
    };
    normSlot = (s) => String(s).trim().toLowerCase().replace(/[\s_-]+/g, "");
  }
});

// kbdb/src/actions/card-row.ts
function isCardTemplate(tpl) {
  return !!tpl && tpl.card_format === 1;
}
function parseFieldMap(json) {
  if (json) {
    try {
      const m = JSON.parse(json);
      if (m && m.v === 1 && m.by_name && typeof m.next === "number") return { ...m, retired: m.retired ?? [] };
    } catch {
    }
  }
  return { v: 1, next: 1, by_name: {}, retired: [] };
}
function syncFieldMap(map, slots) {
  const out = { ...map, by_name: { ...map.by_name }, retired: [...map.retired], retired_names: { ...map.retired_names ?? {} } };
  let changed = false;
  const want = new Set(slots);
  for (const [name, f] of Object.entries(out.by_name)) {
    if (!want.has(name)) {
      delete out.by_name[name];
      out.retired.push(f);
      out.retired_names[name] = f;
      changed = true;
    }
  }
  for (const name of slots) {
    if (out.by_name[name]) continue;
    const back = out.retired_names[name];
    if (back) {
      out.by_name[name] = back;
      out.retired = out.retired.filter((x) => x !== back);
      delete out.retired_names[name];
    } else {
      out.by_name[name] = `f${out.next}`;
      out.next += 1;
    }
    changed = true;
  }
  if (Object.keys(out.retired_names).length === 0) delete out.retired_names;
  return { map: out, changed };
}
function isRelationName(slot) {
  return slot.length > 2 && slot.endsWith("[]");
}
function isRef(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v) && typeof v.$ref === "string";
}
function parseProps(text) {
  if (!text) return {};
  try {
    const p = JSON.parse(text);
    return p && typeof p === "object" && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}
function decodeProps(map, props, refContent) {
  const out = {};
  for (const [slot, f] of Object.entries(map.by_name)) {
    const v = props[f];
    if (v === void 0) continue;
    if (isRef(v)) {
      if (v.mode === "snapshot" && v.v !== void 0) out[slot] = String(v.v);
      else out[slot] = refContent.get(v.$ref) ?? REF_GONE;
    } else if (Array.isArray(v)) {
      out[slot] = JSON.stringify([...new Set(v.map(String))].sort());
    } else {
      out[slot] = String(v);
    }
  }
  return out;
}
function refTargets(props) {
  const ids = /* @__PURE__ */ new Set();
  for (const p of props) for (const v of Object.values(p)) if (isRef(v) && v.mode !== "snapshot") ids.add(v.$ref);
  return [...ids];
}
async function loadRefContent(db, ids) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await db.all(`SELECT id, content FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, [...chunk]);
    for (const r of res.results ?? []) out.set(r.id, r.content);
  }
  return out;
}
function parseRelationInput(slot, raw2, maxKeyLen, maxPerCall) {
  let list;
  try {
    list = JSON.parse(raw2);
  } catch {
    list = raw2;
  }
  const arr = Array.isArray(list) ? list : [list];
  const out = [...new Set(arr.map((x) => String(x)).filter((x) => x !== ""))].sort();
  for (const fk of out) if (fk.length > maxKeyLen) throw new Error(`relation slot ${slot}: key too long (>${maxKeyLen})`);
  if (out.length > maxPerCall) throw new Error(`relation slot ${slot}: too many keys in one write (>${maxPerCall})`);
  return out;
}
function encodeProps(map, values, entryIds, relation) {
  const props = {};
  for (const [slot, raw2] of Object.entries(values)) {
    const f = map.by_name[slot];
    if (!f) continue;
    props[f] = isRelationName(slot) ? relation(slot, raw2) : raw2;
  }
  for (const [slot, id] of Object.entries(entryIds)) {
    const f = map.by_name[slot];
    if (f) props[f] = { $ref: id };
  }
  return props;
}
async function orLegacy(db, fn, none) {
  if (noCardColumns.has(db)) return none;
  try {
    return await fn();
  } catch (e) {
    if (/no such column:\s*(\w+\.)?(props|tpl_id|fmt)\b/i.test(String(e?.message ?? e))) {
      noCardColumns.add(db);
      return none;
    }
    throw e;
  }
}
async function getTemplateById(db, id) {
  return await db.first("SELECT * FROM templates WHERE id = ?", [id]) ?? null;
}
async function decodeCards(db, tpl, rows) {
  const map = parseFieldMap(tpl.fields_json);
  const parsed = rows.map((r) => ({ r, p: parseProps(r.props) }));
  const refs = refTargets(parsed.map((x) => x.p));
  const content = refs.length > 0 ? await loadRefContent(db, refs) : /* @__PURE__ */ new Map();
  return parsed.map(({ r, p }) => ({ record_id: r.id, template_id: tpl.id, values: decodeProps(map, p, content), owner_id: r.owner_id }));
}
async function cardPage(db, tpl, owner_id, limit, offset, filter) {
  const where = ["tpl_id = ?"];
  const params = [tpl.id];
  if (owner_id) {
    where.push("+owner_id = ?");
    params.push(owner_id);
  }
  if (filter) {
    const f = parseFieldMap(tpl.fields_json).by_name[filter.slot];
    if (!f) return [];
    where.push(`json_extract(props, '$.${f}') = ?`);
    params.push(filter.value);
  }
  const res = await db.all(
    `SELECT id, owner_id, tpl_id, props, fmt FROM entries WHERE ${where.join(" AND ")} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return decodeCards(db, tpl, res.results ?? []);
}
async function cardCount(db, tplId, owner_id) {
  const row = owner_id ? await db.first("SELECT COUNT(*) AS n FROM entries WHERE tpl_id = ? AND +owner_id = ?", [tplId, owner_id]) : await db.first("SELECT COUNT(*) AS n FROM entries WHERE tpl_id = ?", [tplId]);
  return row?.n ?? 0;
}
async function cardRowsByIds(db, ids) {
  return orLegacy(db, async () => {
    const out = [];
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90);
      const res = await db.all(`SELECT id, owner_id, tpl_id, props, fmt FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, [...chunk]);
      out.push(...res.results ?? []);
    }
    return out;
  }, []);
}
async function cardRowById(db, id) {
  return orLegacy(db, async () => await db.first("SELECT id, owner_id, tpl_id, props, fmt FROM entries WHERE id = ?", [id]) ?? null, null);
}
function cardInsertStatement(id, tplId, ownerId, props, opts = {}) {
  return entryRowStatement({ id, owner_id: ownerId, tpl_id: tplId, props: JSON.stringify(props), fmt: CARD_FORMAT_VERSION }, { ignore: opts.ignore });
}
function cardSetStatement(id, changes) {
  const keys = Object.keys(changes);
  if (keys.length === 0) return null;
  const sets = keys.map(() => `?, json(?)`).join(", ");
  const params = [];
  for (const k of keys) params.push(`$.${k}`, JSON.stringify(changes[k]));
  return { sql: `UPDATE entries SET props = json_set(COALESCE(props, '{}'), ${sets}), updated_at = unixepoch() WHERE id = ?`, params: [...params, id] };
}
function cardRelationStatement(id, key, add2, remove) {
  return {
    sql: `UPDATE entries SET props = json_set(COALESCE(props, '{}'), '$.${key}', json((
        SELECT COALESCE(json_group_array(v), '[]') FROM (
          SELECT value AS v FROM json_each(COALESCE(json_extract(props, '$.${key}'), '[]')) WHERE value NOT IN (SELECT value FROM json_each(?))
          UNION SELECT value FROM json_each(?)
          ORDER BY v)))), updated_at = unixepoch() WHERE id = ?`,
    params: [JSON.stringify(remove), JSON.stringify(add2), id]
  };
}
var CARD_FORMAT_VERSION, REF_GONE, noCardColumns;
var init_card_row = __esm({
  "kbdb/src/actions/card-row.ts"() {
    "use strict";
    init_kind();
    CARD_FORMAT_VERSION = 1;
    REF_GONE = "\u4F86\u6E90\u5DF2\u522A\u9664";
    noCardColumns = /* @__PURE__ */ new WeakSet();
  }
});

// kbdb/src/actions/record-crud.ts
var record_crud_exports = {};
__export(record_crud_exports, {
  GHOST_MIN_AGE_SEC: () => GHOST_MIN_AGE_SEC,
  RecordExistsError: () => RecordExistsError,
  SYS_BELONGS: () => SYS_BELONGS,
  SYS_FIELD_OF: () => SYS_FIELD_OF,
  SYS_ROOT: () => SYS_ROOT,
  createRecord: () => createRecord,
  createTemplate: () => createTemplate,
  deleteRecord: () => deleteRecord,
  deleteTemplate: () => deleteTemplate,
  derivedCellIds: () => derivedCellIds,
  editRelation: () => editRelation,
  ensureKindTemplate: () => ensureKindTemplate,
  fieldEntryId: () => fieldEntryId,
  filterExistingRecordIds: () => filterExistingRecordIds,
  getRecord: () => getRecord,
  getRecords: () => getRecords,
  getTemplate: () => getTemplate,
  hydrateChildValues: () => hydrateChildValues,
  hydrateRecordValues: () => hydrateRecordValues,
  isRelationSlot: () => isRelationSlot,
  kindTemplateId: () => kindTemplateId,
  listTemplates: () => listTemplates,
  memberRecordIds: () => memberRecordIds,
  planCreateRecord: () => planCreateRecord,
  planEditRelation: () => planEditRelation,
  planUpdateRecord: () => planUpdateRecord,
  relationCellIds: () => relationCellIds,
  searchByTemplate: () => searchByTemplate,
  searchByTemplateCursor: () => searchByTemplateCursor,
  searchByTemplatePage: () => searchByTemplatePage,
  updateRecord: () => updateRecord,
  updateTemplate: () => updateTemplate
});
function uid(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}
function fieldEntryId(templateId, slot) {
  return `fld_${templateId}_${slot}`;
}
async function ensureAnchors(db) {
  await insertEntryRow(db, { id: SYS_ROOT, content: "root" }, { ignore: true });
  await insertEntryRow(db, { id: SYS_BELONGS, content: "belongs" }, { ignore: true });
  await insertEntryRow(db, { id: SYS_FIELD_OF, content: "field_of" }, { ignore: true });
}
function fieldEntryStatements(templateId, slots) {
  const out = [];
  for (const slot of slots) {
    const fid = fieldEntryId(templateId, slot);
    out.push(entryRowStatement({ id: fid, content: slot }, { ignore: true }));
    out.push(entryRowStatement({ id: `relf_${templateId}_${slot}`, src_id: fid, rel_id: SYS_FIELD_OF, dst_id: templateId }, { ignore: true }));
  }
  return out;
}
async function ensureFieldEntries(db, templateId, slots) {
  const stmts = fieldEntryStatements(templateId, slots);
  if (stmts.length > 0) await db.batch(stmts);
}
async function createTemplate(db, input, opts = {}) {
  if (!opts.skipShapeGate) await assertNoDuplicateShape(db, input.name, input.slots, opts.compared);
  const id = input.id ?? uid("tpl");
  await db.run(`INSERT INTO templates (id, name, description, slots_json, created_by) VALUES (?, ?, ?, ?, ?)`, [id, input.name, input.description ?? null, JSON.stringify(input.slots), input.created_by ?? null]);
  forgetTemplateNames(db);
  await ensureAnchors(db);
  await insertEntryRow(db, { id, content: input.name }, { ignore: true });
  await insertEntryRow(db, { id: `relb_${id}`, src_id: id, rel_id: SYS_BELONGS, dst_id: SYS_ROOT }, { ignore: true });
  await ensureFieldEntries(db, id, input.slots);
  const row = await getTemplate(db, id);
  if (!row) throw new Error("createTemplate: row not found after insert");
  return row;
}
function kindTemplateId(name) {
  return `tpl-${name.replace(/_/g, "-")}`;
}
async function ensureKindTemplate(db, name) {
  const key = name.trim();
  if (!key) throw new Error("template name required");
  if (/\{\{|\}\}|\$\{/.test(key)) throw new Error(`template name unresolved: ${key}`);
  let cache2 = kindTemplateIds.get(db);
  if (!cache2) {
    cache2 = /* @__PURE__ */ new Map();
    kindTemplateIds.set(db, cache2);
  }
  const hit = cache2.get(key);
  if (hit) return hit;
  const found = await db.first("SELECT id FROM templates WHERE name = ?", [key]);
  let id = found?.id;
  if (!id) {
    for (const candidate of [kindTemplateId(key), uid("tpl")]) {
      try {
        await createTemplate(db, { id: candidate, name: key, description: `\u5167\u5BB9\u7A2E\u985E\uFF1A${key}`, slots: [], created_by: "system" }, { skipShapeGate: true });
        id = candidate;
        break;
      } catch {
        id = (await db.first("SELECT id FROM templates WHERE name = ?", [key]))?.id;
        if (id) break;
      }
    }
    if (!id) throw new Error(`ensureKindTemplate failed: ${key}`);
  }
  cache2.set(key, id);
  return id;
}
async function getTemplate(db, idOrName) {
  const row = await db.first("SELECT * FROM templates WHERE id = ? OR name = ? LIMIT 1", [idOrName, idOrName]);
  return row ?? null;
}
async function listTemplates(db) {
  const res = await db.all("SELECT * FROM templates ORDER BY created_at DESC");
  return res.results ?? [];
}
async function updateTemplate(db, id, patch) {
  const cols = [];
  const params = [];
  if (patch.description !== void 0) {
    cols.push("description = ?");
    params.push(patch.description);
  }
  if (patch.slots !== void 0) {
    cols.push("slots_json = ?");
    params.push(JSON.stringify(patch.slots));
    const cur = await getTemplateById(db, id);
    if (cur?.fields_json) {
      const synced = syncFieldMap(parseFieldMap(cur.fields_json), patch.slots);
      if (synced.changed) {
        cols.push("fields_json = ?");
        params.push(JSON.stringify(synced.map));
      }
    }
  }
  if (cols.length === 0) return getTemplate(db, id);
  cols.push("updated_at = unixepoch()");
  await db.run(`UPDATE templates SET ${cols.join(", ")} WHERE id = ?`, [...params, id]);
  if (patch.slots !== void 0) await ensureFieldEntries(db, id, patch.slots);
  return getTemplate(db, id);
}
async function deleteTemplate(db, idOrName) {
  const tpl = await getTemplate(db, idOrName);
  if (!tpl) return { ok: false, reason: "not_found" };
  if (tpl.created_by === "system" || isCardTemplate(tpl)) return { ok: false, reason: "protected" };
  const used = await db.first(
    `SELECT COUNT(*) AS n FROM (SELECT 1 FROM entries WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ? AND src_id != ? LIMIT 1)`,
    [tpl.id, tpl.id]
  );
  if ((used?.n ?? 0) > 0) return { ok: false, reason: "has_records", count: used?.n };
  const fieldRes = await db.all(`SELECT src_id FROM entries WHERE rel_id = '${SYS_FIELD_OF}' AND dst_id = ?`, [tpl.id]);
  const stmts = [];
  for (const f of fieldRes.results ?? []) stmts.push({ sql: "DELETE FROM entries WHERE id = ?", params: [f.src_id] });
  stmts.push({ sql: `DELETE FROM entries WHERE rel_id = '${SYS_FIELD_OF}' AND dst_id = ?`, params: [tpl.id] });
  stmts.push({ sql: "DELETE FROM entries WHERE id = ?", params: [`relb_${tpl.id}`] });
  stmts.push({ sql: "DELETE FROM entries WHERE id = ?", params: [tpl.id] });
  stmts.push({ sql: "DELETE FROM templates WHERE id = ?", params: [tpl.id] });
  await db.batch(stmts);
  forgetTemplateNames(db);
  return { ok: true, template: tpl };
}
async function isAbandonedClaim(db, recordId) {
  const row = await db.first(
    "SELECT fmt, src_id, created_at FROM entries WHERE id = ?",
    [recordId]
  );
  if (!row || row.fmt === 1 || row.src_id) return false;
  if (await recordBelongs(db, recordId)) return false;
  if (row.created_at == null) return false;
  return Math.floor(Date.now() / 1e3) - Number(row.created_at) >= GHOST_MIN_AGE_SEC;
}
function derivedCellIds(recordId, slot) {
  return { value: `${recordId}~v~${slot}`, relation: `${recordId}~r~${slot}` };
}
function isRelationSlot(slot) {
  return slot.length > 2 && slot.endsWith("[]");
}
function relKeyPart(fk) {
  return encodeURIComponent(fk).replace(/~/g, "%7E");
}
function relationCellIds(recordId, slot, fk) {
  const k = relKeyPart(fk);
  return { value: `${recordId}~mv~${slot}~${k}`, relation: `${recordId}~mr~${slot}~${k}` };
}
function putCell(values, slot, content) {
  if (!isRelationSlot(slot)) {
    values[slot] = content;
    return;
  }
  let arr = [];
  try {
    const cur = JSON.parse(values[slot] ?? "[]");
    if (Array.isArray(cur)) arr = cur.map(String);
  } catch {
    arr = [];
  }
  if (!arr.includes(content)) arr.push(content);
  arr.sort();
  values[slot] = JSON.stringify(arr);
}
function parseRelationInput2(slot, raw2) {
  let list;
  try {
    list = JSON.parse(raw2);
  } catch {
    list = raw2;
  }
  const arr = Array.isArray(list) ? list : [list];
  const out = [...new Set(arr.map((x) => String(x)).filter((x) => x !== ""))];
  for (const fk of out) if (fk.length > RELATION_MAX_KEY_LEN) throw new Error(`relation slot ${slot}: key too long (>${RELATION_MAX_KEY_LEN})`);
  if (out.length > RELATION_MAX_PER_CALL) throw new Error(`relation slot ${slot}: too many keys in one write (>${RELATION_MAX_PER_CALL})`);
  return out;
}
async function loadReferencedEntries(db, entryIds, recordOwnerId) {
  const ids = [...new Set(Object.values(entryIds))];
  if (ids.length === 0) return /* @__PURE__ */ new Map();
  const rows = [];
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await db.all(`SELECT id, content, owner_id FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, [...chunk]);
    rows.push(...res.results ?? []);
  }
  const found = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) throw new Error(`entry not found: ${missing.join(", ")}`);
  if (recordOwnerId != null) {
    const foreign = rows.filter((r) => r.owner_id != null && r.owner_id !== recordOwnerId);
    if (foreign.length > 0) {
      throw new Error(
        `entry owner mismatch: ${foreign.map((r) => `${r.id}(${r.owner_id})`).join(", ")} != ${recordOwnerId}`
      );
    }
  }
  return new Map(rows.map((r) => [r.id, r.content]));
}
async function recordBelongs(db, recordId) {
  const row = await db.first(`SELECT dst_id FROM entries WHERE src_id = ? AND rel_id = '${SYS_BELONGS}' AND dst_id != '${SYS_ROOT}' LIMIT 1`, [recordId]);
  return row ?? null;
}
async function filterExistingRecordIds(db, templateId, ids) {
  const keep = /* @__PURE__ */ new Set();
  const CHUNK = 80;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const ph = chunk.map(() => "?").join(",");
    const rows = await db.all(
      `SELECT DISTINCT src_id FROM entries WHERE src_id IN (${ph}) AND rel_id = '${SYS_BELONGS}' AND dst_id = ?`,
      [...chunk, templateId]
    );
    for (const r of rows.results ?? []) keep.add(r.src_id);
  }
  return ids.filter((id) => keep.has(id));
}
async function cardIdentity(db, recordId) {
  const row = await cardRowById(db, recordId);
  if (!row || row.fmt !== 1 || !row.tpl_id) return null;
  const tpl = await getTemplateById(db, row.tpl_id);
  return tpl && isCardTemplate(tpl) ? { row, tpl } : null;
}
async function coveredFieldMap(db, tpl) {
  const slots = JSON.parse(tpl.slots_json);
  const synced = syncFieldMap(parseFieldMap(tpl.fields_json), slots);
  if (synced.changed || !tpl.fields_json) {
    await db.run("UPDATE templates SET fields_json = ? WHERE id = ?", [JSON.stringify(synced.map), tpl.id]);
    tpl.fields_json = JSON.stringify(synced.map);
  }
  return synced.map;
}
async function createCard(db, tpl, recordId, values, entryIds, ownerId, referenced, createOnly) {
  const slots = JSON.parse(tpl.slots_json);
  const map = await coveredFieldMap(db, tpl);
  const known = Object.fromEntries(Object.entries(values).filter(([s]) => slots.includes(s)));
  const props = encodeProps(map, known, entryIds, (slot, raw2) => parseRelationInput(slot, raw2, RELATION_MAX_KEY_LEN, RELATION_MAX_PER_CALL));
  const st = cardInsertStatement(recordId, tpl.id, ownerId, props, { ignore: true });
  const claim = await db.run(st.sql, st.params);
  if (claim.meta?.changes !== 1) {
    if (claim.meta?.changes === void 0 && createOnly) throw new Error("create_only needs a storage driver that reports meta.changes");
    if (createOnly) throw new RecordExistsError(recordId);
    const cur = await db.first("SELECT fmt, tpl_id FROM entries WHERE id = ?", [recordId]);
    if (cur?.fmt !== 1 || cur.tpl_id !== tpl.id) throw new Error(`record exists in another format: ${recordId}`);
    const set = cardSetStatement(recordId, props);
    if (set) await db.run(set.sql, set.params);
  }
  const out = { ...values };
  for (const [slot, entryId] of Object.entries(entryIds)) out[slot] = referenced.get(entryId) ?? "";
  return { record_id: recordId, template_id: tpl.id, values: out, owner_id: ownerId };
}
async function planUpdateCard(db, ci, values) {
  const { row, tpl } = ci;
  const allowed = JSON.parse(tpl.slots_json);
  const map = await coveredFieldMap(db, tpl);
  const canon = canonicalizeEntityValues(allowed, values);
  const cur = parseProps(row.props);
  const changes = {};
  for (const [slot, content] of Object.entries(canon)) {
    if (!allowed.includes(slot)) throw new Error(`slot not in template: ${slot}`);
    if (isRelationSlot(slot)) throw new Error(`relation slot ${slot}: use POST /records/:id/relation (add/remove), not PATCH`);
    const key = map.by_name[slot];
    if (cur[key] === content) continue;
    changes[key] = content;
  }
  const set = cardSetStatement(row.id, changes);
  return {
    stmts: set ? [set] : [],
    finish: async () => {
      const merged = { ...row, props: JSON.stringify({ ...cur, ...changes }) };
      return (await decodeCards(db, tpl, [merged]))[0];
    }
  };
}
async function deleteCard(db, ci) {
  const id = ci.row.id;
  const legacy = await recordBelongs(db, id);
  if (legacy) await db.run(`DELETE FROM entries WHERE src_id = ?1 AND (rel_id != '${SYS_BELONGS}' OR dst_id = ?2)`, [id, legacy.dst_id]);
  await db.run("DELETE FROM entries WHERE id = ? AND fmt = 1", [id]);
}
async function planEditCardRelation(db, ci, slot, add2, remove) {
  const map = await coveredFieldMap(db, ci.tpl);
  const key = map.by_name[slot];
  if (!key) throw new Error(`slot not in template: ${slot}`);
  const stmts = [];
  if (add2.length > 0 || remove.length > 0) stmts.push(cardRelationStatement(ci.row.id, key, add2, remove));
  return {
    stmts,
    finish: async () => {
      const now = await db.first("SELECT props FROM entries WHERE id = ?", [ci.row.id]);
      const arr = parseProps(now?.props)[key];
      const keys = Array.isArray(arr) ? [...new Set(arr.map(String))].sort() : [];
      return { record_id: ci.row.id, slot, keys };
    }
  };
}
async function prepareCreate(db, input) {
  if (input.create_only && !input.record_id) throw new Error("create_only requires record_id");
  const tpl = await getTemplate(db, input.template);
  if (!tpl) throw new Error(`template not found: ${input.template}`);
  const slots = JSON.parse(tpl.slots_json);
  const recordId = input.record_id ?? uid("rec");
  const values = canonicalizeEntityValues(slots, input.values ?? {});
  const entryIds = input.entry_ids ?? {};
  const refSlots = Object.keys(entryIds);
  const ownerId = input.owner_id ?? null;
  const both = refSlots.filter((s) => s in values);
  if (both.length > 0) throw new Error(`slot given both value and entry_id: ${both.join(", ")}`);
  const unknown = refSlots.filter((s) => !slots.includes(s));
  if (unknown.length > 0) throw new Error(`slot not in template: ${unknown.join(", ")}`);
  const referenced = await loadReferencedEntries(db, entryIds, ownerId);
  return { tpl, slots, recordId, values, entryIds, ownerId, referenced };
}
function nonCardCreateStatements(ctx, input, claimStmt, includeClaim) {
  const { tpl, slots, recordId, values, entryIds, ownerId, referenced } = ctx;
  const writtenSlots = slots.filter((s) => s in entryIds || s in values);
  const cellMeta = (slot) => {
    if (slot !== "subject" && slot !== "object") return {};
    const raw2 = "library" in entryIds ? referenced.get(entryIds["library"]) : values["library"];
    const lib = typeof raw2 === "string" ? raw2.trim() : "";
    return lib && lib !== UNLABELLED_LIBRARY ? { metadata_json: JSON.stringify({ library: lib }) } : {};
  };
  const stmts = [
    // 身分列（create_only 時已單獨送過，這裡不重送）
    ...includeClaim ? [claimStmt] : [],
    // 歸屬＝一條關係（舊 template_id 欄的下場）
    belongsStatement(recordId, tpl.id, ownerId),
    // 欄位謂詞自癒（決定性 id，冪等）——只補這次真的要寫的 slot
    ...fieldEntryStatements(tpl.id, writtenSlots)
  ];
  for (const slot of writtenSlots) {
    if (slot in entryIds) {
      stmts.push(entryRowStatement({ id: uid("relv"), owner_id: ownerId, src_id: recordId, rel_id: fieldEntryId(tpl.id, slot), dst_id: entryIds[slot] }));
      continue;
    }
    if (isRelationSlot(slot)) {
      for (const fk of parseRelationInput2(slot, values[slot])) {
        const ids = relationCellIds(recordId, slot, fk);
        stmts.push(entryRowStatement({ id: ids.value, content: fk, owner_id: ownerId, ...cellMeta(slot) }, { ignore: true }));
        stmts.push(entryRowStatement({ id: ids.relation, owner_id: ownerId, src_id: recordId, rel_id: fieldEntryId(tpl.id, slot), dst_id: ids.value }, { ignore: true }));
      }
      continue;
    }
    if (input.derived_cell_ids) {
      const ids = derivedCellIds(recordId, slot);
      stmts.push(entryRowStatement({ id: ids.value, content: values[slot], owner_id: ownerId, ...cellMeta(slot) }, { ignore: true }));
      stmts.push(entryRowStatement({ id: ids.relation, owner_id: ownerId, src_id: recordId, rel_id: fieldEntryId(tpl.id, slot), dst_id: ids.value }, { ignore: true }));
      continue;
    }
    const valueId = uid("e");
    stmts.push(entryRowStatement({ id: valueId, content: values[slot], owner_id: ownerId, refs_json: "[]", tags_json: "[]", ...cellMeta(slot) }));
    stmts.push(entryRowStatement({ id: uid("relv"), owner_id: ownerId, src_id: recordId, rel_id: fieldEntryId(tpl.id, slot), dst_id: valueId }));
  }
  return stmts;
}
function createResultOf(ctx) {
  const out = { ...ctx.values };
  for (const [slot, entryId] of Object.entries(ctx.entryIds)) out[slot] = ctx.referenced.get(entryId) ?? "";
  return { record_id: ctx.recordId, template_id: ctx.tpl.id, values: out, owner_id: ctx.ownerId };
}
async function runPlan(db, plan) {
  if (plan.stmts.length === 1) await db.run(plan.stmts[0].sql, plan.stmts[0].params);
  else if (plan.stmts.length > 1) await db.batch(plan.stmts);
  return plan.finish();
}
async function planCreateRecord(db, input) {
  if (input.create_only) throw new Error("create_only is not supported in a batch (use single POST /records)");
  const ctx = await prepareCreate(db, input);
  const { tpl, recordId, values, entryIds, ownerId } = ctx;
  if (isCardTemplate(tpl)) {
    const map = await coveredFieldMap(db, tpl);
    const known = Object.fromEntries(Object.entries(values).filter(([s]) => ctx.slots.includes(s)));
    const props = encodeProps(map, known, entryIds, (slot, raw2) => parseRelationInput(slot, raw2, RELATION_MAX_KEY_LEN, RELATION_MAX_PER_CALL));
    return { stmts: [cardInsertStatement(recordId, tpl.id, ownerId, props, { ignore: true })], finish: async () => createResultOf(ctx) };
  }
  const placement = await resolvePlacement(db, input.parent_id, ownerId);
  const claimStmt = entryRowStatement({ id: recordId, owner_id: ownerId, ...placement?.placed ? { parent_id: placement.parent_id } : {} }, { ignore: true });
  const stmts = nonCardCreateStatements(ctx, { ...input, derived_cell_ids: true }, claimStmt, true);
  const mapTracked = isMapTrackedTemplate(tpl.name);
  return {
    stmts,
    finish: async () => {
      const res = { ...createResultOf(ctx), ...placement ? { placement } : {} };
      if (mapTracked) {
        const stored = Object.fromEntries(Object.entries(res.values).filter(([slot]) => ctx.slots.includes(slot)));
        await noteRecordWrite(db, tpl.name, ownerId, null, stored);
      }
      return res;
    }
  };
}
async function createRecord(db, input) {
  const ctx = await prepareCreate(db, input);
  const { tpl, slots, recordId, values, entryIds, ownerId, referenced } = ctx;
  if (isCardTemplate(tpl)) return createCard(db, tpl, recordId, values, entryIds, ownerId, referenced, !!input.create_only);
  const mapTracked = isMapTrackedTemplate(tpl.name);
  const mapBefore = mapTracked && input.record_id ? (await getRecord(db, input.record_id))?.values ?? null : null;
  const placement = await resolvePlacement(db, input.parent_id, ownerId);
  const claimStmt = entryRowStatement({ id: recordId, owner_id: ownerId, ...placement?.placed ? { parent_id: placement.parent_id } : {} }, { ignore: true });
  if (input.create_only) {
    const claim = await db.run(claimStmt.sql, claimStmt.params);
    if (claim.meta?.changes !== 1) {
      if (claim.meta?.changes === void 0) throw new Error("create_only needs a storage driver that reports meta.changes");
      if (!await isAbandonedClaim(db, recordId)) throw new RecordExistsError(recordId);
      if (placement?.placed) await db.run("UPDATE entries SET parent_id = ? WHERE id = ? AND parent_id IS NULL", [placement.parent_id, recordId]);
    }
  }
  await db.batch(nonCardCreateStatements(ctx, input, claimStmt, !input.create_only));
  const out = createResultOf(ctx).values;
  if (mapTracked) {
    const stored = Object.fromEntries(Object.entries(out).filter(([slot]) => slots.includes(slot)));
    const mapAfter = input.record_id ? (await getRecord(db, recordId))?.values ?? stored : stored;
    await noteRecordWrite(db, tpl.name, ownerId, mapBefore, mapAfter);
  }
  return { record_id: recordId, template_id: tpl.id, values: out, owner_id: ownerId, ...placement ? { placement } : {} };
}
async function resolvePlacement(db, parentId, ownerId) {
  if (parentId === void 0 || parentId === null || parentId === "") return void 0;
  const row = await db.first("SELECT owner_id FROM entries WHERE id = ? AND src_id IS NULL", [parentId]);
  if (!row || (row.owner_id ?? null) !== (ownerId ?? null)) return { parent_id: parentId, placed: false, reason: "parent_not_found" };
  return { parent_id: parentId, placed: true };
}
async function updateRecord(db, recordId, values, opts) {
  const plan = await planUpdateRecord(db, recordId, values, opts);
  return plan ? runPlan(db, plan) : null;
}
async function planUpdateRecord(db, recordId, values, opts) {
  const ci = await cardIdentity(db, recordId);
  if (ci) {
    if (opts?.expectedOwner !== void 0 && ci.row.owner_id !== opts.expectedOwner) return null;
    opts?.onOwner?.(ci.row.owner_id ?? null);
    return planUpdateCard(db, ci, values);
  }
  const [belongs, cellRes, identity] = await Promise.all([
    recordBelongs(db, recordId),
    db.all(
      // inkstone/arcrun-rag#292：連現值一起讀，值沒變的格子不寫（大實例每句寫入都是一趟慢來回）。
      `SELECT f.content AS slot_name, r.dst_id AS entry_id, v.content AS cur
       FROM entries r JOIN entries f ON r.rel_id = f.id
       LEFT JOIN entries v ON v.id = r.dst_id
       WHERE r.src_id = ? AND r.rel_id != '${SYS_BELONGS}'`,
      [recordId]
    ),
    // record 的歸屬＝身分 entry 的 owner（grow 建新 entry 時沿用，防孤兒 entry）
    db.first("SELECT owner_id FROM entries WHERE id = ?", [recordId])
  ]);
  if (!belongs) return null;
  const templateId = belongs.dst_id;
  const recordOwnerId = identity?.owner_id ?? null;
  if (opts?.expectedOwner !== void 0 && recordOwnerId !== opts.expectedOwner) return null;
  opts?.onOwner?.(recordOwnerId);
  const tpl = await getTemplate(db, templateId);
  const mapBefore = tpl && isMapTrackedTemplate(tpl.name) ? await getRecord(db, recordId) : null;
  const cells = cellRes.results ?? [];
  const slotToEntries = /* @__PURE__ */ new Map();
  const entryCurrent = /* @__PURE__ */ new Map();
  for (const c of cells) {
    const list = slotToEntries.get(c.slot_name) ?? [];
    list.push(c.entry_id);
    slotToEntries.set(c.slot_name, list);
    entryCurrent.set(c.entry_id, c.cur ?? null);
  }
  const allowed = tpl ? JSON.parse(tpl.slots_json) : [...slotToEntries.keys()];
  const canon = canonicalizeEntityValues(allowed, values);
  for (const slot of Object.keys(canon)) {
    if (!allowed.includes(slot)) {
      throw new Error(`slot not in template: ${slot}`);
    }
    if (isRelationSlot(slot)) {
      throw new Error(`relation slot ${slot}: use POST /records/:id/relation (add/remove), not PATCH`);
    }
  }
  const updates = [];
  for (const [slot, content] of Object.entries(canon)) {
    const entryIds = slotToEntries.get(slot);
    if (entryIds && entryIds.length > 0 && opts?.detach) {
      for (const entryId of entryIds) {
        if (entryCurrent.get(entryId) === content) continue;
        const valueId = uid("e");
        updates.push(entryRowStatement({ id: valueId, content, owner_id: recordOwnerId, refs_json: "[]", tags_json: "[]" }));
        updates.push({ sql: `UPDATE entries SET dst_id = ?, updated_at = unixepoch() WHERE src_id = ? AND dst_id = ?`, params: [valueId, recordId, entryId] });
        updates.push({
          sql: `DELETE FROM entries WHERE id = ?1 AND substr(id, 1, 4) <> 'sys_' AND metadata_json IS NULL AND page_name IS NULL
        AND NOT EXISTS (SELECT 1 FROM entries WHERE dst_id = ?1) AND NOT EXISTS (SELECT 1 FROM entries WHERE src_id = ?1)`,
          params: [entryId]
        });
      }
    } else if (entryIds && entryIds.length > 0) {
      for (const entryId of entryIds) {
        if (entryCurrent.get(entryId) === content) continue;
        updates.push({ sql: `UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ?`, params: [content, entryId] });
      }
    } else {
      updates.push(...fieldEntryStatements(templateId, [slot]));
      if (opts?.deterministic) {
        const ids = derivedCellIds(recordId, slot);
        updates.push(entryRowStatement({ id: ids.value, content, owner_id: recordOwnerId, refs_json: "[]", tags_json: "[]" }, { ignore: true }));
        updates.push(entryRowStatement({ id: ids.relation, owner_id: recordOwnerId, src_id: recordId, rel_id: fieldEntryId(templateId, slot), dst_id: ids.value }, { ignore: true }));
      } else {
        const valueId = uid("e");
        updates.push(entryRowStatement({ id: valueId, content, owner_id: recordOwnerId, refs_json: "[]", tags_json: "[]" }));
        updates.push(entryRowStatement({ id: uid("relv"), owner_id: recordOwnerId, src_id: recordId, rel_id: fieldEntryId(templateId, slot), dst_id: valueId }));
      }
    }
  }
  return {
    stmts: updates,
    finish: async () => {
      const after = await readRecordKnown(db, recordId, templateId, recordOwnerId);
      if (tpl && mapBefore) await noteRecordWrite(db, tpl.name, recordOwnerId, mapBefore.values, after.values);
      return after;
    }
  };
}
async function readRecordKnown(db, recordId, templateId, ownerId) {
  const res = await db.all(
    `SELECT f.content AS slot, v.content AS content
       FROM entries r
       JOIN entries f ON r.rel_id = f.id
       JOIN entries v ON r.dst_id = v.id
       WHERE r.src_id = ? AND r.rel_id != '${SYS_BELONGS}'`,
    [recordId]
  );
  const values = {};
  for (const r of res.results ?? []) putCell(values, r.slot, r.content);
  return { record_id: recordId, template_id: templateId, values, owner_id: ownerId };
}
async function getRecord(db, recordId) {
  const ci = await cardIdentity(db, recordId);
  if (ci) return (await decodeCards(db, ci.tpl, [ci.row]))[0];
  const [belongs, res, identity] = await Promise.all([
    recordBelongs(db, recordId),
    db.all(
      `SELECT f.content AS slot, v.content AS content
       FROM entries r
       JOIN entries f ON r.rel_id = f.id
       JOIN entries v ON r.dst_id = v.id
       WHERE r.src_id = ? AND r.rel_id != '${SYS_BELONGS}'`,
      [recordId]
    ),
    db.first("SELECT owner_id FROM entries WHERE id = ?", [recordId])
  ]);
  if (!belongs) return null;
  const values = {};
  for (const r of res.results ?? []) putCell(values, r.slot, r.content);
  return { record_id: recordId, template_id: belongs.dst_id, values, owner_id: identity?.owner_id ?? null };
}
async function getRecords(db, recordIds, ownerId) {
  const ids = [...new Set(recordIds)];
  if (ids.length === 0) return [];
  const rows = await cardRowsByIds(db, ids);
  const cardRows = rows.filter((r) => r.fmt === 1 && r.tpl_id);
  if (cardRows.length === 0) return getRecordsLegacy(db, ids, ownerId);
  const tpls = /* @__PURE__ */ new Map();
  for (const t of new Set(cardRows.map((r) => r.tpl_id))) tpls.set(t, await getTemplateById(db, t));
  const decoded = /* @__PURE__ */ new Map();
  for (const [tid, tpl] of tpls) {
    if (!isCardTemplate(tpl)) continue;
    for (const r of await decodeCards(db, tpl, cardRows.filter((x) => x.tpl_id === tid))) decoded.set(r.record_id, r);
  }
  const rest = ids.filter((id) => !decoded.has(id));
  const legacy = rest.length > 0 ? await getRecordsLegacy(db, rest, ownerId) : [];
  const legacyById = new Map(legacy.map((r) => [r.record_id, r]));
  const out = [];
  for (const id of ids) {
    const c = decoded.get(id);
    if (c) {
      if (ownerId == null || c.owner_id === ownerId) out.push(c);
      continue;
    }
    const l = legacyById.get(id);
    if (l) out.push(l);
  }
  return out;
}
async function getRecordsLegacy(db, recordIds, ownerId) {
  const ids = [...new Set(recordIds)];
  const belongs = /* @__PURE__ */ new Map();
  const owners = /* @__PURE__ */ new Map();
  const values = /* @__PURE__ */ new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const ph = chunk.map(() => "?").join(",");
    const b = await db.all(
      `SELECT src_id, dst_id FROM entries WHERE src_id IN (${ph}) AND rel_id = '${SYS_BELONGS}' AND dst_id != '${SYS_ROOT}'`,
      [...chunk]
    );
    for (const r of b.results ?? []) if (!belongs.has(r.src_id)) belongs.set(r.src_id, r.dst_id);
    const o = await db.all(`SELECT id, owner_id FROM entries WHERE id IN (${ph})`, [...chunk]);
    for (const r of o.results ?? []) owners.set(r.id, r.owner_id);
    const v = await db.all(
      `SELECT r.src_id AS rid, f.content AS slot, v.content AS content
       FROM entries r
       JOIN entries f ON r.rel_id = f.id
       JOIN entries v ON r.dst_id = v.id
       WHERE r.src_id IN (${ph}) AND r.rel_id != '${SYS_BELONGS}'`,
      [...chunk]
    );
    for (const r of v.results ?? []) {
      const m = values.get(r.rid) ?? {};
      putCell(m, r.slot, r.content);
      values.set(r.rid, m);
    }
  }
  const out = [];
  for (const id of ids) {
    const tpl = belongs.get(id);
    if (!tpl) continue;
    const owner = owners.get(id) ?? null;
    if (ownerId != null && owner !== ownerId) continue;
    out.push({ record_id: id, template_id: tpl, values: values.get(id) ?? {}, owner_id: owner });
  }
  return out;
}
async function searchByTemplate(db, template, owner_id, limit = 100, offset = 0) {
  return (await searchByTemplatePage(db, template, owner_id, limit, offset)).records;
}
async function resolveTotal(db, sheetId, owner_id, offset, limit, got, exactTotal) {
  if (offset === 0 && got < limit) return { total: got, totalExact: true };
  if (!exactTotal) return { total: offset + got + 1, totalExact: false };
  const row = owner_id ? await db.first(`SELECT COUNT(*) AS total FROM entries WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ? AND +owner_id = ?`, [sheetId, owner_id]) : await db.first(`SELECT COUNT(*) AS total FROM entries WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ?`, [sheetId]);
  return { total: row?.total ?? 0, totalExact: true };
}
async function memberRecordIds(db, tplId, owner_id, limit, offset) {
  const cardTpl = await getTemplateById(db, tplId);
  if (isCardTemplate(cardTpl)) {
    const res2 = owner_id ? await db.all("SELECT id FROM entries WHERE tpl_id = ? AND +owner_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?", [tplId, owner_id, limit, offset]) : await db.all("SELECT id FROM entries WHERE tpl_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?", [tplId, limit, offset]);
    return (res2.results ?? []).map((r) => r.id);
  }
  const res = owner_id ? await db.all(
    `SELECT src_id AS record_id FROM entries
           WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ? AND +owner_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
    [tplId, owner_id, limit, offset]
  ) : await db.all(
    `SELECT src_id AS record_id FROM entries
           WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
    [tplId, limit, offset]
  );
  return (res.results ?? []).map((r) => r.record_id);
}
async function searchByTemplatePage(db, template, owner_id, limit = 100, offset = 0, exactTotal = false, slots) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return { records: [], total: 0, totalExact: true, templateExists: false };
  const cap = Math.min(Math.max(limit, 1), 500);
  const skip = Math.max(offset, 0);
  if (isCardTemplate(tpl)) {
    const records = await cardPage(db, tpl, owner_id, cap, skip);
    if (skip === 0 && records.length < cap) return { records, total: records.length, totalExact: true };
    if (!exactTotal) return { records, total: skip + records.length + 1, totalExact: false };
    return { records, total: await cardCount(db, tpl.id, owner_id), totalExact: true };
  }
  const ids = await memberRecordIds(db, tpl.id, owner_id, cap, skip);
  const { total, totalExact } = await resolveTotal(db, tpl.id, owner_id, skip, cap, ids.length, exactTotal);
  if (ids.length === 0) return { records: [], total, totalExact };
  return { records: await hydrateRecordValues(db, tpl.id, ids, slots), total, totalExact };
}
async function searchByTemplateCursor(db, template, owner_id, limit, cursor, slots) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return { records: [], next_cursor: null, has_more: false, templateExists: false };
  const cap = Math.min(Math.max(limit, 1), 500);
  const cur = cursor ? decodeCursor(cursor) : null;
  const card = isCardTemplate(tpl);
  if (cur) {
    const hit = card ? await db.first("SELECT 1 AS hit FROM entries WHERE rowid = ? AND created_at = ? AND tpl_id = ?", [cur.rowid, cur.ts, tpl.id]) : await db.first(`SELECT 1 AS hit FROM entries WHERE rowid = ? AND created_at = ? AND rel_id = '${SYS_BELONGS}' AND dst_id = ?`, [cur.rowid, cur.ts, tpl.id]);
    if (!hit) throw new CursorError("bad_cursor");
  }
  const keyset = cur ? " AND (created_at, rowid) < (?, ?)" : "";
  const kp = cur ? [cur.ts, cur.rowid] : [];
  const ownerClause2 = owner_id ? " AND +owner_id = ?" : "";
  const op = owner_id ? [owner_id] : [];
  const res = card ? await db.all(
    `SELECT id AS rid_, created_at, rowid AS rid FROM entries WHERE tpl_id = ?${ownerClause2}${keyset} ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    [tpl.id, ...op, ...kp, cap + 1]
  ) : await db.all(
    `SELECT src_id AS rid_, created_at, rowid AS rid FROM entries WHERE rel_id = '${SYS_BELONGS}' AND dst_id = ?${ownerClause2}${keyset} ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    [tpl.id, ...op, ...kp, cap + 1]
  );
  const rows = res.results ?? [];
  const hasMore = rows.length > cap;
  const page = rows.slice(0, cap);
  const last = page[page.length - 1];
  const next = hasMore && last ? encodeCursor(last.created_at, last.rid) : null;
  if (page.length === 0) return { records: [], next_cursor: null, has_more: false };
  return { records: await hydrateRecordValues(db, tpl.id, page.map((r) => r.rid_), slots), next_cursor: next, has_more: hasMore };
}
async function hydrateRecordValues(db, tplId, ids, slots) {
  const cardTpl = await getTemplateById(db, tplId);
  if (isCardTemplate(cardTpl)) {
    const decoded = new Map((await decodeCards(db, cardTpl, await cardRowsByIds(db, ids))).map((r) => [r.record_id, r]));
    const want = slots && slots.length > 0 ? new Set(slots) : null;
    return ids.map((id) => decoded.get(id)).filter((r) => !!r).map((r) => want ? { ...r, values: Object.fromEntries(Object.entries(r.values).filter(([k]) => want.has(k))) } : r);
  }
  const byId = /* @__PURE__ */ new Map();
  for (const id of ids) byId.set(id, { record_id: id, template_id: tplId, values: {}, owner_id: null });
  const wanted = slots && slots.length > 0 ? [...new Set(slots)].map((s) => fieldEntryId(tplId, s)) : null;
  const only = wanted && wanted.length <= D1_PARAM_CAP - 10 ? wanted : null;
  const onlyClause = only ? ` AND +r.rel_id IN (${only.map(() => "?").join(",")})` : "";
  const batch = Math.max(1, Math.min(90, D1_PARAM_CAP - (only?.length ?? 0)));
  for (let i = 0; i < ids.length; i += batch) {
    const chunk = ids.slice(i, i + batch);
    const placeholders = chunk.map(() => "?").join(",");
    const [cellRes, identRes] = await Promise.all([
      db.all(
        `SELECT r.src_id AS record_id, f.content AS slot, v.content AS content
           FROM entries r
           JOIN entries f ON r.rel_id = f.id
           JOIN entries v ON r.dst_id = v.id
           WHERE r.src_id IN (${placeholders}) AND r.rel_id != '${SYS_BELONGS}'${onlyClause}`,
        [...chunk, ...only ?? []]
      ),
      db.all(`SELECT id, owner_id FROM entries WHERE id IN (${placeholders})`, [...chunk])
    ]);
    for (const r of cellRes.results ?? []) {
      const rec = byId.get(r.record_id);
      if (rec) putCell(rec.values, r.slot, r.content);
    }
    for (const r of identRes.results ?? []) {
      const rec = byId.get(r.id);
      if (rec) rec.owner_id = r.owner_id;
    }
  }
  return ids.map((id) => byId.get(id)).filter((r) => !!r);
}
async function hydrateChildValues(db, tplId, ids, owner) {
  const tpl = await getTemplateById(db, tplId);
  const known = /* @__PURE__ */ new Map();
  if (tpl) for (const s of JSON.parse(tpl.slots_json)) known.set(fieldEntryId(tplId, s), s);
  const byId = /* @__PURE__ */ new Map();
  for (const id of ids) byId.set(id, { record_id: id, template_id: tplId, values: {}, owner_id: owner ?? null });
  const batch = 90;
  for (let i = 0; i < ids.length; i += batch) {
    const chunk = ids.slice(i, i + batch);
    const ph = chunk.map(() => "?").join(",");
    const [cellRes, identRes] = await Promise.all([
      db.all(
        `SELECT r.src_id AS record_id, r.rel_id AS rel_id, v.content AS content
           FROM entries r
           JOIN entries v ON r.dst_id = v.id
           WHERE r.src_id IN (${ph}) AND r.rel_id != '${SYS_BELONGS}'`,
        [...chunk]
      ),
      owner === void 0 ? db.all(`SELECT id, owner_id FROM entries WHERE id IN (${ph})`, [...chunk]) : Promise.resolve({ results: [] })
    ]);
    const cells = cellRes.results ?? [];
    const unknown = [...new Set(cells.filter((c) => !known.has(c.rel_id)).map((c) => c.rel_id))];
    const extra = /* @__PURE__ */ new Map();
    for (let j = 0; j < unknown.length; j += batch) {
      const u = unknown.slice(j, j + batch);
      const r = await db.all(`SELECT id, content FROM entries WHERE id IN (${u.map(() => "?").join(",")})`, [...u]);
      for (const x of r.results ?? []) extra.set(x.id, x.content);
    }
    for (const c of cells) {
      const slot = known.get(c.rel_id) ?? extra.get(c.rel_id);
      const rec = byId.get(c.record_id);
      if (rec && slot !== void 0) putCell(rec.values, slot, c.content);
    }
    for (const r of identRes.results ?? []) {
      const rec = byId.get(r.id);
      if (rec) rec.owner_id = r.owner_id;
    }
  }
  return ids.map((id) => byId.get(id)).filter((r) => !!r);
}
async function deleteRecord(db, recordId) {
  const ci = await cardIdentity(db, recordId);
  if (ci) {
    await deleteCard(db, ci);
    return true;
  }
  const belongs = await recordBelongs(db, recordId);
  if (!belongs) return false;
  const mapTpl = await getTemplate(db, belongs.dst_id);
  const mapBefore = mapTpl && isMapTrackedTemplate(mapTpl.name) ? await getRecord(db, recordId) : null;
  const cellRes = await db.all(`SELECT dst_id FROM entries WHERE src_id = ? AND rel_id != '${SYS_BELONGS}'`, [recordId]);
  const dsts = (cellRes.results ?? []).map((r) => r.dst_id);
  await db.run(`DELETE FROM entries WHERE src_id = ?1 AND (rel_id != '${SYS_BELONGS}' OR dst_id = ?2)`, [recordId, belongs.dst_id]);
  await db.run(
    `DELETE FROM entries WHERE id = ?1 AND content IS NULL AND metadata_json IS NULL AND src_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM entries WHERE dst_id = ?1)
        AND NOT EXISTS (SELECT 1 FROM entries WHERE src_id = ?1)`,
    [recordId]
  );
  for (const dst of dsts) {
    await db.run(
      `DELETE FROM entries WHERE id = ?1
          AND substr(id, 1, 4) <> 'sys_'
          AND NOT EXISTS (SELECT 1 FROM entries WHERE dst_id = ?1)
          AND NOT EXISTS (SELECT 1 FROM entries WHERE src_id = ?1)`,
      [dst]
    );
  }
  if (mapTpl && mapBefore) await noteRecordWrite(db, mapTpl.name, mapBefore.owner_id, mapBefore.values, null);
  return true;
}
async function editRelation(db, recordId, slot, edit, opts) {
  const plan = await planEditRelation(db, recordId, slot, edit, opts);
  return plan ? runPlan(db, plan) : null;
}
async function planEditRelation(db, recordId, slot, edit, opts) {
  const ci = await cardIdentity(db, recordId);
  const belongs = ci ? null : await recordBelongs(db, recordId);
  if (!ci && !belongs) return null;
  const identity = ci ? ci.row : await db.first("SELECT owner_id FROM entries WHERE id = ?", [recordId]);
  const ownerId = identity?.owner_id ?? null;
  if (opts?.expectedOwner !== void 0 && ownerId !== opts.expectedOwner) return null;
  const tpl = ci ? ci.tpl : await getTemplate(db, belongs.dst_id);
  if (!tpl) return null;
  if (!isRelationSlot(slot)) throw new Error(`not a relation slot (name must end with []): ${slot}`);
  const slots = JSON.parse(tpl.slots_json);
  if (!slots.includes(slot)) throw new Error(`slot not in template: ${slot}`);
  const clean2 = (xs, what) => {
    if (xs === void 0) return [];
    if (!Array.isArray(xs)) throw new Error(`${what} must be an array of strings`);
    const out = [...new Set(xs.map((x) => String(x)).filter((x) => x !== ""))];
    for (const k of out) if (k.length > RELATION_MAX_KEY_LEN) throw new Error(`${what}: key too long (>${RELATION_MAX_KEY_LEN})`);
    if (out.length > RELATION_MAX_PER_CALL) throw new Error(`${what}: too many keys in one call (>${RELATION_MAX_PER_CALL})`);
    return out;
  };
  const add2 = clean2(edit.add, "add");
  const remove = clean2(edit.remove, "remove").filter((k) => !add2.includes(k));
  if (ci) {
    opts?.onOwner?.(ci.row.owner_id ?? null);
    return planEditCardRelation(db, ci, slot, add2, remove);
  }
  const relId = fieldEntryId(tpl.id, slot);
  opts?.onOwner?.(ownerId);
  const stmts = [];
  if (remove.length > 0) {
    const ph = remove.map(() => "?").join(",");
    const found = await db.all(
      `SELECT r.id AS rid, v.id AS vid FROM entries r JOIN entries v ON r.dst_id = v.id
        WHERE r.src_id = ? AND r.rel_id = ? AND v.content IN (${ph})`,
      [recordId, relId, ...remove]
    );
    for (const row of found.results ?? []) {
      stmts.push({ sql: "DELETE FROM entries WHERE id = ?", params: [row.rid] });
      stmts.push({ sql: "DELETE FROM entries WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM entries WHERE dst_id = ?1 AND id != ?2)", params: [row.vid, row.rid] });
    }
  }
  if (add2.length > 0) {
    stmts.push(...fieldEntryStatements(tpl.id, [slot]));
    for (const fk of add2) {
      const ids = relationCellIds(recordId, slot, fk);
      stmts.push(entryRowStatement({ id: ids.value, content: fk, owner_id: ownerId }, { ignore: true }));
      stmts.push(entryRowStatement({ id: ids.relation, owner_id: ownerId, src_id: recordId, rel_id: relId, dst_id: ids.value }, { ignore: true }));
    }
  }
  return {
    stmts,
    finish: async () => {
      const cur = await db.all(
        `SELECT v.content AS content FROM entries r JOIN entries v ON r.dst_id = v.id WHERE r.src_id = ? AND r.rel_id = ?`,
        [recordId, relId]
      );
      const keys = [...new Set((cur.results ?? []).map((r) => r.content))].sort();
      return { record_id: recordId, slot, keys };
    }
  };
}
var kindTemplateIds, RecordExistsError, GHOST_MIN_AGE_SEC, RELATION_MAX_PER_CALL, RELATION_MAX_KEY_LEN, D1_PARAM_CAP;
var init_record_crud = __esm({
  "kbdb/src/actions/record-crud.ts"() {
    "use strict";
    init_kind();
    init_entity_canon();
    init_library_predicate();
    init_library_index();
    init_library_map_store();
    init_template_guard();
    init_template_shape();
    init_card_row();
    kindTemplateIds = /* @__PURE__ */ new WeakMap();
    RecordExistsError = class extends Error {
      recordId;
      constructor(recordId) {
        super(`record already exists: ${recordId}`);
        this.name = "RecordExistsError";
        this.recordId = recordId;
      }
    };
    GHOST_MIN_AGE_SEC = 60;
    RELATION_MAX_PER_CALL = 100;
    RELATION_MAX_KEY_LEN = 512;
    D1_PARAM_CAP = 99;
  }
});

// kbdb/src/actions/brake-settings.ts
async function ensureSettingsTemplate(db) {
  const tpl = await getTemplate(db, SETTINGS_TEMPLATE_ID);
  if (tpl) {
    const have = JSON.parse(tpl.slots_json);
    if (SETTINGS_SLOTS.every((s) => have.includes(s))) return;
    await updateTemplate(db, SETTINGS_TEMPLATE_ID, { slots: [.../* @__PURE__ */ new Set([...have, ...SETTINGS_SLOTS])] });
    return;
  }
  await createTemplate(db, {
    id: SETTINGS_TEMPLATE_ID,
    name: "kbdb_settings",
    description: "\u9019\u53F0 KBDB \u7684\u71DF\u904B\u8A2D\u5B9A\uFF08inkstone/arcrun-rag#207\uFF09\uFF1A\u76EE\u524D\u53EA\u6709 brake_enabled \u4E00\u683C\u2014\u2014\u5E33\u865F\u4E3B\u4EBA\u81EA\u5DF1\u80FD\u4E0D\u80FD\u95DC\u6389\u6BCF\u65E5\u984D\u5EA6\u524E\u8ECA\u3002\u4E00\u500B\u5BE6\u4F8B\u4E00\u7B46\uFF0C\u4E0D\u639B owner\u3002",
    slots: SETTINGS_SLOTS,
    created_by: "kbdb-speedometer"
  }, { skipShapeGate: true });
}
function toSettings(rec) {
  const v = rec?.values ?? {};
  return {
    brake_enabled: v.brake_enabled !== "false",
    updated_at: v.updated_at || null,
    updated_by: v.updated_by || null
  };
}
async function getBrakeSettings(db) {
  const now = Date.now();
  if (settingsCache && now - settingsCache.at <= SETTINGS_CACHE_MS) return settingsCache.settings;
  if (settingsInflight) return settingsInflight;
  const p = (async () => {
    try {
      const [, rec] = await Promise.all([ensureSettingsTemplate(db), getRecord(db, SETTINGS_RECORD_ID)]);
      const settings = toSettings(rec);
      settingsCache = { at: Date.now(), settings };
      return settings;
    } catch (e) {
      if (settingsCache) return settingsCache.settings;
      throw e;
    }
  })().finally(() => {
    settingsInflight = null;
  });
  settingsInflight = p;
  return p;
}
function brakeKnownDisabled() {
  return !!settingsCache && settingsCache.settings.brake_enabled === false;
}
async function brakeEnabled(db) {
  return (await getBrakeSettings(db)).brake_enabled;
}
async function setBrakeEnabled(db, enabled2, by, now = Date.now()) {
  await ensureSettingsTemplate(db);
  const values = {
    brake_enabled: String(enabled2),
    updated_at: new Date(now).toISOString(),
    updated_by: (by || "manual").slice(0, 120)
  };
  const existing = await getRecord(db, SETTINGS_RECORD_ID);
  const rec = existing ? await updateRecord(db, SETTINGS_RECORD_ID, values) : await createRecord(db, { template: SETTINGS_TEMPLATE_ID, record_id: SETTINGS_RECORD_ID, values, owner_id: null, derived_cell_ids: true });
  settingsInflight = null;
  settingsCache = null;
  return toSettings(rec);
}
var SETTINGS_TEMPLATE_ID, SETTINGS_SLOTS, SETTINGS_RECORD_ID, SETTINGS_CACHE_MS, settingsCache, settingsInflight;
var init_brake_settings = __esm({
  "kbdb/src/actions/brake-settings.ts"() {
    "use strict";
    init_record_crud();
    SETTINGS_TEMPLATE_ID = "tpl-kbdb-settings";
    SETTINGS_SLOTS = ["brake_enabled", "updated_at", "updated_by"];
    SETTINGS_RECORD_ID = "kbdb_settings";
    SETTINGS_CACHE_MS = 3e4;
    settingsCache = null;
    settingsInflight = null;
  }
});

// kbdb/src/actions/tree.ts
function isPermClass(v) {
  return typeof v === "string" && PERM_CLASSES.includes(v);
}
function nodeMetaOf(metadataJson) {
  if (typeof metadataJson !== "string" || !metadataJson) return null;
  try {
    const o = JSON.parse(metadataJson);
    if (o && typeof o === "object" && !Array.isArray(o)) {
      const m = o.node_meta;
      if (m && typeof m === "object" && !Array.isArray(m)) return m;
    }
  } catch {
  }
  return null;
}
function digit(ch) {
  return ch === void 0 ? 0 : ALPHA.indexOf(ch);
}
function midpoint(a, b) {
  if (b !== null) {
    let n2 = 0;
    while ((a[n2] ?? ALPHA[0]) === b[n2]) n2++;
    if (n2 > 0) return b.slice(0, n2) + midpoint(a.slice(n2), b.slice(n2));
  }
  const da = digit(a[0]);
  const db = b !== null ? digit(b[0]) : ALPHA.length;
  if (db - da > 1) return ALPHA[Math.round((da + db) / 2)];
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return ALPHA[da] + midpoint(a.slice(1), null);
}
function keyBetween(a, b) {
  if (a !== null && b !== null && !(a < b)) throw new TreeError("bad_order", `sort_key \u5340\u9593\u4E0D\u5408\u6CD5\uFF1A${a} \u4E0D\u5C0F\u65BC ${b}`);
  if (a !== null && a.endsWith(ALPHA[0]) || b !== null && b.endsWith(ALPHA[0])) throw new TreeError("bad_sort_key", "sort_key \u4E0D\u80FD\u4EE5 0 \u7D50\u5C3E");
  return midpoint(a ?? "", b);
}
async function hiddenFromOwner(db, id, owner) {
  const row = await db.first("SELECT owner_id FROM entries WHERE id = ?", [id]);
  if (!row) return null;
  return row.owner_id !== owner;
}
async function nodeExists(db, id, owner) {
  const row = await db.first(
    "SELECT id, parent_id, owner_id FROM entries WHERE id = ? AND src_id IS NULL",
    [id]
  );
  if (!row) return null;
  if (owner !== void 0 && row.owner_id !== owner) return null;
  return row;
}
async function decorate(db, rows, withContent, withTemplate = true, withMeta = false) {
  const named = withTemplate ? await withTemplates(db, rows) : rows.map((r) => ({ ...r, template: null }));
  return named.map((r) => {
    const n2 = {
      id: String(r.id),
      parent_id: r.parent_id ?? null,
      sort_key: r.sort_key ?? null,
      template: r.template,
      task_status: r.task_status ?? null,
      origin: r.origin ?? null,
      created_by: r.created_by ?? null,
      perm_class: r.perm_class ?? null,
      owner_id: r.owner_id ?? null,
      page_name: r.page_name ?? null,
      created_at: Number(r.created_at),
      updated_at: Number(r.updated_at)
    };
    if (withContent) n2.content = r.content ?? null;
    if (withMeta) n2.meta = nodeMetaOf(r.metadata_json);
    return n2;
  });
}
async function nodesOf(db, ids, opts = {}) {
  const uniq2 = [...new Set(ids.filter((x) => typeof x === "string" && x))];
  if (uniq2.length === 0) throw new TreeError("bad_request", "ids \u5FC5\u586B\uFF08\u81F3\u5C11\u4E00\u500B id\uFF09");
  if (uniq2.length > 90) throw new TreeError("too_many_ids", "\u4E00\u6B21\u6700\u591A 90 \u500B id\uFF1B\u8ACB\u5206\u6279");
  const r = await db.all(
    `SELECT ${NODE_COLS}${opts.meta ? ", e.metadata_json" : ""} FROM entries e WHERE e.id IN (${uniq2.map(() => "?").join(",")})`,
    uniq2
  );
  const rows = (r.results ?? []).filter((x) => !opts.owner || x.owner_id === opts.owner);
  const nodes = await decorate(db, rows, false, opts.template !== false, !!opts.meta);
  const got = new Set(nodes.map((n2) => n2.id));
  return { rows_read: r.meta?.rows_read ?? null, data: { nodes, missing: uniq2.filter((x) => !got.has(x)) } };
}
async function childrenOf(db, id, opts = {}) {
  if (!await nodeExists(db, id, opts.owner)) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  const limit = Math.min(Math.max(opts.limit ?? SUBTREE_DEFAULT_LIMIT, 1), SUBTREE_MAX_LIMIT);
  const r = await db.all(
    `SELECT ${NODE_COLS}${opts.content ? ", e.content" : ""}${opts.meta ? ", e.metadata_json" : ""} FROM entries e WHERE e.parent_id = ? ${ORDER} LIMIT ?`,
    [id, limit]
  );
  return { rows_read: r.meta?.rows_read ?? null, data: await decorate(db, r.results ?? [], !!opts.content, true, !!opts.meta) };
}
async function subtreeOf(db, id, opts = {}) {
  if (!await nodeExists(db, id, opts.owner)) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  const maxDepth = Math.min(Math.max(Math.floor(opts.maxDepth ?? SUBTREE_DEFAULT_DEPTH), 0), SUBTREE_MAX_DEPTH);
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? SUBTREE_DEFAULT_LIMIT), 1), SUBTREE_MAX_LIMIT);
  const cols = (src) => `${src}.id, ${src}.parent_id, ${src}.sort_key, ${src}.task_status, ${src}.origin, ${src}.created_by, ${src}.perm_class, ${src}.owner_id, ${src}.page_name, ${src}.created_at, ${src}.updated_at, ${src}.rowid AS rid${opts.content ? `, ${src}.content` : ""}${opts.meta ? `, ${src}.metadata_json` : ""}`;
  const r = await db.all(
    `WITH RECURSIVE sub AS (
       SELECT ${cols("b")}, 0 AS depth FROM entries b WHERE b.id = ?1
       UNION ALL
       SELECT ${cols("e")}, sub.depth + 1 FROM entries e JOIN sub ON e.parent_id = sub.id WHERE sub.depth < ?2
     )
     SELECT * FROM sub ORDER BY depth, sort_key IS NULL, sort_key, created_at, rid LIMIT ?3`,
    [id, maxDepth, limit + 1]
  );
  const rows = r.results ?? [];
  const truncated = rows.length > limit;
  const kept = truncated ? rows.slice(0, limit) : rows;
  const nodes = (await decorate(db, kept, !!opts.content, opts.template !== false, !!opts.meta)).map((n2, i) => ({ ...n2, depth: Number(kept[i].depth) }));
  const byId = new Map(nodes.map((n2) => [n2.id, n2]));
  for (const n2 of nodes) {
    if (n2.id === id) continue;
    const p = n2.parent_id ? byId.get(n2.parent_id) : void 0;
    if (p) (p.children ??= []).push(n2);
  }
  let deeper = truncated;
  if (!deeper && maxDepth < SUBTREE_MAX_DEPTH) {
    const edge = nodes.filter((n2) => n2.depth === maxDepth).map((n2) => n2.id);
    if (edge.length > 0) {
      const ph = edge.map(() => "?").join(",");
      const more = await db.first(`SELECT 1 AS x FROM entries WHERE parent_id IN (${ph}) LIMIT 1`, edge);
      deeper = !!more;
    }
  }
  return { rows_read: r.meta?.rows_read ?? null, data: { root: byId.get(id), nodes, truncated: deeper, max_depth: maxDepth } };
}
async function ancestorsOf(db, id, opts = {}) {
  const cols = (src) => `${src}.id, ${src}.parent_id, ${src}.sort_key, ${src}.task_status, ${src}.origin, ${src}.created_by, ${src}.perm_class, ${src}.owner_id, ${src}.page_name, ${src}.created_at, ${src}.updated_at${opts.content ? `, ${src}.content` : ""}${opts.meta ? `, ${src}.metadata_json` : ""}`;
  const r = await db.all(
    `WITH RECURSIVE anc AS (
       SELECT ${cols("b")}, 0 AS depth FROM entries b WHERE b.id = ?1 AND b.src_id IS NULL AND (?3 IS NULL OR b.owner_id = ?3)
       UNION ALL
       SELECT ${cols("e")}, anc.depth + 1 FROM entries e JOIN anc ON e.id = anc.parent_id WHERE anc.depth < ?2
     )
     SELECT * FROM anc`,
    [id, ANCESTORS_MAX_DEPTH, opts.owner ?? null]
  );
  const all = [...r.results ?? []].sort((a, b) => Number(a.depth) - Number(b.depth));
  if (all.length === 0 || Number(all[0].depth) !== 0) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  const rows = all.slice(1);
  const nodes = await decorate(db, rows, !!opts.content, opts.template !== false, !!opts.meta);
  return { rows_read: r.meta?.rows_read ?? null, data: nodes };
}
async function assertNoCycle(db, id, newParentId) {
  if (newParentId === id) throw new TreeError("cycle", "\u4E0D\u80FD\u628A\u7BC0\u9EDE\u642C\u5230\u81EA\u5DF1\u5E95\u4E0B", 409);
  const anc = await db.all(
    `WITH RECURSIVE up(id, parent_id, depth) AS (
       SELECT id, parent_id, 0 FROM entries WHERE id = ?1
       UNION ALL
       SELECT e.id, e.parent_id, up.depth + 1 FROM entries e JOIN up ON e.id = up.parent_id WHERE up.depth < ?2
     ) SELECT id FROM up WHERE id = ?3 LIMIT 1`,
    [newParentId, ANCESTORS_MAX_DEPTH, id]
  );
  if ((anc.results ?? []).length > 0) throw new TreeError("cycle", `\u4E0D\u80FD\u628A ${id} \u642C\u5230\u81EA\u5DF1\u7684\u5B50\u5B6B ${newParentId} \u5E95\u4E0B\uFF08\u6703\u6210\u74B0\uFF09`, 409);
  return anc.meta?.rows_read ?? 0;
}
async function sortKeyFor(db, parentId, selfId, position) {
  if (parentId === null) {
    if (position && ("before" in position || "after" in position)) throw new TreeError("bad_position", "\u6700\u4E0A\u5C64\u4E0D\u7DAD\u8B77\u5144\u5F1F\u9806\u5E8F\uFF08\u5217\u5168\u90E8\u6839\u7BC0\u9EDE\u8981\u6383\u6574\u5F35\u8868\uFF09\uFF1B\u8981\u6392\u9806\u5E8F\u8ACB\u639B\u5230\u4E00\u500B\u7238\u7238\u5E95\u4E0B");
    return { key: keyBetween(null, null), read: 0 };
  }
  const sibs = await db.all(
    "SELECT id, sort_key FROM entries WHERE parent_id = ?2 AND sort_key IS NOT NULL AND id <> ?1 ORDER BY sort_key LIMIT 2000",
    [selfId, parentId]
  );
  const keys = (sibs.results ?? []).map((s) => ({ id: s.id, k: s.sort_key }));
  const read = sibs.meta?.rows_read ?? 0;
  const pos = position ?? { last: true };
  if ("first" in pos) return { key: keyBetween(null, keys[0]?.k ?? null), read };
  if ("last" in pos) return { key: keyBetween(keys.length ? keys[keys.length - 1].k : null, null), read };
  const ref = "before" in pos ? pos.before : pos.after;
  const idx = keys.findIndex((s) => s.id === ref);
  if (idx < 0) {
    const exists = await db.first("SELECT parent_id FROM entries WHERE id = ?", [ref]);
    if (!exists || (exists.parent_id ?? null) !== parentId) throw new TreeError("bad_position", `${ref} \u4E0D\u662F ${parentId ?? "\u6839"} \u5E95\u4E0B\u7684\u5C0F\u5B69`);
    throw new TreeError("bad_position", `${ref} \u9084\u6C92\u6709\u5144\u5F1F\u9806\u5E8F\uFF08sort_key\uFF09\uFF1B\u5148\u7528 position:{"last":true} \u6216 {"first":true} \u642C\u9032\u4F86\uFF0C\u6216\u5C0D\u5168\u90E8\u5144\u5F1F\u91CD\u6392`);
  }
  if ("before" in pos) return { key: keyBetween(idx > 0 ? keys[idx - 1].k : null, keys[idx].k), read };
  return { key: keyBetween(keys[idx].k, idx + 1 < keys.length ? keys[idx + 1].k : null), read };
}
async function moveNode(db, id, input) {
  const node = await nodeExists(db, id, input.owner);
  if (!node) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  let readTotal = 0;
  if (input.parent_id !== null) {
    if (input.parent_id === id) throw new TreeError("cycle", "\u4E0D\u80FD\u628A\u7BC0\u9EDE\u642C\u5230\u81EA\u5DF1\u5E95\u4E0B", 409);
    const parent = await nodeExists(db, input.parent_id);
    if (!parent) throw new TreeError("parent_not_found", `\u65B0\u7684\u7238\u7238 ${input.parent_id} \u4E0D\u5B58\u5728`, 404);
    if ((parent.owner_id ?? null) !== (node.owner_id ?? null)) throw new TreeError("owner_mismatch", "\u4E0D\u80FD\u642C\u5230\u5225\u7684\u79DF\u6236\u7684\u7BC0\u9EDE\u5E95\u4E0B", 409);
    readTotal += await assertNoCycle(db, id, input.parent_id);
  }
  const { key, read } = await sortKeyFor(db, input.parent_id, id, input.position);
  readTotal += read;
  await db.run("UPDATE entries SET parent_id = ?, sort_key = ?, updated_at = unixepoch() WHERE id = ?", [input.parent_id, key, id]);
  return { id, parent_id: input.parent_id, sort_key: key, rows_read: readTotal };
}
function assertNodeFields(f) {
  if (f.perm_class !== void 0 && f.perm_class !== null && !isPermClass(f.perm_class)) {
    throw new TreeError("bad_perm_class", `perm_class \u53EA\u80FD\u662F ${PERM_CLASSES.join("\uFF0F")}\uFF08\u63CF\u8FF0\u578B AI \u53EF\u91CD\u6574\uFF0F\u898F\u7BC4\u578B\u53EA\u80FD\u7D93 ADR \u6539\uFF0F\u7B46\u8A18\u4EBA\u53EF\u6539\uFF09`);
  }
  if (f.sort_key !== void 0 && f.sort_key !== null && (typeof f.sort_key !== "string" || !/^[0-9A-Za-z]{0,255}[1-9A-Za-z]$/.test(f.sort_key))) {
    throw new TreeError("bad_sort_key", "sort_key \u53EA\u80FD\u662F 0-9A-Za-z \u7D44\u6210\u30011\uFF5E256 \u5B57\u3001\u4E0D\u4EE5 0 \u7D50\u5C3E\u7684\u5B57\u4E32\uFF08\u8981\u6392\u9032\u5144\u5F1F\u4E2D\u9593\u8ACB\u7528 POST /entries/:id/move\uFF09");
  }
}
var PERM_CLASSES, SUBTREE_DEFAULT_DEPTH, SUBTREE_MAX_DEPTH, SUBTREE_DEFAULT_LIMIT, SUBTREE_MAX_LIMIT, ANCESTORS_MAX_DEPTH, TreeError, NODE_COLS, ALPHA, ORDER;
var init_tree = __esm({
  "kbdb/src/actions/tree.ts"() {
    "use strict";
    init_kind();
    PERM_CLASSES = ["descriptive", "normative", "note"];
    SUBTREE_DEFAULT_DEPTH = 8;
    SUBTREE_MAX_DEPTH = 32;
    SUBTREE_DEFAULT_LIMIT = 500;
    SUBTREE_MAX_LIMIT = 2e3;
    ANCESTORS_MAX_DEPTH = 64;
    TreeError = class extends Error {
      constructor(code, message, status = 400) {
        super(message);
        this.code = code;
        this.status = status;
      }
      code;
      status;
    };
    NODE_COLS = "e.id, e.parent_id, e.sort_key, e.task_status, e.origin, e.created_by, e.perm_class, e.owner_id, e.page_name, e.created_at, e.updated_at";
    ALPHA = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    ORDER = "ORDER BY e.sort_key IS NULL, e.sort_key, e.created_at, e.rowid";
  }
});

// kbdb/src/actions/kb-tree.ts
function folderSegments(sourcePath) {
  const parts = String(sourcePath ?? "").replace(/\\/g, "/").split("/").filter((x) => x && x !== ".");
  parts.pop();
  return parts;
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function kbNodeId(owner, library, folder) {
  const h = await sha256Hex([owner ?? "", library, ...folder].join(""));
  return `kbn_${h.slice(0, 32)}`;
}
function kbNodeOrigin(library, folder) {
  return `kb://${[library, ...folder].join("/")}`;
}
function cardPlacementOf(input) {
  if (input.template !== "block" || !input.page_name || !input.metadata_json) return null;
  let meta;
  try {
    const m = JSON.parse(input.metadata_json);
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    meta = m;
  } catch {
    return null;
  }
  if (meta.kind === "library_map") return null;
  const sp = typeof meta.source_path === "string" && meta.source_path ? meta.source_path : null;
  const lib = typeof meta.library === "string" ? meta.library : "";
  if (!sp && !lib.trim()) return null;
  return { library: libraryOfValue(lib), folder: folderSegments(sp), sourcePath: sp };
}
async function chainStatements(db, owner, library, folder) {
  const libTpl = await ensureKindTemplate(db, KB_LIBRARY_TEMPLATE);
  const folderTpl = await ensureKindTemplate(db, KB_FOLDER_TEMPLATE);
  const stmts = [];
  const ids = [];
  let parent = null;
  for (let depth = 0; depth <= folder.length; depth++) {
    const segs = folder.slice(0, depth);
    const id = await kbNodeId(owner, library, segs);
    const tpl = depth === 0 ? libTpl : folderTpl;
    stmts.push(entryRowStatement({
      id,
      owner_id: owner,
      parent_id: parent,
      origin: kbNodeOrigin(library, segs),
      created_by: CREATED_BY,
      metadata_json: JSON.stringify({ kb_node: depth === 0 ? "library" : "folder" })
    }, { ignore: true }));
    stmts.push(belongsStatement(id, tpl, owner));
    ids.push(id);
    parent = id;
  }
  return { stmts, ids };
}
async function ensureFolderChain(db, owner, library, folder) {
  const deepest = await kbNodeId(owner, library, folder);
  let known = knownNodes.get(db);
  if (!known) {
    known = /* @__PURE__ */ new Set();
    knownNodes.set(db, known);
  }
  if (known.has(deepest)) return deepest;
  if (!await nodeExists(db, deepest)) {
    const { stmts } = await chainStatements(db, owner, library, folder);
    await db.batch(stmts);
  }
  known.add(deepest);
  return deepest;
}
async function placementFor(db, input) {
  const p = cardPlacementOf(input);
  if (!p) return null;
  try {
    const parent_id = await ensureFolderChain(db, input.owner_id ?? null, p.library, p.folder);
    return { parent_id, origin: p.sourcePath };
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return null;
  }
}
var KB_LIBRARY_TEMPLATE, KB_FOLDER_TEMPLATE, CREATED_BY, knownNodes;
var init_kb_tree = __esm({
  "kbdb/src/actions/kb-tree.ts"() {
    "use strict";
    init_kind();
    init_record_crud();
    init_tree();
    init_library_predicate();
    init_transient_error();
    KB_LIBRARY_TEMPLATE = "kb_library";
    KB_FOLDER_TEMPLATE = "kb_folder";
    CREATED_BY = "kbdb:kb-tree";
    knownNodes = /* @__PURE__ */ new WeakMap();
  }
});

// kbdb/src/actions/entry-crud.ts
function uid2(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}
async function createEntry(db, input) {
  assertNodeFields(input);
  const id = input.id ?? uid2("e");
  const tplId = input.template ? await ensureKindTemplate(db, input.template) : null;
  const place = input.parent_id == null ? await placementFor(db, input) : null;
  await insertEntryRow(db, {
    id,
    content: input.content ?? null,
    owner_id: input.owner_id ?? null,
    parent_id: input.parent_id ?? place?.parent_id ?? null,
    page_name: input.page_name ?? null,
    refs_json: input.refs_json ?? "[]",
    tags_json: input.tags_json ?? "[]",
    task_status: input.task_status ?? null,
    confidence: input.confidence ?? null,
    metadata_json: input.metadata_json ?? null,
    sort_key: input.sort_key ?? void 0,
    origin: input.origin ?? place?.origin ?? void 0,
    created_by: input.created_by ?? void 0,
    perm_class: input.perm_class ?? void 0
  });
  if (tplId) await insertBelongs(db, id, tplId, input.owner_id ?? null);
  const row = await getEntry(db, id);
  if (!row) throw new Error("createEntry: insert succeeded but row not found");
  await noteEntriesChanged(db, [{ before: null, after: row }]);
  return row;
}
async function getEntry(db, id) {
  const row = await db.first("SELECT * FROM entries WHERE id = ?", [id]);
  if (!row) return null;
  return (await withTemplates(db, [row]))[0];
}
async function getEntries(db, ids) {
  const uniq2 = [...new Set(ids)];
  const rows = [];
  for (let i = 0; i < uniq2.length; i += 90) {
    const chunk = uniq2.slice(i, i + 90);
    const res = await db.all(
      `SELECT * FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`,
      [...chunk]
    );
    rows.push(...res.results ?? []);
  }
  const out = /* @__PURE__ */ new Map();
  if (rows.length === 0) return out;
  for (const e of await withTemplates(db, rows)) out.set(String(e.id), e);
  return out;
}
function eqTerm(column, exactKeyPresent) {
  return exactKeyPresent ? `+${column} = ?` : `${column} = ?`;
}
function unscopedScanFilters(f) {
  if (f.template || f.page_name || f.source || f.parent_id) return [];
  if (f.library && f.library.length > 0 && f.library.every((l) => l !== "" && l !== UNLABELLED_LIBRARY)) return [];
  const bad = [];
  if (f.q) bad.push("q");
  if (f.origin_path) bad.push("origin_path");
  return bad;
}
async function listEntries(db, f = {}) {
  const unscoped = unscopedScanFilters(f);
  if (unscoped.length > 0) throw new UnscopedListError(unscoped);
  const conds = [];
  const params = [];
  const exactKey = Boolean(f.page_name || f.source);
  const exact = exactKey || Boolean(f.parent_id);
  let tplId;
  if (f.template) {
    tplId = await templateIdByName(db, f.template);
    if (!tplId) return { entries: [], total: 0 };
  }
  const driveByRelation = Boolean(tplId) && !exact;
  let fromSql = "entries";
  const fromParams = [];
  if (tplId && driveByRelation) {
    const m = membersOf(tplId, f.owner_id);
    fromSql = m.from;
    fromParams.push(...m.params);
  } else if (tplId) {
    conds.push(belongsToSql());
    params.push(tplId);
  } else {
    conds.push(notStructureSql());
  }
  if (f.owner_id) {
    conds.push(driveByRelation ? "owner_id = ?" : eqTerm("owner_id", exact));
    params.push(f.owner_id);
  }
  if (f.parent_id) {
    conds.push(eqTerm("parent_id", exactKey));
    params.push(f.parent_id);
  }
  if (f.page_name) {
    conds.push("page_name = ?");
    params.push(f.page_name);
  }
  if (f.only_paged) conds.push("page_name IS NOT NULL");
  if (f.source) {
    conds.push("json_extract(metadata_json, '$.source') = ?");
    params.push(f.source);
  }
  if (f.library && f.library.length > 0) {
    conds.push(libraryPredicate(f.library));
    params.push(...f.library);
  }
  if (f.origin_path) {
    const prefix = `kb://${f.origin_path}#`;
    const sp = "COALESCE(json_extract(metadata_json, '$.source_path'), '')";
    const src = "COALESCE(json_extract(metadata_json, '$.source'), '')";
    conds.push(`(${sp} = ? OR substr(${src}, 1, ?) = ? OR (${sp} = '' AND substr(${src}, 1, 5) <> 'kb://'))`);
    params.push(f.origin_path, [...prefix].length, prefix);
  }
  if (f.exclude_kind && f.exclude_kind.length > 0) {
    const ph = f.exclude_kind.map(() => "?").join(",");
    conds.push(`COALESCE(json_extract(metadata_json, '$.kind'), '') NOT IN (${ph})`);
    params.push(...f.exclude_kind);
  }
  if (f.q) {
    const m = buildContentLike(f.q);
    conds.push(...m.conds);
    params.push(...m.params);
  }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const orderBy = driveByRelation ? "ORDER BY m.k_created DESC, m.k_rowid DESC" : "ORDER BY created_at DESC, rowid DESC";
  const limit = Math.min(f.limit ?? 100, 1e3);
  const offset = f.offset ?? 0;
  const pageSizeKnown = Number.isFinite(limit) && limit > 0;
  const rowsRes = await db.all(`SELECT ${f.view === "identity" ? IDENTITY_COLUMNS : "entries.*"} FROM ${fromSql} ${where} ${orderBy} LIMIT ? OFFSET ?`, [...fromParams, ...params, limit, offset]);
  const entries = await withTemplates(db, rowsRes.results ?? []);
  let total;
  if (f.without_total) total = -1;
  else if (pageSizeKnown && entries.length > 0 && entries.length < limit) total = offset + entries.length;
  else if (pageSizeKnown && entries.length === 0 && offset === 0) total = 0;
  else {
    const countRow = await db.first(`SELECT COUNT(*) as total FROM ${fromSql} ${where}`, [...fromParams, ...params]);
    total = countRow?.total ?? 0;
  }
  return { entries, total };
}
async function blocksOfPages(db, pages, perPageLimit = 8) {
  if (pages.length === 0) return [];
  const params = [];
  const pairs = pages.map((p) => {
    params.push(p.page_name);
    if (p.owner_id === null) return "(page_name = ? AND +owner_id IS NULL)";
    params.push(p.owner_id);
    return "(page_name = ? AND +owner_id = ?)";
  });
  const rows = await db.all(
    `SELECT * FROM entries
        WHERE (${pairs.join(" OR ")})
          AND ${notStructureSql()}
          AND ${NOT_DEPRECATED_PREDICATE}
        ORDER BY created_at ASC, rowid ASC
        LIMIT ?`,
    [...params, pages.length * perPageLimit]
  );
  return await withTemplates(db, rows.results ?? []);
}
async function updateEntry(db, id, patch) {
  assertNodeFields(patch);
  if (typeof patch.parent_id === "string") await assertNoCycle(db, id, patch.parent_id);
  const cols = [];
  const params = [];
  const map = patch;
  for (const k of ["content", "parent_id", "page_name", "refs_json", "tags_json", "task_status", "confidence", "metadata_json", "sort_key", "origin", "created_by", "perm_class"]) {
    if (k in map && map[k] !== void 0) {
      cols.push(`${k} = ?`);
      params.push(map[k]);
    }
  }
  if (cols.length === 0) return getEntry(db, id);
  const before = map.metadata_json !== void 0 || map.page_name !== void 0 ? await getEntry(db, id) : null;
  cols.push("updated_at = unixepoch()");
  await db.run(`UPDATE entries SET ${cols.join(", ")} WHERE id = ?`, [...params, id]);
  const row = await getEntry(db, id);
  if (before) await noteEntriesChanged(db, [{ before, after: row }]);
  return row;
}
async function deleteEntry(db, id) {
  const ref = await db.first("SELECT id FROM entries WHERE dst_id = ? LIMIT 1", [id]);
  if (ref) throw new Error(`entry ${id} is still referenced by record relation ${ref.id} \u2014 delete the record (or its slot) first`);
  const before = await getEntry(db, id);
  await db.run("DELETE FROM entries WHERE id = ?", [id]);
  await db.run("DELETE FROM entries WHERE src_id = ?", [id]);
  if (before) await noteEntriesChanged(db, [{ before, after: null }]);
}
async function upsertEntry(db, id, input) {
  const existing = await getEntry(db, id);
  if (!existing) return createEntry(db, { ...input, id });
  const place = input.parent_id == null ? await placementFor(db, input) : null;
  await db.run(
    `UPDATE entries
          SET content = ?, owner_id = ?, parent_id = ?, page_name = ?,
              refs_json = ?, tags_json = ?, task_status = ?, confidence = ?, metadata_json = ?,
              updated_at = unixepoch()
        WHERE id = ?`,
    [
      input.content ?? null,
      input.owner_id ?? null,
      input.parent_id ?? place?.parent_id ?? null,
      input.page_name ?? null,
      input.refs_json ?? "[]",
      input.tags_json ?? "[]",
      input.task_status ?? null,
      input.confidence ?? null,
      input.metadata_json ?? null,
      id
    ]
  );
  if (input.template) {
    const tplId = await ensureKindTemplate(db, input.template);
    await db.run(`DELETE FROM entries WHERE src_id = ?1 AND rel_id = '${SYS_BELONGS}' AND dst_id <> ?2 AND dst_id <> 'sys_root'`, [id, tplId]);
    await insertBelongs(db, id, tplId, input.owner_id ?? null);
  }
  const nodeFields = {};
  for (const k of ["sort_key", "origin", "created_by", "perm_class"]) if (input[k] !== void 0) nodeFields[k] = input[k];
  if (Object.keys(nodeFields).length > 0) await updateEntry(db, id, nodeFields);
  const row = await getEntry(db, id);
  if (!row) throw new Error("upsertEntry: update succeeded but row not found");
  await noteEntriesChanged(db, [{ before: existing, after: row }]);
  return row;
}
async function embeddedIdsByLibrary(db, ownerId, library) {
  const rows = await db.all(
    `SELECT id FROM entries
        WHERE owner_id = ?
          AND ${ENTRY_LIBRARY} = ?
          AND is_embedded = 1`,
    [ownerId, library]
  );
  return (rows.results ?? []).map((r) => r.id);
}
async function markUnembedded(db, ids) {
  if (ids.length === 0) return;
  const holes = ids.map(() => "?").join(",");
  await db.run(`UPDATE entries SET is_embedded = 0 WHERE id IN (${holes})`, [...ids]);
}
async function deprecateEntriesByLibrary(db, ownerId, library) {
  const result = await db.run(
    `UPDATE entries
         SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.status', 'deprecated'),
             updated_at = unixepoch()
       WHERE owner_id = ?
         AND src_id IS NULL
         AND ${ENTRY_LIBRARY} = ?
         AND ${NOT_LIBRARY_MAP_ROW}
         AND (json_extract(metadata_json, '$.status') IS NULL
              OR json_extract(metadata_json, '$.status') != 'deprecated')`,
    [ownerId, library]
  );
  return result.meta?.changes ?? 0;
}
async function summarizeLiveEntriesBySource(db, ownerId, source) {
  const agg = await db.first(
    `SELECT COUNT(*) AS n,
        COUNT(DISTINCT page_name) AS pages,
        SUM(CASE WHEN page_name IS NULL OR page_name = '' THEN 1 ELSE 0 END) AS unnamed
   FROM entries WHERE ${LIVE_BY_SOURCE}`,
    [ownerId, source]
  );
  const names = await db.all(
    `SELECT DISTINCT page_name FROM entries
   WHERE ${LIVE_BY_SOURCE} AND page_name IS NOT NULL AND page_name != '' LIMIT 20`,
    [ownerId, source]
  );
  return {
    live_entries: Number(agg?.n ?? 0),
    cards: Number(agg?.pages ?? 0) + Number(agg?.unnamed ?? 0),
    page_names: (names.results ?? []).map((r) => r.page_name)
  };
}
async function livePageNamesBySource(db, ownerId, source) {
  const names = await db.all(
    `SELECT DISTINCT page_name FROM entries
   WHERE ${LIVE_BY_SOURCE} AND page_name IS NOT NULL AND page_name != ''`,
    [ownerId, source]
  );
  return (names.results ?? []).map((r) => r.page_name);
}
async function embeddedIdsBySource(db, ownerId, source) {
  const rows = await db.all(
    `SELECT id FROM entries WHERE ${LIVE_BY_SOURCE} AND is_embedded = 1`,
    [ownerId, source]
  );
  return (rows.results ?? []).map((r) => r.id);
}
async function deprecateEntriesBySource(db, ownerId, source) {
  const result = await db.run(
    `UPDATE entries
         SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.status', 'deprecated'),
             updated_at = unixepoch()
       WHERE ${LIVE_BY_SOURCE}`,
    [ownerId, source]
  );
  return result.meta?.changes ?? 0;
}
function escapeLikeLiteral(s) {
  return s.replace(/[\\%_]/g, (ch) => LIKE_ESCAPE + ch);
}
function chunkByBytes(s, maxBytes) {
  const out = [];
  let cur = "";
  for (const ch of s) {
    if (likeBytes(cur + ch) > maxBytes) {
      if (cur) out.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}
function buildContentLike(q) {
  if (likeBytes(q) <= MAX_LIKE_Q_BYTES) {
    return { conds: [CONTENT_LIKE], params: [likePattern(q)], split: false };
  }
  const terms = [];
  for (const word of q.split(/\s+/).filter(Boolean)) {
    for (const piece of chunkByBytes(word, MAX_LIKE_Q_BYTES)) {
      terms.push(piece);
      if (terms.length >= MAX_LIKE_TERMS) break;
    }
    if (terms.length >= MAX_LIKE_TERMS) break;
  }
  if (terms.length === 0) terms.push(chunkByBytes(q, MAX_LIKE_Q_BYTES)[0] ?? "");
  return {
    conds: terms.map(() => CONTENT_LIKE),
    params: terms.map(likePattern),
    split: true
  };
}
function splitRuns(q) {
  const runs = [];
  let cur = "";
  let curCjk = false;
  const flush = () => {
    if (cur) runs.push({ text: cur, cjk: curCjk });
    cur = "";
  };
  for (const ch of q) {
    const cjk = isCjkChar(ch);
    if (!cjk && !isWordChar(ch)) {
      flush();
      continue;
    }
    if (cur && cjk !== curCjk) flush();
    cur += ch;
    curCjk = cjk;
  }
  flush();
  return runs;
}
function contentBigrams(run) {
  const chars = [...run];
  const out = [];
  for (let i = 0; i + 1 < chars.length; i++) {
    if (CJK_STOP_CHARS.has(chars[i]) || CJK_STOP_CHARS.has(chars[i + 1])) continue;
    out.push(chars[i] + chars[i + 1]);
  }
  return out;
}
function tokenizeQuery(q) {
  const found = /* @__PURE__ */ new Map();
  const add2 = (t, w) => {
    for (const piece of chunkByBytes(t, MAX_LIKE_Q_BYTES)) {
      if (!piece) continue;
      found.set(piece, Math.max(found.get(piece) ?? 0, Math.min(w, MAX_TERM_WEIGHT)));
    }
  };
  const runs = splitRuns(q);
  const isQuestion = runs.length > 1;
  for (const run of runs) {
    if (!run.cjk) {
      const w = run.text.toLowerCase();
      if (w.length >= 2 && !ASCII_STOP_WORDS.has(w)) add2(run.text, run.text.length);
      continue;
    }
    const chars = [...run.text];
    if (chars.length >= 2 && chars.length <= 4) add2(run.text, chars.length);
    if (isQuestion || chars.length > 4) for (const bg of contentBigrams(run.text)) add2(bg, 2);
  }
  return [...found.entries()].map(([term, weight]) => ({ term, weight })).sort((a, b) => b.weight - a.weight || a.term.localeCompare(b.term)).slice(0, MAX_SEARCH_TERMS);
}
function buildSearchScore(q) {
  const trimmed = q.trim();
  const terms = tokenizeQuery(trimmed);
  if (terms.length === 0) {
    const m = buildContentLike(trimmed);
    return {
      scoreExpr: m.conds.map(() => `CASE WHEN ${CONTENT_LIKE} THEN 1 ELSE 0 END`).join(" + "),
      scoreParams: m.params,
      terms: [],
      legacyShape: true
    };
  }
  const parts = [];
  const params = [];
  for (const { term, weight } of terms) {
    parts.push(`CASE WHEN ${CONTENT_LIKE} THEN ${weight} ELSE 0 END`);
    params.push(likePattern(term));
  }
  const single = terms.length === 1 && terms[0].term === trimmed;
  if (!single && likeBytes(trimmed) <= MAX_LIKE_Q_BYTES) {
    const bonus = terms.reduce((s, t) => s + t.weight, 0);
    parts.push(`CASE WHEN ${CONTENT_LIKE} THEN ${bonus} ELSE 0 END`);
    params.push(likePattern(trimmed));
  }
  return { scoreExpr: parts.join(" + "), scoreParams: params, terms, legacyShape: single };
}
function applyRelativeCut(rows) {
  if (rows.length <= 1) return rows;
  const cut = rows[0].match_score * KEYWORD_RELATIVE_CUT;
  return rows.filter((r) => r.match_score >= cut);
}
function planResidualWindow(backfillCursor, cutoffRowid, cap, nowMs) {
  const nearLower = Math.max(backfillCursor, cutoffRowid - cap);
  const near = { lower: nearLower, upper: cutoffRowid };
  const sweepRangeSize = nearLower - backfillCursor;
  if (sweepRangeSize <= 0) return { near, sweep: null, totalSweepSlices: 0 };
  const numSlices = Math.ceil(sweepRangeSize / cap);
  const slot = Math.floor(nowMs / RESIDUAL_SWEEP_ROTATION_PERIOD_MS) % numSlices;
  const sweepLower = backfillCursor + slot * cap;
  const sweepUpper = Math.min(nearLower, sweepLower + cap);
  return { near, sweep: { lower: sweepLower, upper: sweepUpper }, totalSweepSlices: numSlices };
}
function isSearchCoverageComplete(q, backfillCursor, cutoffRowid, cap = RESIDUAL_SCAN_CAP, nowMs = Date.now()) {
  if (cutoffRowid <= backfillCursor) return true;
  if (!buildFtsCandidateMatch(q)) return true;
  const plan = planResidualWindow(backfillCursor, cutoffRowid, cap, nowMs);
  return plan.totalSweepSlices <= 1;
}
async function readFtsMigrationState(db) {
  try {
    const row = await db.first(`SELECT metadata_json FROM entries WHERE id = ?`, [FTS_MIGRATION_CUTOFF_ID]);
    if (!row?.metadata_json) return { cutoffRowid: Number.MAX_SAFE_INTEGER, backfillCursor: 0 };
    const parsed = JSON.parse(row.metadata_json);
    const cutoff = Number(parsed.cutoff_rowid);
    const cursor = Number(parsed.backfill_cursor);
    return {
      cutoffRowid: Number.isFinite(cutoff) ? cutoff : Number.MAX_SAFE_INTEGER,
      backfillCursor: Number.isFinite(cursor) && cursor >= 0 ? cursor : 0
    };
  } catch {
    return { cutoffRowid: Number.MAX_SAFE_INTEGER, backfillCursor: 0 };
  }
}
function escapeFtsPhrase(s) {
  return s.replace(/"/g, '""');
}
function windowsForRun(run) {
  const chars = [...run];
  const out = [];
  for (let i = 0; i + FTS_WINDOW <= chars.length; i++) out.push(chars.slice(i, i + FTS_WINDOW).join(""));
  return out;
}
function buildFtsCandidateMatch(q) {
  const trimmed = q.trim();
  if (!trimmed) return null;
  const seen = /* @__PURE__ */ new Set();
  outer: for (const run of splitRuns(trimmed)) {
    if (!run.cjk && [...run.text].length >= FTS_WINDOW && new TextEncoder().encode(run.text).length <= MAX_LIKE_Q_BYTES) {
      if (seen.size >= MAX_FTS_WINDOWS) break outer;
      seen.add(run.text);
      continue;
    }
    for (const w of windowsForRun(run.text)) {
      if (seen.size >= MAX_FTS_WINDOWS) break outer;
      seen.add(w);
    }
  }
  if (seen.size === 0) return null;
  return [...seen].map((w) => `"${escapeFtsPhrase(w)}"`).join(" OR ");
}
function buildFtsCandidateLayers(q) {
  const widest = buildFtsCandidateMatch(q);
  if (!widest) return [];
  const trimmed = q.trim();
  const layers = [];
  const runs = splitRuns(trimmed);
  const contentRuns = runs.filter((r) => [...r.text].length >= FTS_WINDOW && !(!r.cjk && ASCII_STOP_WORDS.has(r.text.toLowerCase())));
  if (runs.length > 1 && likeBytes(trimmed) <= MAX_LIKE_Q_BYTES && [...trimmed].length >= FTS_WINDOW) {
    layers.push(`"${escapeFtsPhrase(trimmed)}"`);
  }
  const distinct = [...new Set(contentRuns.map((r) => r.text.toLowerCase()))].slice(0, MAX_SEARCH_TERMS);
  if (distinct.length >= 2) {
    layers.push(distinct.map((t) => `"${escapeFtsPhrase(t)}"`).join(" AND "));
  }
  layers.push(widest);
  return layers;
}
function libraryPredicate(libraries) {
  const placeholders = libraries.map(() => "?").join(",");
  const allRealNames = libraries.every((l) => l !== "" && l !== UNLABELLED_LIBRARY);
  return allRealNames ? `${ENTRY_LIBRARY_EXPR} IN (${placeholders})` : `${ENTRY_LIBRARY} IN (${placeholders})`;
}
function isDeprecatedEntry(entry) {
  if (!entry.metadata_json) return false;
  try {
    const meta = JSON.parse(entry.metadata_json);
    return !!meta && meta.status === "deprecated";
  } catch {
    return false;
  }
}
async function searchEntries(db, q, owner_id, template, limit = 50, library, source, includeDeprecated = false, nowMs = Date.now()) {
  let tplId;
  if (template) {
    tplId = await templateIdByName(db, template);
    if (!tplId) return [];
  }
  const plan = buildSearchScore(q);
  const buildConds = (demoteOwnerIndex) => {
    const conds = [];
    const params = [];
    if (owner_id) {
      conds.push(demoteOwnerIndex ? "+owner_id = ?" : "owner_id = ?");
      params.push(owner_id);
    }
    if (tplId) {
      conds.push(belongsToSql());
      params.push(tplId);
    } else {
      conds.push(notStructureSql());
    }
    if (source) {
      conds.push("json_extract(metadata_json, '$.source') = ?");
      params.push(source);
    }
    if (library && library.length > 0) {
      conds.push(libraryPredicate(library));
      params.push(...library);
    }
    if (!includeDeprecated) {
      conds.push(NOT_DEPRECATED_PREDICATE);
    }
    conds.push(NOT_LIBRARY_MAP_CELL);
    return { conds, params };
  };
  const capped = Math.min(limit, 200);
  const stmt = (rangeCond, rangeParams, demoteOwnerIndex = false) => {
    const { conds, params } = buildConds(demoteOwnerIndex);
    const all = rangeCond ? [rangeCond, ...conds] : conds;
    const inner = all.length > 0 ? `WHERE ${all.join(" AND ")}` : "";
    const sqlText = `SELECT * FROM (
           SELECT *, (${plan.scoreExpr}) AS match_score FROM entries ${inner}
         ) WHERE match_score > 0
         ORDER BY match_score DESC, updated_at DESC
         LIMIT ?`;
    const bound = [...plan.scoreParams, ...rangeParams, ...params, capped];
    return { all: () => db.all(sqlText, bound) };
  };
  const ftsMatch = buildFtsCandidateMatch(q);
  if (!ftsMatch) {
    const res = owner_id ? await stmt("rowid IN (SELECT rowid FROM entries WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?) /* bounded-owner-window */", [owner_id, SHORT_QUERY_OWNER_CAP], true).all() : await stmt("rowid > (SELECT MAX(rowid) FROM entries) - ?", [SHORT_QUERY_SCAN_CAP], true).all();
    return withTemplates(db, applyRelativeCut(res.results ?? []));
  }
  const { cutoffRowid, backfillCursor } = await readFtsMigrationState(db);
  const layers = buildFtsCandidateLayers(q);
  const candidateRange = `rowid IN (${layers.map(() => "SELECT rowid FROM (SELECT rowid FROM entries_fts WHERE entries_fts MATCH ? LIMIT ?)").join(" UNION ")})`;
  const candidateParams = layers.flatMap((m) => [m, FTS_CANDIDATE_LIMIT]);
  const candidateRes = await stmt(candidateRange, candidateParams, true).all();
  const hits2 = candidateRes.results ?? [];
  if (cutoffRowid > backfillCursor) {
    const seen = new Set(hits2.map((e) => e.id));
    const mergeIn = (rows) => {
      for (const row of rows) if (!seen.has(row.id)) {
        seen.add(row.id);
        hits2.push(row);
      }
    };
    const { near, sweep } = planResidualWindow(backfillCursor, cutoffRowid, RESIDUAL_SCAN_CAP, nowMs);
    const nearRes = await stmt(`(rowid > ${Math.trunc(near.lower)} AND rowid <= ${Math.trunc(near.upper)})`, [], true).all();
    mergeIn(nearRes.results ?? []);
    if (sweep) {
      const sweepRes = await stmt(`(rowid > ${Math.trunc(sweep.lower)} AND rowid <= ${Math.trunc(sweep.upper)})`, [], true).all();
      mergeIn(sweepRes.results ?? []);
    }
    hits2.sort((a, b) => b.match_score - a.match_score || (b.updated_at ?? 0) - (a.updated_at ?? 0));
  }
  return withTemplates(db, applyRelativeCut(hits2.slice(0, capped)));
}
var IDENTITY_COLUMNS, UnscopedListError, LIVE_BY_SOURCE, MAX_LIKE_Q_BYTES, MAX_LIKE_TERMS, utf8Len, LIKE_ESCAPE, CONTENT_LIKE, likeBytes, likePattern, MAX_SEARCH_TERMS, MAX_TERM_WEIGHT, KEYWORD_RELATIVE_CUT, CJK_STOP_CHARS, ASCII_STOP_WORDS, isCjkChar, isWordChar, FTS_WINDOW, MAX_FTS_WINDOWS, FTS_CANDIDATE_LIMIT, SHORT_QUERY_SCAN_CAP, SHORT_QUERY_OWNER_CAP, RESIDUAL_SCAN_CAP, RESIDUAL_SWEEP_ROTATION_PERIOD_MS, FTS_MIGRATION_CUTOFF_ID, NOT_DEPRECATED_PREDICATE;
var init_entry_crud = __esm({
  "kbdb/src/actions/entry-crud.ts"() {
    "use strict";
    init_library_predicate();
    init_library_map_store();
    init_kind();
    init_record_crud();
    init_tree();
    init_kb_tree();
    IDENTITY_COLUMNS = "id, owner_id, page_name, created_at, updated_at, json_object('source_path', json_extract(metadata_json, '$.source_path'), 'source', json_extract(metadata_json, '$.source'), 'machine', json_extract(metadata_json, '$.machine'), 'card_hash', json_extract(metadata_json, '$.card_hash'), 'card_blocks', json_extract(metadata_json, '$.card_blocks'), 'library', json_extract(metadata_json, '$.library'), 'card_rels', json_extract(metadata_json, '$.card_rels')) AS metadata_json";
    UnscopedListError = class extends Error {
      constructor(filters) {
        super(
          `\u4E0D\u5E36 template \u53C8\u7528\u6C92\u6709\u7D22\u5F15\u7684\u5C6C\u6027\uFF08${filters.join("\u3001")}\uFF09\u7BE9\u9078\uFF0C\u6703\u628A\u6574\u500B\u5E33\u865F\u9010\u5217\u6383\u904E\u3002\u8ACB\u6539\u6210\u5176\u4E2D\u4E00\u7A2E\uFF1A\u2460\u52A0\u4E0A template\uFF08\u4F8B\u5982 template=block\u3001wiki_card\u3001workflow\uFF09\u2461\u52A0\u4E0A library\uFF08\u771F\u5BE6\u5EAB\u540D\uFF09\u3001page_name\u3001source \u6216 parent_id \u5176\u4E2D\u4E4B\u4E00\u2462\u8981\u5168\u5EAB\u95DC\u9375\u5B57\u641C\u5C0B\uFF0C\u6539\u7528 GET /entries/search?q=\u3002`
        );
        this.filters = filters;
        this.name = "UnscopedListError";
      }
      filters;
      code = "unscoped_filter";
    };
    LIVE_BY_SOURCE = `owner_id = ? AND src_id IS NULL AND json_extract(metadata_json, '$.source') = ? AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'`;
    MAX_LIKE_Q_BYTES = 48;
    MAX_LIKE_TERMS = 6;
    utf8Len = (s) => new TextEncoder().encode(s).length;
    LIKE_ESCAPE = "\\";
    CONTENT_LIKE = `content LIKE ? ESCAPE '${LIKE_ESCAPE}'`;
    likeBytes = (s) => utf8Len(escapeLikeLiteral(s));
    likePattern = (s) => `%${escapeLikeLiteral(s)}%`;
    MAX_SEARCH_TERMS = 6;
    MAX_TERM_WEIGHT = 8;
    KEYWORD_RELATIVE_CUT = 0.6;
    CJK_STOP_CHARS = new Set(
      "\u7684\u4E86\u662F\u5728\u6211\u4F60\u4ED6\u5979\u5B83\u5011\u9019\u90A3\u54EA\u8AB0\u55CE\u5462\u5427\u554A\u5440\u561B\u5594\u54E6\u4EC0\u9EBC\u600E\u4E4B\u4E4E\u800C\u4F46\u4E26\u537B\u5C31\u90FD\u4E5F\u5F88\u592A\u53EA\u9084\u53C8\u518D\u6BCF\u4E9B\u628A\u88AB\u8DDF\u8B93\u82E5".split("")
    );
    ASCII_STOP_WORDS = /* @__PURE__ */ new Set([
      "the",
      "a",
      "an",
      "and",
      "or",
      "of",
      "to",
      "in",
      "on",
      "at",
      "is",
      "are",
      "was",
      "were",
      "be",
      "do",
      "does",
      "did",
      "for",
      "it",
      "its",
      "this",
      "that",
      "these",
      "those",
      "with",
      "what",
      "how",
      "why",
      "when",
      "where",
      "who",
      "which",
      "can",
      "could",
      "should",
      "would",
      "my",
      "our",
      "your",
      "their",
      "me",
      "we",
      "you",
      "they"
    ]);
    isCjkChar = (ch) => /[぀-ヿ㐀-䶿一-鿿豈-﫿]/.test(ch);
    isWordChar = (ch) => /[A-Za-z0-9_.-]/.test(ch);
    FTS_WINDOW = 3;
    MAX_FTS_WINDOWS = 48;
    FTS_CANDIDATE_LIMIT = 5e3;
    SHORT_QUERY_SCAN_CAP = 1e4;
    SHORT_QUERY_OWNER_CAP = Math.floor(SHORT_QUERY_SCAN_CAP / 3);
    RESIDUAL_SCAN_CAP = 1e4;
    RESIDUAL_SWEEP_ROTATION_PERIOD_MS = 1e3;
    FTS_MIGRATION_CUTOFF_ID = "kbdb-fts-migration-cutoff";
    NOT_DEPRECATED_PREDICATE = "(json_extract(metadata_json, '$.status') IS NULL OR json_extract(metadata_json, '$.status') != 'deprecated')";
  }
});

// kbdb/src/storage/port.ts
function isSqlPort(x) {
  return typeof x === "object" && x !== null && x[SQL_PORT] === true;
}
var SQL_PORT;
var init_port = __esm({
  "kbdb/src/storage/port.ts"() {
    "use strict";
    SQL_PORT = /* @__PURE__ */ Symbol.for("arcrun.kbdb.SqlPort");
  }
});

// kbdb/src/actions/maintenance-quota.ts
var maintenance_quota_exports = {};
__export(maintenance_quota_exports, {
  DEFAULT_FTS_BACKFILL_RESERVE: () => DEFAULT_FTS_BACKFILL_RESERVE,
  DEFAULT_FTS_BUILD_DAILY_WRITE_LIMIT: () => DEFAULT_FTS_BUILD_DAILY_WRITE_LIMIT,
  DEFAULT_INSTANCE_DAILY_WRITE_LIMIT: () => DEFAULT_INSTANCE_DAILY_WRITE_LIMIT,
  DEFAULT_MAINTENANCE_DAILY_WRITE_LIMIT: () => DEFAULT_MAINTENANCE_DAILY_WRITE_LIMIT,
  WRITE_BUDGET_QUOTA_MARKER: () => WRITE_BUDGET_QUOTA_MARKER,
  addEntryWriteUsage: () => addEntryWriteUsage,
  addMaintenanceUsage: () => addMaintenanceUsage,
  entryWriteBudgetToday: () => entryWriteBudgetToday,
  ftsBackfillReserve: () => ftsBackfillReserve,
  ftsBuildBudgetToday: () => ftsBuildBudgetToday,
  ftsBuildDailyLimit: () => ftsBuildDailyLimit,
  getEntryWriteUsageToday: () => getEntryWriteUsageToday,
  getMaintenanceUsageToday: () => getMaintenanceUsageToday,
  instanceDailyWriteLimit: () => instanceDailyWriteLimit,
  isSystemAssetOwner: () => isSystemAssetOwner,
  maintenanceBudgetToday: () => maintenanceBudgetToday,
  maintenanceDailyLimit: () => maintenanceDailyLimit,
  withWriteTally: () => withWriteTally,
  writeBudgetExhaustedBody: () => writeBudgetExhaustedBody
});
function maintenanceDailyLimit(env) {
  const raw2 = env.KBDB_MAINTENANCE_DAILY_WRITE_LIMIT;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_MAINTENANCE_DAILY_WRITE_LIMIT;
}
function ftsBuildDailyLimit(env) {
  const raw2 = env.KBDB_FTS_BUILD_DAILY_WRITE_LIMIT;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_FTS_BUILD_DAILY_WRITE_LIMIT;
}
function utcDay() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function maintenanceUsageId() {
  return `kbdb-maintenance-usage:${utcDay()}`;
}
async function getMaintenanceUsageToday(db) {
  const row = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [maintenanceUsageId()]);
  if (!row) return 0;
  try {
    const parsed = row.metadata_json ? JSON.parse(row.metadata_json) : {};
    return Number(parsed.writes) || 0;
  } catch {
    return 0;
  }
}
async function addMaintenanceUsage(db, by) {
  if (by <= 0) return;
  const id = maintenanceUsageId();
  const existing = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [id]);
  let prev = 0;
  if (existing) {
    try {
      const parsed = existing.metadata_json ? JSON.parse(existing.metadata_json) : {};
      prev = Number(parsed.writes) || 0;
    } catch {
      prev = 0;
    }
    await db.run("UPDATE entries SET metadata_json = ?, updated_at = unixepoch() WHERE id = ?", [JSON.stringify({ day: utcDay(), writes: prev + by }), id]);
  } else {
    await createEntry(db, { id, template: "kbdb_maintenance_usage", metadata_json: JSON.stringify({ day: utcDay(), writes: by }) });
  }
}
async function maintenanceBudgetToday(env, db) {
  return budgetAgainst(maintenanceDailyLimit(env), db);
}
async function ftsBuildBudgetToday(env, db) {
  return budgetAgainst(ftsBuildDailyLimit(env), db);
}
async function budgetAgainst(limit, db) {
  let used = 0;
  try {
    used = await getMaintenanceUsageToday(db);
  } catch {
    used = 0;
  }
  return { limit, used, remaining: Math.max(0, limit - used) };
}
function instanceDailyWriteLimit(env) {
  const raw2 = env.KBDB_INSTANCE_DAILY_WRITE_LIMIT;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_INSTANCE_DAILY_WRITE_LIMIT;
}
function ftsBackfillReserve(env) {
  const raw2 = env.KBDB_FTS_BACKFILL_RESERVE;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 >= 0 ? n2 : DEFAULT_FTS_BACKFILL_RESERVE;
}
function isSystemAssetOwner(ownerId) {
  if (ownerId === null || ownerId === void 0 || ownerId === "") return true;
  return ownerId.endsWith("::assets") || ownerId.endsWith("::runs") || ownerId.endsWith("::portal");
}
function entryWriteUsageId() {
  return `kbdb-entry-write-usage:${utcDay()}`;
}
async function getEntryWriteUsageToday(db) {
  const row = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [entryWriteUsageId()]);
  if (!row) return 0;
  try {
    const parsed = row.metadata_json ? JSON.parse(row.metadata_json) : {};
    return Number(parsed.writes) || 0;
  } catch {
    return 0;
  }
}
async function addEntryWriteUsage(db, by) {
  if (by <= 0) return;
  const id = entryWriteUsageId();
  const existing = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [id]);
  let prev = 0;
  if (existing) {
    try {
      const parsed = existing.metadata_json ? JSON.parse(existing.metadata_json) : {};
      prev = Number(parsed.writes) || 0;
    } catch {
      prev = 0;
    }
    await db.run("UPDATE entries SET metadata_json = ?, updated_at = unixepoch() WHERE id = ?", [JSON.stringify({ day: utcDay(), writes: prev + by }), id]);
  } else {
    await createEntry(db, { id, template: "kbdb_entry_write_usage", metadata_json: JSON.stringify({ day: utcDay(), writes: by }) });
  }
}
async function entryWriteBudgetToday(env, db, paid = false) {
  const brakeP = brakeEnabled(db).then((on) => !on, () => false);
  const usageP = getEntryWriteUsageToday(db).catch(() => 0);
  const ftsP = paid ? null : readFtsMigrationState(db).then((st) => st.cutoffRowid === 0, () => false);
  const [disabled, used] = await Promise.all([brakeP, usageP]);
  if (disabled || paid) {
    ftsP?.catch(() => void 0);
    return { limit: instanceDailyWriteLimit(env), used, remaining: Number.MAX_SAFE_INTEGER };
  }
  const ftsDone = await ftsP;
  const reserve = ftsDone ? 0 : ftsBackfillReserve(env);
  const limit = Math.max(0, instanceDailyWriteLimit(env) - reserve);
  return { limit, used, remaining: Math.max(0, limit - used) };
}
function writeBudgetExhaustedBody(budget) {
  return {
    success: false,
    error: "daily_write_budget_reserved_for_indexing",
    message: WRITE_BUDGET_QUOTA_MARKER,
    capability_hint: "\u4ECA\u5929\u7684\u5BEB\u5165\u984D\u5EA6\u5DF2\u7D93\u7528\u5B8C\uFF08\u5176\u4E2D\u4E00\u90E8\u5206\u56FA\u5B9A\u7559\u7D66\u77E5\u8B58\u5EAB\u7684\u7D22\u5F15\u7DAD\u8B77\uFF0C\u78BA\u4FDD\u641C\u5C0B\u7D50\u679C\u4E0D\u6703\u56E0\u70BA\u7D22\u5F15\u8DDF\u4E0D\u4E0A\u800C\u6F0F\u6389\u6771\u897F\uFF09\u3002\u8ACB\u7A0D\u5F8C\u518D\u8A66\uFF0C\u984D\u5EA6\u6703\u5728 UTC \u5348\u591C\u91CD\u7F6E\uFF1B\u525B\u525B\u7684\u5167\u5BB9\u9084\u6C92\u9001\u51FA\uFF0C\u91CD\u8A66\u524D\u4E0D\u6703\u91CD\u8907\u9001\u51FA\u5169\u6B21\u3002",
    admin_hint: `instance entry-write budget exhausted\uFF08today's normal-write usage ${budget.used}/${budget.limit}\uFF0Creserved for FTS backfill\uFF1A\u898B KBDB_FTS_BACKFILL_RESERVE\uFF09\u3002\u7B49 UTC \u65E5\u5207\u91CD\u7F6E\uFF0C\u6216\u8ABF\u9AD8 KBDB_INSTANCE_DAILY_WRITE_LIMIT\uFF0F\u8ABF\u4F4E KBDB_FTS_BACKFILL_RESERVE\uFF08\u82E5\u5224\u65B7\u9019\u500B\u5BE6\u4F8B\u771F\u7684\u9700\u8981\u66F4\u5BEC\u9B06\uFF09\u3002`
  };
}
function withWriteTally(db, tally) {
  const port = {
    [SQL_PORT]: true,
    info: db.info,
    async all(sql, params) {
      const r = await db.all(sql, params);
      tally.rowsWritten += Number(r.meta?.rows_written ?? 0);
      return r;
    },
    first: (sql, params) => db.first(sql, params),
    async run(sql, params) {
      const r = await db.run(sql, params);
      tally.rowsWritten += Number(r.meta?.rows_written ?? 0);
      return r;
    },
    async batch(stmts) {
      const r = await db.batch(stmts);
      for (const x of r) tally.rowsWritten += Number(x.meta?.rows_written ?? 0);
      return r;
    }
  };
  return port;
}
var DEFAULT_MAINTENANCE_DAILY_WRITE_LIMIT, DEFAULT_FTS_BUILD_DAILY_WRITE_LIMIT, DEFAULT_INSTANCE_DAILY_WRITE_LIMIT, DEFAULT_FTS_BACKFILL_RESERVE, WRITE_BUDGET_QUOTA_MARKER;
var init_maintenance_quota = __esm({
  "kbdb/src/actions/maintenance-quota.ts"() {
    "use strict";
    init_brake_settings();
    init_entry_crud();
    init_port();
    DEFAULT_MAINTENANCE_DAILY_WRITE_LIMIT = 2e4;
    DEFAULT_FTS_BUILD_DAILY_WRITE_LIMIT = 1e5;
    DEFAULT_INSTANCE_DAILY_WRITE_LIMIT = 1e5;
    DEFAULT_FTS_BACKFILL_RESERVE = 10500;
    WRITE_BUDGET_QUOTA_MARKER = "KBDB has reserved part of today's D1 free tier daily row write limit for search-index maintenance; normal writes are capped early so indexing keeps making real progress. This is not a transient error \u2014 please wait for tomorrow's reset (00:00 UTC) before retrying normal writes.";
  }
});

// kbdb/src/storage/gate.ts
function constraintSatisfies(have, want) {
  return have === want;
}
function isCrossRequestError(e) {
  return /request that has since ended|can never settle|cross.?request/i.test(e instanceof Error ? e.message : String(e));
}
function clone(v) {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
}
function isAccountingWrite(method, path) {
  return method.toUpperCase() === "POST" && (path === "/recipe-stats/record" || path === "/execution-log/record" || path === "/accounting/flush");
}
function isWideReadCaller(caller) {
  if (!caller) return false;
  const c = caller.startsWith("cypher-kbdb-proxy/") ? caller.slice("cypher-kbdb-proxy/".length) : caller;
  return WIDE_READ_CALLER_ROUTES.includes(c);
}
function isReadRequest(method, path) {
  const m = method.toUpperCase();
  return m === "GET" || m === "HEAD" || m === "POST" && /\/(batch-get|search|query)$/.test(path);
}
function priorityFor(method, path, header, caller) {
  if (header?.trim().toLowerCase() === "background") return "background";
  if (header?.trim().toLowerCase() === "interactive") return "interactive";
  if (isWideReadCaller(caller) && isReadRequest(method, path)) return "background";
  return BACKGROUND_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`)) ? "background" : "interactive";
}
var GATE_MAX_ACTIVE, GATE_MAX_BACKGROUND, GATE_MAX_WAIT_MS, GATE_SLOT_LEASE_MS, GateTimeoutError, FrontGate, sharedGate, READ_CACHE_TTL_MS, InFlightReads, sharedReads, PRIORITY_HEADER, BACKGROUND_PREFIXES, ACCOUNTING_GATE_WAIT_MS, WIDE_READ_CALLER_ROUTES, WIDE_READ_GATE_WAIT_MS;
var init_gate = __esm({
  "kbdb/src/storage/gate.ts"() {
    "use strict";
    GATE_MAX_ACTIVE = 4;
    GATE_MAX_BACKGROUND = 1;
    GATE_MAX_WAIT_MS = 8e3;
    GATE_SLOT_LEASE_MS = 2e4;
    GateTimeoutError = class extends Error {
      constructor(waitedMs) {
        super(`kbdb front-door queue timed out after ${waitedMs}ms\uFF08\u77E5\u8B58\u5EAB\u6B63\u9580\u6392\u968A\u592A\u4E45\uFF09`);
        this.name = "GateTimeoutError";
      }
    };
    FrontGate = class {
      active = 0;
      activeBackground = 0;
      /** 每個呼叫端目前佔著幾個名額（#670 第六輪：公平分配）。 */
      activeBy = /* @__PURE__ */ new Map();
      /** 量測用：因為某個呼叫端佔太多名額而讓位給別人的次數。 */
      yielded = 0;
      interactiveQ = [];
      backgroundQ = [];
      maxActive;
      maxBackground;
      maxWaitMs;
      slotLeaseMs;
      slots = /* @__PURE__ */ new Set();
      /** 量測用：租約到期被收回的名額數（>0＝有請求拿了名額卻沒回來放，見 GATE_SLOT_LEASE_MS）。 */
      leaseExpired = 0;
      /** 量測用：累計有幾句在閘內等過、最長等了多久（毫秒）。 */
      queued = 0;
      maxQueuedMs = 0;
      timedOut = 0;
      /** 量測用：D1 回過載、閘因此暫時縮小名額的次數（#670 第四輪）。 */
      penalized = 0;
      penaltyUntil = 0;
      constructor(o = {}) {
        this.maxActive = Math.max(1, o.maxActive ?? GATE_MAX_ACTIVE);
        this.maxBackground = Math.max(1, Math.min(this.maxActive, o.maxBackground ?? GATE_MAX_BACKGROUND));
        this.maxWaitMs = o.maxWaitMs ?? GATE_MAX_WAIT_MS;
        this.slotLeaseMs = o.slotLeaseMs ?? GATE_SLOT_LEASE_MS;
      }
      get inFlight() {
        return this.active;
      }
      get waiting() {
        return this.interactiveQ.length + this.backgroundQ.length;
      }
      /**
       * 唯讀快照（Arcrun#873 派工 B）：此刻誰佔著名額、誰在排隊（依呼叫端名字計數，null 記成 'unknown'）。
       * 只拿來在 503 的 [kbdb busy] 日誌裡點名「當時占住的是誰」——純記憶體讀，不查 D1、不改任何排隊或合併行為。
       * 只回前 8 名，免得日誌行過長。
       */
      occupancy() {
        const top = (m) => Object.fromEntries([...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8));
        const wait = /* @__PURE__ */ new Map();
        for (const w of [...this.interactiveQ, ...this.backgroundQ]) {
          const k = w.caller ?? "unknown";
          wait.set(k, (wait.get(k) ?? 0) + 1);
        }
        return { active: top(this.activeBy), waiting: top(wait) };
      }
      /**
       * D1 剛回過載：這個 isolate 暫時把同時送進 D1 的名額減半（至少 1）持續 ms 毫秒，讓 D1 喘氣，
       * 多出來的讀留在閘內排隊而不是一起衝進去再被擋（#670 第四輪；跟排隊閘共用同一套機制，不另長佇列）。
       */
      penalize(ms) {
        this.penalized++;
        this.penaltyUntil = Math.max(this.penaltyUntil, Date.now() + ms);
      }
      get effectiveMax() {
        return Date.now() < this.penaltyUntil ? Math.max(1, Math.floor(this.maxActive / 2)) : this.maxActive;
      }
      canRun(p) {
        if (this.active >= this.effectiveMax) return false;
        return p === "interactive" || this.activeBackground < this.maxBackground;
      }
      start(p, caller = null) {
        this.active++;
        if (p === "background") this.activeBackground++;
        if (caller !== null) this.activeBy.set(caller, (this.activeBy.get(caller) ?? 0) + 1);
        const slot = { priority: p, caller, at: Date.now(), released: false };
        this.slots.add(slot);
        return slot;
      }
      /** 放掉一個名額（只生效一次；正常放與租約收回走同一條，所以不會重複扣）。 */
      finish(slot, expired = false) {
        if (slot.released) return;
        slot.released = true;
        this.slots.delete(slot);
        if (expired) this.leaseExpired++;
        this.active--;
        if (slot.priority === "background") this.activeBackground--;
        if (slot.caller !== null) {
          const n2 = (this.activeBy.get(slot.caller) ?? 1) - 1;
          if (n2 <= 0) this.activeBy.delete(slot.caller);
          else this.activeBy.set(slot.caller, n2);
        }
      }
      /** 收回過期的名額（租約）。回有沒有收回任何一個。 */
      sweep(now = Date.now()) {
        let any = false;
        for (const slot of [...this.slots]) {
          if (now - slot.at >= this.slotLeaseMs) {
            this.finish(slot, true);
            any = true;
          }
        }
        if (any) this.pump();
        return any;
      }
      /**
       * 公平分配（#670 第六輪）：同一個呼叫端同時佔的名額上限＝名額的一半（至少 1）。
       * 只在「有別的呼叫端在排隊」時才讓位——沒有別人在等就照舊全速（不浪費名額）。
       * 所以一個批量讀的來源（例如巡警一口氣展開上百條讀）再怎麼多，排在它後面的別人，下一個空位就輪得到。
       */
      get perCallerMax() {
        return Math.max(1, Math.floor(this.effectiveMax / 2));
      }
      pickFrom(q) {
        if (q.length === 0) return -1;
        const head = q[0];
        if (head.caller === null || (this.activeBy.get(head.caller) ?? 0) < this.perCallerMax) return 0;
        for (let i = 1; i < q.length; i++) {
          const c = q[i].caller;
          if (c === null || c !== head.caller && (this.activeBy.get(c) ?? 0) < this.perCallerMax) {
            this.yielded++;
            return i;
          }
        }
        return 0;
      }
      /** 空出位置就依序放行：先人按的，再背景（背景受自己的上限限制）；同一優先序內，佔太多名額的來源讓位給別的來源。 */
      pump() {
        for (; ; ) {
          let w;
          if (this.interactiveQ.length && this.canRun("interactive")) {
            const i = this.pickFrom(this.interactiveQ);
            w = this.interactiveQ.splice(i, 1)[0];
          } else if (this.backgroundQ.length && this.canRun("background")) {
            const i = this.pickFrom(this.backgroundQ);
            w = this.backgroundQ.splice(i, 1)[0];
          }
          if (!w) return;
          if (w.timer !== null) clearTimeout(w.timer);
          w.grant(this.start(w.priority, w.caller));
        }
      }
      /** 取得一個名額（等到有位置，或等太久丟 GateTimeoutError）。回傳放掉名額的函式，只會生效一次。 */
      acquire(priority, maxWaitMs, caller) {
        const who = caller ?? null;
        this.sweep();
        const releaseOf = (slot) => () => {
          this.finish(slot);
          this.pump();
        };
        if (this.waiting === 0 && this.canRun(priority)) {
          return Promise.resolve(releaseOf(this.start(priority, who)));
        }
        this.queued++;
        const t0 = Date.now();
        return new Promise((resolve, reject) => {
          const q = priority === "interactive" ? this.interactiveQ : this.backgroundQ;
          const w = {
            priority,
            caller: who,
            grant: (slot) => {
              this.maxQueuedMs = Math.max(this.maxQueuedMs, Date.now() - t0);
              resolve(releaseOf(slot));
            },
            reject,
            timer: null
          };
          w.timer = setTimeout(() => {
            this.sweep();
            const i = q.indexOf(w);
            if (i < 0) return;
            q.splice(i, 1);
            this.timedOut++;
            this.maxQueuedMs = Math.max(this.maxQueuedMs, Date.now() - t0);
            reject(new GateTimeoutError(Date.now() - t0));
          }, maxWaitMs ?? this.maxWaitMs);
          q.push(w);
          this.pump();
        });
      }
      /** 排進閘、跑 fn、放掉名額。 */
      async run(priority, fn, onWait, maxWaitMs, caller) {
        const t0 = Date.now();
        const queuedBefore = this.queued;
        let release;
        try {
          release = await this.acquire(priority, maxWaitMs, caller);
        } catch (e) {
          onWait?.(Date.now() - t0, true);
          throw e;
        }
        onWait?.(Date.now() - t0, this.queued > queuedBefore);
        try {
          return await fn();
        } finally {
          release();
        }
      }
    };
    sharedGate = new FrontGate();
    READ_CACHE_TTL_MS = 0;
    InFlightReads = class {
      m = /* @__PURE__ */ new Map();
      hits = 0;
      /** Kept for diagnostics; completed answer cache is intentionally disabled. */
      cacheHits = 0;
      crossRequestRetries = 0;
      /** Legacy setting retained so operators can inspect it; never retains answers. */
      ttlMs = READ_CACHE_TTL_MS;
      /** Writes invalidate the current in-flight lookup; late reads cannot reinsert. */
      invalidate() {
        this.m.clear();
      }
      drop(key, e) {
        if (this.m.get(key) === e) this.m.delete(key);
      }
      async share(key, fn, want, hooks = {}) {
        if (key === null) return fn();
        const hit = this.m.get(key);
        if (hit && constraintSatisfies(hit.c, want)) {
          this.hits++;
          try {
            const v = clone(await hit.p);
            hooks.onHit?.("coalesced");
            return hooks.asHit ? hooks.asHit(v) : v;
          } catch (e2) {
            if (!isCrossRequestError(e2)) throw e2;
            this.drop(key, hit);
            this.crossRequestRetries++;
            return fn();
          }
        }
        const p = fn();
        const e = { c: want, p };
        this.m.set(key, e);
        const drop = () => this.drop(key, e);
        p.then(drop, drop);
        return p;
      }
    };
    sharedReads = new InFlightReads();
    PRIORITY_HEADER = "X-Arcrun-Priority";
    BACKGROUND_PREFIXES = [
      "/maintenance",
      "/embed",
      "/usage-brakes",
      "/map/recompute",
      "/graph/canonicalize-entities",
      "/execution-log/cleanup",
      "/entries/fts-backfill",
      "/entries/backfill-library",
      "/records/field-index",
      // 第十一輪（#670）：引擎每跑完一條工作流就 fire-and-forget 回寫的記帳——recipe 星數（每個用到的 recipe 一筆）與執行紀錄。
      // stage 實量（一天）：recipe-stats 11,034 次寫入、正門累計排隊 1,593 秒（全來源最高），而它們以前是「人按的」車道，
      // 與人按的留言／畫面讀取同級搶名額——重壓時使用者的讀被記帳擠到 8 秒逾時回 503。記帳沒有人在等，走背景車道（同時最多 1 句、人按的插前面）。
      "/recipe-stats/record",
      "/execution-log/record",
      // #873：記帳批次的那一趟合併寫（寫入緩衝 DO 的鬧鐘送來），一樣是背景。
      "/accounting/flush"
    ];
    ACCOUNTING_GATE_WAIT_MS = 25e3;
    WIDE_READ_CALLER_ROUTES = ["workflow:ahub__board", "workflow:ahub__issue_search"];
    WIDE_READ_GATE_WAIT_MS = 2e4;
  }
});

// kbdb/src/storage/d1.ts
function metaOf(m) {
  return m ?? {};
}
function isReadSql(sql) {
  return READ_SQL.test(sql);
}
async function withReadRetry(fn, o) {
  const timeoutMs = o.timeoutMs ?? D1_READ_TIMEOUT_MS;
  const attempts = Math.max(1, o.attempts ?? D1_READ_ATTEMPTS);
  const backoff = o.backoffMs ?? D1_RETRY_BACKOFF_MS;
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const budget = o.budgetMs;
  const started = Date.now();
  let last;
  const cap = budget !== void 0 ? Math.max(attempts, D1_FRONT_READ_MAX_ATTEMPTS) : attempts;
  for (let i = 0; i < cap; i++) {
    let timer;
    try {
      const timeout = new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error(`D1 query timed out after ${timeoutMs}ms`)), timeoutMs);
      });
      return await Promise.race([fn(), timeout]);
    } catch (e) {
      last = e;
      if (e instanceof GateTimeoutError) throw e;
      if (!isTransientD1Error(e)) throw e;
      o.onTransient?.(e);
      if (i === cap - 1) throw e;
      if (budget === void 0) {
        await sleep(backoff * (i + 1) + Math.floor(Math.random() * backoff));
      } else {
        const wait = Math.min(2e3, backoff * 2 ** i) + Math.floor(Math.random() * backoff);
        if (Date.now() - started + wait >= budget) throw e;
        await sleep(wait);
      }
    } finally {
      if (timer !== void 0) clearTimeout(timer);
    }
  }
  throw last;
}
function readScopeId(o) {
  let id = readScopes.get(o);
  if (id === void 0) {
    id = ++readScopeSeq;
    readScopes.set(o, id);
  }
  return id;
}
function scopedReadKey(front, raw2, kind, stmts) {
  if (!front?.consistency || typeof raw2 !== "object" || raw2 === null || typeof raw2.getBookmark === "function") return null;
  const safe = (v) => v === null || typeof v === "string" || typeof v === "boolean" || typeof v === "number" && Number.isFinite(v) && !Object.is(v, -0);
  if (!stmts.every((s) => Array.from(s.params ?? []).every(safe))) return null;
  return JSON.stringify([readScopeId(front), readScopeId(raw2), front.consistency, kind, stmts.map((s) => [s.sql, s.params ?? []])]);
}
function d1Port(d1, retry = {}, front) {
  if (isSqlPort(d1)) return d1;
  const raw2 = d1;
  const stmt = (sql, params = []) => {
    const s = raw2.prepare(sql);
    return params.length === 0 && typeof s.bind !== "function" ? s : s.bind(...params);
  };
  const gated = (fn, sqls = []) => {
    if (!front) return fn;
    const priority = front.priority === "interactive" && sqls.some(isKnownScan) ? "background" : front.priority;
    const onWait = front.stats ? (ms, queued) => {
      front.stats.waitMs += ms;
      if (queued) front.stats.queued++;
    } : void 0;
    return () => front.gate.run(priority, fn, onWait, front.maxWaitMs, front.caller);
  };
  const readRetry = front ? { attempts: D1_FRONT_READ_ATTEMPTS, budgetMs: D1_FRONT_READ_BUDGET_MS, onTransient: () => front.gate.penalize(D1_OVERLOAD_PENALTY_MS), ...retry } : retry;
  const noteWrite = () => {
    if (front) front.reads.invalidate();
  };
  const shareHooks = (withMeta) => ({
    onHit: front?.stats ? () => {
      front.stats.readHits = (front.stats.readHits ?? 0) + 1;
    } : void 0,
    ...withMeta ? { asHit: (v) => zeroMeta(v) } : {}
  });
  const port = {
    [SQL_PORT]: true,
    info: D1_INFO,
    async all(sql, params) {
      const run = gated(() => stmt(sql, params).all(), [sql]);
      if (!isReadSql(sql)) {
        noteWrite();
        try {
          const r = await run();
          return { results: r.results ?? [], meta: metaOf(r.meta) };
        } finally {
          noteWrite();
        }
      }
      const go = async () => {
        const r = await withReadRetry(run, readRetry);
        return { results: r.results ?? [], meta: metaOf(r.meta) };
      };
      return front ? front.reads.share(scopedReadKey(front, raw2, "all", [{ sql, params }]), go, void 0, shareHooks(true)) : go();
    },
    first(sql, params) {
      const run = gated(() => stmt(sql, params).first(), [sql]);
      if (!isReadSql(sql)) {
        noteWrite();
        return run().finally(noteWrite);
      }
      const go = () => withReadRetry(run, readRetry);
      return front ? front.reads.share(scopedReadKey(front, raw2, "first", [{ sql, params }]), go, void 0, shareHooks(false)) : go();
    },
    async run(sql, params) {
      noteWrite();
      try {
        const r = await gated(() => stmt(sql, params).run(), [sql])();
        return { meta: metaOf(r.meta) };
      } finally {
        noteWrite();
      }
    },
    async batch(stmts) {
      const run = gated(() => raw2.batch(stmts.map((s) => stmt(s.sql, s.params))), stmts.map((x) => x.sql));
      const allReads = stmts.length > 0 && stmts.every((s) => isReadSql(s.sql));
      if (!allReads) noteWrite();
      const go = async () => {
        const out = allReads ? await withReadRetry(run, readRetry) : await run();
        return out.map((r) => ({ results: r.results ?? [], meta: metaOf(r.meta) }));
      };
      if (!front || !allReads) return go().finally(() => {
        if (!allReads) noteWrite();
      });
      return front.reads.share(scopedReadKey(front, raw2, "batch", stmts), go, void 0, shareHooks(true));
    }
  };
  return port;
}
function zeroMeta(v) {
  const z = (r) => {
    if (r && typeof r === "object" && "meta" in r) {
      const m = r.meta ?? {};
      return { ...r, meta: { ...m, rows_read: 0, rows_written: 0 } };
    }
    return r;
  };
  return Array.isArray(v) ? v.map(z) : z(v);
}
function dbOf(env) {
  if (env.__kbdbDb) return env.__kbdbDb;
  if (env.KBDB_STORAGE && env.KBDB_STORAGE !== "d1") {
    throw new Error(
      `KBDB_STORAGE=${env.KBDB_STORAGE} \u4F46\u6C92\u6709\u5E95\u5EA7\u88AB\u639B\u4E0A\uFF1ASQLite \u6A94\u5E95\u5EA7\u53EA\u5728 Node \u4E3B\u6A5F\u6A21\u5F0F\u4E0B\u53EF\u7528\uFF08kbdb/src/node/server.ts\uFF09\uFF1BCloudflare Workers \u8ACB\u7528 KBDB_STORAGE=d1\uFF08\u9810\u8A2D\uFF09\u3002`
    );
  }
  if (!env.DB) throw new Error("KBDB_STORAGE=d1 \u4F46\u6C92\u6709 DB \u7D81\u5B9A\uFF1A\u8ACB\u5728 wrangler.toml \u7D81\u5B9A D1\uFF0C\u6216\u6539\u7528 Node \u4E3B\u6A5F\u6A21\u5F0F\u7684 SQLite \u6A94\u5E95\u5EA7\u3002");
  const f = env.__kbdbFront;
  const front = f ? { gate: sharedGate, reads: sharedReads, priority: f.priority, consistency: f.consistency, stats: f.stats, maxWaitMs: f.maxWaitMs, caller: f.caller } : void 0;
  const key = env.DB;
  if (typeof key !== "object" || key === null) return d1Port(env.DB, {}, front);
  if (front) return d1Port(env.DB, {}, front);
  let p = cache.get(key);
  if (!p) {
    p = d1Port(env.DB);
    cache.set(key, p);
  }
  return p;
}
function execLogDbOf(env) {
  if (env.__kbdbExecLogDb) return env.__kbdbExecLogDb;
  if (!env.EXEC_LOG_DB) {
    throw new Error(
      "\u6C92\u6709 EXEC_LOG_DB \u7D81\u5B9A\uFF1A\u57F7\u884C\u7D00\u9304\u4F4F\u5728\u5C08\u5C6C\u7684\u5EAB\uFF08inkstone/Arcrun#222\uFF09\uFF0C\u8ACB\u5728 wrangler.toml \u7D81\u5B9A EXEC_LOG_DB\uFF08acr update\uFF0F\u5B89\u88DD\u5668\u6703\u81EA\u52D5\u5EFA\u7ACB\uFF09\uFF0CNode \u4E3B\u6A5F\u6A21\u5F0F\u8ACB\u8B93 host \u639B\u4E0A __kbdbExecLogDb\u3002"
    );
  }
  const key = env.EXEC_LOG_DB;
  if (typeof key !== "object" || key === null) return d1Port(env.EXEC_LOG_DB);
  let p = cache.get(key);
  if (!p) {
    p = d1Port(env.EXEC_LOG_DB);
    cache.set(key, p);
  }
  return p;
}
var D1_INFO, D1_READ_TIMEOUT_MS, D1_READ_ATTEMPTS, D1_RETRY_BACKOFF_MS, READ_SQL, D1_FRONT_READ_ATTEMPTS, D1_FRONT_READ_BUDGET_MS, D1_FRONT_READ_MAX_ATTEMPTS, D1_OVERLOAD_PENALTY_MS, readScopes, readScopeSeq, cache;
var init_d1 = __esm({
  "kbdb/src/storage/d1.ts"() {
    "use strict";
    init_transient_error();
    init_port();
    init_front_stats();
    init_gate();
    D1_INFO = { driver: "d1", billing: "metered", atomic_accounting_batch: true };
    D1_READ_TIMEOUT_MS = 1e4;
    D1_READ_ATTEMPTS = 2;
    D1_RETRY_BACKOFF_MS = 150;
    READ_SQL = /^\s*select\b/i;
    D1_FRONT_READ_ATTEMPTS = 4;
    D1_FRONT_READ_BUDGET_MS = 12e3;
    D1_FRONT_READ_MAX_ATTEMPTS = 10;
    D1_OVERLOAD_PENALTY_MS = 3e3;
    readScopes = /* @__PURE__ */ new WeakMap();
    readScopeSeq = 0;
    cache = /* @__PURE__ */ new WeakMap();
  }
});

// kbdb/src/actions/field-index.ts
function isMissingTable(err) {
  return /no such table:\s*field_value_index/i.test(String(err?.message ?? err));
}
async function fieldIndexReady(db, relIds) {
  if (relIds.length === 0) return false;
  try {
    const ph = relIds.map(() => "?").join(",");
    const rows = await db.all(
      `SELECT rel_id FROM field_value_index_spec WHERE rel_id IN (${ph}) AND state = 'ready'`,
      [...relIds]
    );
    return new Set((rows.results ?? []).map((r) => r.rel_id)).size === new Set(relIds).size;
  } catch (err) {
    if (isMissingTable(err)) return false;
    throw err;
  }
}
async function fieldIndexRecordIds(db, relIds, value, owner, limit) {
  const seen = /* @__PURE__ */ new Set();
  const rows = [];
  for (const relId of new Set(relIds)) {
    const params = [relId, value];
    let sql = `SELECT record_id, seq FROM field_value_index WHERE rel_id = ? AND value = ?`;
    if (owner !== void 0) {
      sql += ` AND owner = ?`;
      params.push(owner);
    }
    sql += ` ORDER BY seq DESC`;
    if (limit !== void 0) {
      sql += ` LIMIT ?`;
      params.push(limit + 1);
    }
    const res = await db.all(sql, params);
    rows.push(...res.results ?? []);
  }
  rows.sort((a, b) => b.seq - a.seq);
  const ids = [];
  for (const r of rows) if (!seen.has(r.record_id)) {
    seen.add(r.record_id);
    ids.push(r.record_id);
  }
  if (limit === void 0 || ids.length <= limit) return { ids, exhausted: true };
  return { ids: ids.slice(0, limit), exhausted: false };
}
async function countByFieldValue(db, template, field, value, owner, cap) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return null;
  if (tpl.card_format === 1) return { count: 0, capped: false, indexed: false };
  const rel = fieldEntryId(tpl.id, field);
  if (!await fieldIndexReady(db, [rel])) return { count: 0, capped: false, indexed: false };
  const r = await fieldIndexRecordIds(db, [rel], value, owner, cap);
  return { count: r.ids.length, capped: !r.exhausted, indexed: true };
}
async function distinctByField(db, template, field, owner, cap, maxValues, prefix = "") {
  const tpl = await getTemplate(db, template);
  if (!tpl) return null;
  if (tpl.card_format === 1) return { values: [], truncated: false, indexed: false };
  const rel = fieldEntryId(tpl.id, field);
  if (!await fieldIndexReady(db, [rel])) return { values: [], truncated: false, indexed: false };
  const ownerSql = owner !== void 0 ? " AND owner = ?" : "";
  const values = [];
  let from = prefix;
  for (; ; ) {
    const next = await db.all(
      `SELECT MIN(value) AS v FROM field_value_index WHERE rel_id = ? AND value >= ?${ownerSql}`,
      owner !== void 0 ? [rel, from, owner] : [rel, from]
    );
    const v = next.results?.[0]?.v;
    if (v === null || v === void 0 || prefix && !v.startsWith(prefix)) return { values, truncated: false, indexed: true };
    if (values.length >= maxValues) return { values, truncated: true, indexed: true };
    const cnt = await db.all(
      `SELECT COUNT(*) AS n FROM (SELECT 1 FROM field_value_index WHERE rel_id = ? AND value = ?${ownerSql} LIMIT ?)`,
      owner !== void 0 ? [rel, v, owner, cap + 1] : [rel, v, cap + 1]
    );
    const n2 = Number(cnt.results?.[0]?.n ?? 0);
    const top = await db.all(
      `SELECT record_id FROM field_value_index WHERE rel_id = ? AND value = ?${ownerSql} ORDER BY seq DESC LIMIT 1`,
      owner !== void 0 ? [rel, v, owner] : [rel, v]
    );
    values.push({ value: v, count: Math.min(n2, cap), capped: n2 > cap, newest_record_id: top.results?.[0]?.record_id ?? "" });
    from = v + "\0";
  }
}
async function childrenByParent(db, childTemplate, slot, parentIds, owner, perParentCap) {
  const tpl = await getTemplate(db, childTemplate);
  if (!tpl) return { indexed: true, found: false, children: {}, capped: [] };
  const rel = fieldEntryId(tpl.id, slot);
  if (tpl.card_format === 1 || !await fieldIndexReady(db, [rel])) return { indexed: false, found: true, children: {}, capped: [] };
  const idsByParent = {};
  const capped = [];
  for (const pid of parentIds) {
    const r = await fieldIndexRecordIds(db, [rel], pid, owner, perParentCap);
    if (r.ids.length) idsByParent[pid] = r.ids;
    if (!r.exhausted) capped.push(pid);
  }
  const all = [...new Set(Object.values(idsByParent).flat())];
  const recs = [];
  for (let i = 0; i < all.length; i += 40) recs.push(...await hydrateChildValues(db, tpl.id, all.slice(i, i + 40), owner));
  const byId = new Map(recs.map((r) => [r.record_id, r]));
  const children = {};
  for (const [pid, ids] of Object.entries(idsByParent)) children[pid] = ids.map((id) => byId.get(id)).filter((r) => !!r);
  return { indexed: true, found: true, children, capped };
}
async function enableFieldIndex(db, template, slots) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return null;
  if (tpl.card_format === 1) throw new Error(`card format template ${tpl.name}: \u6B04\u4F4D\u904E\u6FFE\u76F4\u63A5\u8B80\u5361\u7247\u5217\uFF0C\u4E0D\u9700\u8981\uFF08\u4E5F\u9084\u4E0D\u80FD\uFF09\u958B\u6B04\u4F4D\u503C\u7D22\u5F15`);
  const all = JSON.parse(tpl.slots_json);
  const unknown = slots.filter((s) => !all.includes(s));
  if (unknown.length > 0) throw new Error(`slot not in template: ${unknown.join(", ")}`);
  const want = [...new Set(slots)];
  if (want.length === 0) throw new Error("fields required");
  const relOf = (s) => fieldEntryId(tpl.id, s);
  const specRows = async () => {
    const ph = want.map(() => "?").join(",");
    const r = await db.all(
      `SELECT rel_id, slot, state, cursor_created, cursor_rowid FROM field_value_index_spec WHERE rel_id IN (${ph})`,
      want.map(relOf)
    );
    return r.results ?? [];
  };
  let spec = await specRows();
  const missing = want.filter((s) => !spec.some((r) => r.slot === s));
  if (missing.length > 0) {
    const cnt = await db.first(
      `SELECT COUNT(*) AS n FROM (SELECT 1 FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' LIMIT ?)`,
      [tpl.id, FIELD_INDEX_MAX_RECORDS + 1]
    );
    if ((cnt?.n ?? 0) > FIELD_INDEX_MAX_RECORDS) throw new FieldIndexTooLargeError(tpl.name, FIELD_INDEX_MAX_RECORDS);
    for (const s of missing) {
      await db.run(
        `INSERT OR IGNORE INTO field_value_index_spec (rel_id, template_id, slot, state) VALUES (?, ?, ?, 'building')`,
        [relOf(s), tpl.id, s]
      );
    }
    spec = await specRows();
  }
  const building = spec.filter((r) => r.state !== "ready");
  let backfilled = 0;
  if (building.length > 0) {
    const relIds = building.map((r) => r.rel_id);
    const fresh = building.some((r) => r.cursor_created == null);
    let cc = fresh ? -1 : Math.min(...building.map((r) => r.cursor_created));
    let cr = fresh ? -1 : Math.min(...building.filter((r) => r.cursor_created === cc).map((r) => r.cursor_rowid));
    let done = false;
    while (backfilled < FIELD_INDEX_BACKFILL_PER_CALL) {
      const members = await db.all(
        `SELECT src_id, created_at, rowid AS rid FROM entries
          WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' AND (created_at, rowid) > (?, ?)
          ORDER BY created_at, rowid LIMIT ?`,
        [tpl.id, cc, cr, BACKFILL_CHUNK]
      );
      const got = members.results ?? [];
      if (got.length > 0) {
        const ids = got.map((m) => m.src_id);
        const idPh = ids.map(() => "?").join(",");
        const relPh2 = relIds.map(() => "?").join(",");
        await db.run(
          `INSERT OR IGNORE INTO field_value_index (rel_row, rel_id, value, owner, seq, record_id, cell_id)
           SELECT r.id, r.rel_id, v.content, COALESCE(r.owner_id, ''), COALESCE(rec.rowid, r.rowid), r.src_id, v.id
             FROM entries r
             JOIN entries v ON v.id = r.dst_id
             LEFT JOIN entries rec ON rec.id = r.src_id
            WHERE r.src_id IN (${idPh}) AND r.rel_id IN (${relPh2}) AND v.content IS NOT NULL`,
          [...ids, ...relIds]
        );
        backfilled += got.length;
        cc = got[got.length - 1].created_at;
        cr = got[got.length - 1].rid;
      }
      if (got.length < BACKFILL_CHUNK) {
        done = true;
        break;
      }
    }
    const relPh = relIds.map(() => "?").join(",");
    await db.run(
      done ? `UPDATE field_value_index_spec SET state = 'ready', ready_at = unixepoch(), cursor_created = ?, cursor_rowid = ? WHERE rel_id IN (${relPh})` : `UPDATE field_value_index_spec SET cursor_created = ?, cursor_rowid = ? WHERE rel_id IN (${relPh})`,
      [cc, cr, ...relIds]
    );
    spec = await specRows();
  }
  const fields = want.map((s) => ({ slot: s, state: spec.find((r) => r.slot === s)?.state === "ready" ? "ready" : "building" }));
  return { template: tpl.name, fields, backfilled, ready: fields.every((f) => f.state === "ready") };
}
var FIELD_INDEX_BACKFILL_PER_CALL, BACKFILL_CHUNK, FIELD_INDEX_MAX_RECORDS, FieldIndexTooLargeError;
var init_field_index = __esm({
  "kbdb/src/actions/field-index.ts"() {
    "use strict";
    init_record_crud();
    FIELD_INDEX_BACKFILL_PER_CALL = 1e3;
    BACKFILL_CHUNK = 80;
    FIELD_INDEX_MAX_RECORDS = 1e5;
    FieldIndexTooLargeError = class extends Error {
      constructor(template, limit) {
        super(`template ${template} has more than ${limit} records; field index not enabled`);
        this.template = template;
        this.limit = limit;
        this.name = "FieldIndexTooLargeError";
      }
      template;
      limit;
    };
  }
});

// kbdb/src/actions/graph-query.ts
function chunkForD1(items, fixedParams) {
  const size = Math.max(1, D1_MAX_BOUND_PARAMS - fixedParams);
  if (items.length <= size) return [items];
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
async function recordIdsByFieldValue(db, tplId, fields, value, owner_id) {
  if (!value || fields.length === 0) return [];
  const indexed = fields.map((f) => fieldEntryId(tplId, f));
  if (await fieldIndexReady(db, indexed)) return (await fieldIndexRecordIds(db, indexed, value, owner_id)).ids;
  const valueSql = owner_id ? `SELECT id FROM entries WHERE content = ? AND (owner_id = ? OR owner_id IS NULL)` : `SELECT id FROM entries WHERE content = ?`;
  const valueParams = owner_id ? [value, owner_id] : [value];
  const valueRows = await db.all(valueSql, [...valueParams]);
  const valueIds = (valueRows.results ?? []).map((r) => r.id);
  if (valueIds.length === 0) return [];
  const fieldIds = fields.map((f) => fieldEntryId(tplId, f));
  const relPh = fieldIds.map(() => "?").join(",");
  const recordIdSet = /* @__PURE__ */ new Set();
  for (const idsChunk of chunkForD1(valueIds, fieldIds.length + (owner_id ? 1 : 0))) {
    const dstPh = idsChunk.map(() => "?").join(",");
    const relSql = owner_id ? `SELECT DISTINCT src_id AS record_id FROM entries
         WHERE dst_id IN (${dstPh}) AND rel_id IN (${relPh}) AND +owner_id = ?` : `SELECT DISTINCT src_id AS record_id FROM entries
         WHERE dst_id IN (${dstPh}) AND rel_id IN (${relPh})`;
    const relParams = owner_id ? [...idsChunk, ...fieldIds, owner_id] : [...idsChunk, ...fieldIds];
    const relRows = await db.all(relSql, [...relParams]);
    for (const r of relRows.results ?? []) recordIdSet.add(r.record_id);
  }
  return [...recordIdSet];
}
async function recordIdsByFieldValueForSource(db, tplId, fields, value, owner_id) {
  if (!value || fields.length === 0) return [];
  const indexed = fields.map((f) => fieldEntryId(tplId, f));
  if (await fieldIndexReady(db, indexed)) return (await fieldIndexRecordIds(db, indexed, value, owner_id)).ids;
  const hot = await db.all(`SELECT id FROM entries WHERE content = ? LIMIT ${HOT_VALUE_CELLS + 1}`, [value]);
  if ((hot.results ?? []).length <= HOT_VALUE_CELLS) return recordIdsByFieldValue(db, tplId, fields, value, owner_id);
  const mem = await db.all(
    `SELECT src_id FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' LIMIT ${MEMBER_DRIVEN_MAX + 1}`,
    [tplId]
  );
  const members = (mem.results ?? []).map((r) => r.src_id);
  if (members.length > MEMBER_DRIVEN_MAX) return recordIdsByFieldValue(db, tplId, fields, value, owner_id);
  const relPh = indexed.map(() => "?").join(",");
  const out = /* @__PURE__ */ new Set();
  for (const chunk of chunkForD1(members, indexed.length + 1 + (owner_id ? 2 : 0))) {
    const srcPh = chunk.map(() => "?").join(",");
    const sql = owner_id ? `SELECT DISTINCT r.src_id AS record_id FROM entries r CROSS JOIN entries v ON v.id = r.dst_id
         WHERE r.src_id IN (${srcPh}) AND r.rel_id IN (${relPh}) AND v.content = ? AND +r.owner_id = ? AND (v.owner_id = ? OR v.owner_id IS NULL)` : `SELECT DISTINCT r.src_id AS record_id FROM entries r CROSS JOIN entries v ON v.id = r.dst_id
         WHERE r.src_id IN (${srcPh}) AND r.rel_id IN (${relPh}) AND v.content = ?`;
    const params = owner_id ? [...chunk, ...indexed, value, owner_id, owner_id] : [...chunk, ...indexed, value];
    const rows = await db.all(sql, params);
    for (const r of rows.results ?? []) out.add(r.record_id);
  }
  return [...out];
}
async function findTripletEdgesByNode(db, templateIdOrName, fields, nodeValue, owner_id, libraries) {
  if (!nodeValue || fields.length === 0) return [];
  const tpl = await getTemplate(db, templateIdOrName);
  if (!tpl) return [];
  const recordIds = await recordIdsByFieldValue(db, tpl.id, fields, nodeValue, owner_id);
  if (recordIds.length === 0) return [];
  const libFilter = libraries && libraries.length > 0 ? libraries : null;
  const libAgg = "MAX(CASE WHEN r.rel_id = ? THEN v.content END)";
  const pivotFixed = 5 + (libFilter ? 1 + libFilter.length : 0);
  const rows = [];
  for (const recChunk of chunkForD1(recordIds, pivotFixed)) {
    const recPh = recChunk.map(() => "?").join(",");
    const pivotSql = `
      SELECT b.src_id AS record_id,
             MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS subject,
             MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS predicate,
             MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS object,
             MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS status,
             ${libAgg} AS library
        FROM entries b
        LEFT JOIN entries r ON r.src_id = b.src_id AND r.rel_id != 'sys_belongs'
        LEFT JOIN entries v ON v.id = r.dst_id
       WHERE b.rel_id = 'sys_belongs' AND b.src_id IN (${recPh})
       GROUP BY b.src_id${libFilter ? `
      HAVING ${libraryOf(libAgg)} IN (${libFilter.map(() => "?").join(",")})` : ""}`;
    const pivotParams = [
      fieldEntryId(tpl.id, "subject"),
      fieldEntryId(tpl.id, "predicate"),
      fieldEntryId(tpl.id, "object"),
      fieldEntryId(tpl.id, "status"),
      fieldEntryId(tpl.id, "library"),
      ...recChunk,
      ...libFilter ? [fieldEntryId(tpl.id, "library"), ...libFilter] : []
    ];
    const pivotRows = await db.all(pivotSql, [...pivotParams]);
    rows.push(...pivotRows.results ?? []);
  }
  return rows;
}
function neighborToEdge(n2) {
  return n2.direction === "in" ? { subject: n2.node, predicate: n2.predicate, object: n2.from } : { subject: n2.from, predicate: n2.predicate, object: n2.node };
}
async function graphNeighbors(db, start, opts = {}) {
  const depth = Math.max(1, Math.min(Math.floor(opts.depth ?? 1) || 1, 10));
  const template = opts.template ?? "triplet";
  const directed = !!opts.directed;
  const owner_id = opts.owner_id;
  const libraries = opts.library && opts.library.length > 0 ? opts.library : void 0;
  const startNode = canonicalEntity(start);
  const visited = /* @__PURE__ */ new Set([startNode]);
  let frontier = [startNode];
  const neighbors = [];
  for (let d = 1; d <= depth; d++) {
    if (frontier.length === 0) break;
    const next = [];
    for (const cur of frontier) {
      const outgoing = await findTripletEdgesByNode(db, template, ["subject"], cur, owner_id, libraries);
      for (const e of outgoing) {
        if (e.status === "deprecated") continue;
        const nb = e.object;
        if (!nb || visited.has(nb)) continue;
        visited.add(nb);
        neighbors.push({ node: nb, predicate: e.predicate ?? "", from: cur, depth: d, direction: "out" });
        next.push(nb);
      }
      if (!directed) {
        const incoming = await findTripletEdgesByNode(db, template, ["object"], cur, owner_id, libraries);
        for (const e of incoming) {
          if (e.status === "deprecated") continue;
          const nb = e.subject;
          if (!nb || visited.has(nb)) continue;
          visited.add(nb);
          neighbors.push({ node: nb, predicate: e.predicate ?? "", from: cur, depth: d, direction: "in" });
          next.push(nb);
        }
      }
    }
    frontier = next;
  }
  return { success: true, start: startNode, depth, directed, libraries: libraries ?? null, neighbors, count: neighbors.length };
}
async function recordsByFieldValuePage(db, template, field, value, owner_id, limit, offset, exactTotal = false, slots) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return null;
  if (isCardTemplate(tpl)) {
    const records2 = await cardPage(db, tpl, owner_id, Math.max(limit, 0), Math.max(offset, 0), { slot: field, value });
    const o = Math.max(offset, 0);
    if (o === 0 && records2.length < limit) return { records: records2, total: records2.length, totalExact: true };
    return { records: records2, total: o + records2.length + 1, totalExact: false };
  }
  let allIds;
  let exhausted = true;
  if (exactTotal) {
    allIds = await recordIdsByFieldValue(db, tpl.id, [field], value, owner_id);
  } else {
    const got = await newestRecordIdsByFieldValue(db, tpl.id, [field], value, owner_id, Math.max(offset, 0) + Math.max(limit, 0));
    allIds = got.ids;
    exhausted = got.exhausted;
  }
  if (allIds.length === 0) return { records: [], total: 0, totalExact: true };
  const meta = await identityMeta(db, allIds);
  const ordered = orderNewestFirst(allIds, meta);
  const page = ordered.slice(Math.max(offset, 0), Math.max(offset, 0) + Math.max(limit, 0));
  const records = await hydrateRecordValues(db, tpl.id, page, slots);
  if (exhausted) return { records, total: ordered.length, totalExact: true };
  return { records, total: Math.max(ordered.length, Math.max(offset, 0) + page.length) + 1, totalExact: false };
}
async function recordsByFieldValueCursor(db, template, field, value, owner_id, limit, cursor, slots) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return null;
  if (isCardTemplate(tpl)) return { unsupported: "card_template" };
  const cur = cursor ? decodeCursor(cursor) : null;
  if (cur && cur.ts !== 0) throw new CursorError("bad_cursor");
  const relId = fieldEntryId(tpl.id, field);
  if (!await fieldIndexReady(db, [relId])) return { unsupported: "index_not_ready" };
  const cap = Math.min(Math.max(limit, 1), 500);
  const params = [relId, value];
  let sql = `SELECT record_id, seq FROM field_value_index WHERE rel_id = ? AND value = ?`;
  if (owner_id !== void 0) {
    sql += ` AND owner = ?`;
    params.push(owner_id);
  }
  if (cur) {
    sql += ` AND seq < ?`;
    params.push(cur.rowid);
  }
  sql += ` ORDER BY seq DESC LIMIT ?`;
  params.push(cap + 1);
  const res = await db.all(sql, params);
  const rows = res.results ?? [];
  const hasMore = rows.length > cap;
  const page = rows.slice(0, cap);
  if (page.length === 0) return { records: [], next_cursor: null, has_more: false };
  const last = page[page.length - 1];
  const records = await hydrateRecordValues(db, tpl.id, page.map((r) => r.record_id), slots);
  return { records, next_cursor: hasMore ? encodeCursor(0, last.seq) : null, has_more: hasMore };
}
async function recordsByContainsPage(db, template, q, inFields, owner_id, filter, limit, offset, slots, cellCap = CONTAINS_CELL_CAP) {
  const tpl = await getTemplate(db, template);
  if (!tpl) return { applied: false, reason: "template_missing" };
  if (isCardTemplate(tpl)) return { applied: false, reason: "card_template" };
  if ([...q].length < CONTAINS_MIN_CHARS) return { applied: false, reason: "short_query" };
  if (/[\r\n]/.test(q)) return { applied: false, reason: "multiline_query" };
  const known = JSON.parse(tpl.slots_json);
  if (inFields.length === 0 || inFields.some((f) => !known.includes(f)) || filter && !known.includes(filter.field)) return { applied: false, reason: "bad_field" };
  const st = await readFtsMigrationState(db);
  if (st.cutoffRowid > st.backfillCursor) return { applied: false, reason: "fts_backfill_incomplete" };
  const phrase = `"${q.replace(/"/g, '""')}"`;
  const hitRows = await db.all(`SELECT rowid FROM entries_fts WHERE entries_fts MATCH ? LIMIT ?`, [phrase, cellCap + 1]);
  const hitIds = (hitRows.results ?? []).map((r) => r.rowid);
  if (hitIds.length > cellCap) return { applied: false, reason: "too_many_hits" };
  const fieldIds = inFields.map((f) => fieldEntryId(tpl.id, f));
  const recordIdSet = /* @__PURE__ */ new Set();
  for (const chunk of chunkForD1(hitIds, fieldIds.length + (owner_id ? 1 : 0))) {
    const ph = chunk.map(() => "?").join(",");
    const relPh = fieldIds.map(() => "?").join(",");
    const rows = await db.all(
      `SELECT DISTINCT r.src_id AS record_id FROM entries c JOIN entries r ON r.dst_id = c.id
       WHERE c.rowid IN (${ph}) AND r.rel_id IN (${relPh})${owner_id ? " AND +r.owner_id = ?" : ""}`,
      [...chunk, ...fieldIds, ...owner_id ? [owner_id] : []]
    );
    for (const r of rows.results ?? []) recordIdSet.add(r.record_id);
  }
  const ids0 = [...recordIdSet];
  const keep = /* @__PURE__ */ new Set();
  for (const chunk of chunkForD1(ids0, 2)) {
    const ph = chunk.map(() => "?").join(",");
    const rows = await db.all(
      `SELECT DISTINCT src_id FROM entries WHERE src_id IN (${ph}) AND +rel_id = '${SYS_BELONGS}' AND +dst_id = ?`,
      [...chunk, tpl.id]
    );
    for (const r of rows.results ?? []) keep.add(r.src_id);
  }
  let ids = ids0.filter((id) => keep.has(id));
  if (filter && ids.length > 0) {
    const vals = await hydrateRecordValues(db, tpl.id, ids, [filter.field]);
    const ok = new Set(vals.filter((r) => String(r.values[filter.field] ?? "") === filter.value).map((r) => r.record_id));
    ids = ids.filter((id) => ok.has(id));
  }
  if (ids.length === 0) return { applied: true, records: [], total: 0, totalExact: true, hits: hitIds.length };
  const meta = await identityMeta(db, ids);
  const ordered = orderNewestFirst(ids, meta);
  const page = ordered.slice(Math.max(offset, 0), Math.max(offset, 0) + Math.max(limit, 0));
  const records = await hydrateRecordValues(db, tpl.id, page, slots);
  return { applied: true, records, total: ordered.length, totalExact: true, hits: hitIds.length };
}
function orderNewestFirst(ids, meta) {
  return [...ids].sort((a, b) => {
    const ma = meta.get(a);
    const mb = meta.get(b);
    const ca = ma?.createdAt ?? 0;
    const cb = mb?.createdAt ?? 0;
    if (ca !== cb) return cb - ca;
    return (mb?.rowid ?? 0) - (ma?.rowid ?? 0);
  });
}
function newestLookahead(need) {
  return Math.max(50, Math.ceil(need * 0.1));
}
async function newestRecordIdsByFieldValue(db, tplId, fields, value, owner_id, need) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  if (!value || fields.length === 0) return { ids: out, exhausted: true };
  const fieldIds = fields.map((f) => fieldEntryId(tplId, f));
  if (await fieldIndexReady(db, fieldIds)) return fieldIndexRecordIds(db, fieldIds, value, owner_id, need + newestLookahead(need));
  const relPh = fieldIds.map(() => "?").join(",");
  const valueSql = owner_id ? `SELECT rowid AS rid, id FROM entries
       WHERE content = ? AND (owner_id = ? OR owner_id IS NULL) AND rowid < ?
       ORDER BY rowid DESC LIMIT ?` : `SELECT rowid AS rid, id FROM entries
       WHERE content = ? AND rowid < ?
       ORDER BY rowid DESC LIMIT ?`;
  const relSql = (n2) => {
    const dstPh = Array.from({ length: n2 }, () => "?").join(",");
    return owner_id ? `SELECT DISTINCT src_id AS record_id FROM entries WHERE dst_id IN (${dstPh}) AND rel_id IN (${relPh}) AND +owner_id = ?` : `SELECT DISTINCT src_id AS record_id FROM entries WHERE dst_id IN (${dstPh}) AND rel_id IN (${relPh})`;
  };
  const batch = Math.max(1, D1_MAX_BOUND_PARAMS - fieldIds.length - (owner_id ? 1 : 0));
  let size = Math.min(batch, 30);
  let cursor = Number.MAX_SAFE_INTEGER;
  for (; ; ) {
    const vp = owner_id ? [value, owner_id, cursor, size] : [value, cursor, size];
    const vr = await db.all(valueSql, vp);
    const rows = vr.results ?? [];
    if (rows.length === 0) return { ids: out, exhausted: true };
    cursor = rows[rows.length - 1].rid;
    const dstIds = rows.map((r) => r.id);
    const rp = owner_id ? [...dstIds, ...fieldIds, owner_id] : [...dstIds, ...fieldIds];
    const rr2 = await db.all(relSql(dstIds.length), rp);
    for (const r of rr2.results ?? []) if (!seen.has(r.record_id)) {
      seen.add(r.record_id);
      out.push(r.record_id);
    }
    if (rows.length < size) return { ids: out, exhausted: true };
    if (out.length >= need + newestLookahead(need)) return { ids: out, exhausted: false };
    size = Math.min(batch, size * 2);
  }
}
async function identityMeta(db, ids) {
  const out = /* @__PURE__ */ new Map();
  for (const chunk of chunkForD1(ids, 0)) {
    const ph = chunk.map(() => "?").join(",");
    const rows = await db.all(`SELECT id, created_at, rowid FROM entries WHERE id IN (${ph})`, [...chunk]);
    for (const r of rows.results ?? []) out.set(r.id, { createdAt: r.created_at, rowid: r.rowid });
  }
  return out;
}
var D1_MAX_BOUND_PARAMS, HOT_VALUE_CELLS, MEMBER_DRIVEN_MAX, CONTAINS_MIN_CHARS, CONTAINS_CELL_CAP;
var init_graph_query = __esm({
  "kbdb/src/actions/graph-query.ts"() {
    "use strict";
    init_record_crud();
    init_card_row();
    init_field_index();
    init_library_index();
    init_entry_crud();
    init_library_predicate();
    init_entity_canon();
    D1_MAX_BOUND_PARAMS = 90;
    HOT_VALUE_CELLS = 500;
    MEMBER_DRIVEN_MAX = 500;
    CONTAINS_MIN_CHARS = 3;
    CONTAINS_CELL_CAP = 4e3;
  }
});

// kbdb/src/vector/http.ts
function httpVectorPort(baseUrl, token, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, "");
  async function call(path, body) {
    const res = await fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...token ? { authorization: `Bearer ${token}` } : {} },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`\u5411\u91CF\u5E95\u5EA7 ${path} \u56DE ${res.status}${detail ? `\uFF1A${detail}` : ""}`);
    }
    return await res.json();
  }
  return {
    upsert: (vectors) => call("/v1/upsert", { vectors }),
    async query(vector, options = {}) {
      const r = await call("/v1/query", { vector, topK: options.topK, filter: options.filter });
      return { matches: r.matches ?? [] };
    },
    async getByIds(ids) {
      const r = await call("/v1/get-by-ids", { ids });
      return r.vectors ?? [];
    },
    deleteByIds: (ids) => call("/v1/delete-by-ids", { ids })
  };
}
var init_http = __esm({
  "kbdb/src/vector/http.ts"() {
    "use strict";
  }
});

// kbdb/src/vector/provider.ts
function workersAiProvider(ai) {
  return {
    name: "workers-ai",
    defaultModel: WORKERS_AI_DEFAULT_MODEL,
    async embed(model, texts) {
      const res = await ai.run(model, { text: texts });
      return res?.data ?? [];
    }
  };
}
function ollamaProvider(baseUrl, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    name: "ollama",
    defaultModel: OLLAMA_DEFAULT_MODEL,
    async embed(model, texts) {
      const res = await fetchImpl(`${base}/api/embed`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, input: texts })
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 200);
        throw new Error(`Ollama /api/embed \u56DE ${res.status}${detail ? `\uFF1A${detail}` : ""}`);
      }
      const j = await res.json();
      return j.embeddings ?? [];
    }
  };
}
function workersAiJudge(ai) {
  return {
    name: "workers-ai",
    defaultModel: WORKERS_AI_JUDGE_MODEL,
    async complete(model, system, user) {
      const res = await ai.run(model, {
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        max_tokens: 40,
        temperature: 0
      });
      const out = res?.response ?? res?.choices?.[0]?.message?.content;
      return typeof out === "string" ? out : out == null ? "" : JSON.stringify(out);
    }
  };
}
function ollamaJudge(baseUrl, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    name: "ollama",
    defaultModel: OLLAMA_JUDGE_MODEL,
    async complete(model, system, user) {
      const res = await fetchImpl(`${base}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, stream: false, options: { temperature: 0 }, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
      });
      if (!res.ok) throw new Error(`Ollama /api/chat \u56DE ${res.status}`);
      const j = await res.json();
      return j.message?.content ?? "";
    }
  };
}
async function lemonadeHeaders(getKey) {
  const h = { "content-type": "application/json" };
  const key = getKey ? await getKey().catch(() => "") : "";
  if (key) h.authorization = `Bearer ${key}`;
  return h;
}
function lemonadeError(path, status, detail) {
  const hint = status === 401 || status === 403 ? "\uFF08Lemonade \u8A2D\u4E86 API \u91D1\u9470\uFF1A\u5230 Portal\u300C\u641C\u5C0B\u8A2D\u5B9A\u300D\u586B\u5165\u91D1\u9470\uFF09" : status === 404 ? "\uFF08\u627E\u4E0D\u5230\u9019\u500B\u8DEF\u5F91\u6216\u6A21\u578B\uFF1A\u78BA\u8A8D\u7DB2\u5740\u53EA\u5230\u4E3B\u6A5F\u52A0\u57E0\u3001\u6A21\u578B\u540D\u7A31\u6C92\u6253\u932F\uFF09" : status === 400 || status === 501 ? "\uFF08\u9019\u500B\u6A21\u578B\u53EF\u80FD\u4E0D\u662F\u5D4C\u5165\u6A21\u578B\uFF1A\u5230 Portal\u300C\u641C\u5C0B\u8A2D\u5B9A\u300D\u6539\u9078\u6709\u300Cembeddings\u300D\u6A19\u7C64\u7684\u6A21\u578B\uFF09" : "";
  return new Error(`Lemonade ${path} \u56DE ${status}${detail ? `\uFF1A${detail}` : ""}${hint}`);
}
function lemonadeProvider(baseUrl, getKey, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    name: "lemonade",
    // 沒有放諸四海皆準的預設：Lemonade 上有哪些嵌入模型看那台裝了什麼，設定頁會列出來讓管理員選（EMBED_MODEL）。
    defaultModel: "",
    async embed(model, texts) {
      const res = await fetchImpl(`${base}/v1/embeddings`, {
        method: "POST",
        headers: await lemonadeHeaders(getKey),
        body: JSON.stringify({ model, input: texts })
      });
      if (!res.ok) throw lemonadeError("/v1/embeddings", res.status, (await res.text().catch(() => "")).slice(0, 200));
      const j = await res.json();
      const rows = (j.data ?? []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      return rows.map((r) => r.embedding).filter((e) => Array.isArray(e));
    }
  };
}
function lemonadeJudge(baseUrl, getKey, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    name: "lemonade",
    defaultModel: "",
    async complete(model, system, user) {
      const res = await fetchImpl(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: await lemonadeHeaders(getKey),
        body: JSON.stringify({ model, stream: false, temperature: 0, max_tokens: 40, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
      });
      if (!res.ok) throw lemonadeError("/v1/chat/completions", res.status, (await res.text().catch(() => "")).slice(0, 200));
      const j = await res.json();
      const out = j.choices?.[0]?.message?.content;
      return typeof out === "string" ? out : "";
    }
  };
}
function lemonadeKeyGetter(url, token, fetchImpl = fetch) {
  const u = (url ?? "").trim();
  if (!u) return void 0;
  return async () => {
    const hit = keyCache.get(u);
    if (hit && Date.now() - hit.at < KEY_TTL_MS) return hit.v;
    const res = await fetchImpl(u, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error(`\u5411\u6191\u8B49\u4E2D\u5FC3\u53D6 Lemonade \u91D1\u9470\u5931\u6557\uFF08${res.status}\uFF09`);
    const j = await res.json();
    const v = typeof j.api_key === "string" ? j.api_key : "";
    keyCache.set(u, { at: Date.now(), v });
    return v;
  };
}
var WORKERS_AI_DEFAULT_MODEL, OLLAMA_DEFAULT_MODEL, WORKERS_AI_JUDGE_MODEL, OLLAMA_JUDGE_MODEL, keyCache, KEY_TTL_MS;
var init_provider = __esm({
  "kbdb/src/vector/provider.ts"() {
    "use strict";
    WORKERS_AI_DEFAULT_MODEL = "@cf/baai/bge-m3";
    OLLAMA_DEFAULT_MODEL = "bge-m3";
    WORKERS_AI_JUDGE_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    OLLAMA_JUDGE_MODEL = "qwen2.5:7b";
    keyCache = /* @__PURE__ */ new Map();
    KEY_TTL_MS = 3e4;
  }
});

// kbdb/src/vector/select.ts
var select_exports = {};
__export(select_exports, {
  embedConfigProblem: () => embedConfigProblem,
  embedProviderOf: () => embedProviderOf,
  judgeProviderOf: () => judgeProviderOf,
  vectorsOf: () => vectorsOf
});
function embedProviderOf(env) {
  if (env.__kbdbEmbedder) return env.__kbdbEmbedder;
  const p = norm2(env.EMBED_PROVIDER);
  if (p === "" || p === "workers-ai") return env.AI ? workersAiProvider(env.AI) : null;
  if (p === "ollama") {
    const url = (env.OLLAMA_URL ?? "").trim();
    return url ? ollamaProvider(url) : null;
  }
  if (p === "lemonade") {
    const url = (env.LEMONADE_URL ?? "").trim();
    return url && (env.EMBED_MODEL ?? "").trim() ? lemonadeProvider(url, lemonadeKeyGetter(env.LEMONADE_KEY_URL, env.LEMONADE_KEY_TOKEN)) : null;
  }
  return null;
}
function judgeProviderOf(env) {
  if (env.__kbdbJudge) return env.__kbdbJudge;
  const p = norm2(env.EMBED_PROVIDER);
  if (p === "" || p === "workers-ai") return env.AI ? workersAiJudge(env.AI) : null;
  if (p === "ollama") {
    const url = (env.OLLAMA_URL ?? "").trim();
    return url ? ollamaJudge(url) : null;
  }
  if (p === "lemonade") {
    const url = (env.LEMONADE_URL ?? "").trim();
    return url && (env.ENTITY_JUDGE_MODEL ?? "").trim() ? lemonadeJudge(url, lemonadeKeyGetter(env.LEMONADE_KEY_URL, env.LEMONADE_KEY_TOKEN)) : null;
  }
  return null;
}
function vectorsOf(env) {
  if (env.__kbdbVectors) return env.__kbdbVectors;
  const b = norm2(env.VECTOR_BACKEND);
  if (b === "" || b === "vectorize") return env.VECTORIZE ?? null;
  if (b === "sqlite-vec") {
    const url = (env.SQLITE_VEC_URL ?? "").trim();
    return url ? httpVectorPort(url, (env.SQLITE_VEC_TOKEN ?? "").trim() || void 0) : null;
  }
  return null;
}
function embedConfigProblem(env) {
  const parts = [];
  const p = norm2(env.EMBED_PROVIDER);
  if (!env.__kbdbEmbedder) {
    if (p === "" || p === "workers-ai") {
      if (!env.AI) parts.push("\u7F3A AI binding\uFF08EMBED_PROVIDER=workers-ai\uFF09");
    } else if (p === "ollama") {
      if (!(env.OLLAMA_URL ?? "").trim()) parts.push("EMBED_PROVIDER=ollama \u4F46\u6C92\u8A2D OLLAMA_URL");
    } else if (p === "lemonade") {
      if (!(env.LEMONADE_URL ?? "").trim()) parts.push("EMBED_PROVIDER=lemonade \u4F46\u6C92\u8A2D LEMONADE_URL");
      if (!(env.EMBED_MODEL ?? "").trim()) parts.push("EMBED_PROVIDER=lemonade \u4F46\u6C92\u6307\u5B9A\u5D4C\u5165\u6A21\u578B\uFF08EMBED_MODEL\uFF09");
    } else {
      parts.push(`EMBED_PROVIDER \u7121\u6CD5\u8FA8\u8B58\uFF1A\u300C${env.EMBED_PROVIDER}\u300D\uFF08\u53EA\u8A8D workers-ai\uFF0Follama\uFF0Flemonade\uFF09`);
    }
  }
  const b = norm2(env.VECTOR_BACKEND);
  if (!env.__kbdbVectors) {
    if (b === "" || b === "vectorize") {
      if (!env.VECTORIZE) parts.push("\u7F3A VECTORIZE binding\uFF08VECTOR_BACKEND=vectorize\uFF09");
    } else if (b === "sqlite-vec") {
      if (!(env.SQLITE_VEC_URL ?? "").trim()) parts.push("VECTOR_BACKEND=sqlite-vec \u4F46\u6C92\u8A2D SQLITE_VEC_URL");
    } else {
      parts.push(`VECTOR_BACKEND \u7121\u6CD5\u8FA8\u8B58\uFF1A\u300C${env.VECTOR_BACKEND}\u300D\uFF08\u53EA\u8A8D vectorize\uFF0Fsqlite-vec\uFF09`);
    }
  }
  return parts.length ? parts.join("\uFF1B") : null;
}
var norm2;
var init_select = __esm({
  "kbdb/src/vector/select.ts"() {
    "use strict";
    init_http();
    init_provider();
    norm2 = (v) => (v ?? "").trim().toLowerCase();
  }
});

// kbdb/src/embed.ts
var embed_exports = {};
__export(embed_exports, {
  EmbedQueryFailedError: () => EmbedQueryFailedError,
  VECTOR_ENTRY_TYPES: () => VECTOR_ENTRY_TYPES,
  backfillEmbeddings: () => backfillEmbeddings,
  backfillStatus: () => backfillStatus,
  countPendingEmbeddings: () => countPendingEmbeddings,
  embedEnabled: () => embedEnabled,
  embedForEntity: () => embedForEntity,
  embedManyForEntity: () => embedManyForEntity,
  embedOnWrite: () => embedOnWrite,
  embedSelfTest: () => embedSelfTest,
  expectedVectorCount: () => expectedVectorCount,
  isAiDailyQuotaError: () => isAiDailyQuotaError,
  nearestEntities: () => nearestEntities,
  reconcileEmbedGeneration: () => reconcileEmbedGeneration,
  relativeMinScore: () => relativeMinScore,
  semanticSearch: () => semanticSearch,
  suppliedVectorFor: () => suppliedVectorFor,
  syncVectorIndex: () => syncVectorIndex
});
function relativeMinScore(topScore) {
  return Math.max(MIN_SCORE_ABS_FLOOR, topScore * MIN_SCORE_TOP_RATIO);
}
function embedModel(env) {
  const m = (env.EMBED_MODEL ?? "").trim();
  return m || embedProviderOf(env)?.defaultModel || DEFAULT_EMBED_MODEL;
}
async function suppliedVectorFor(env, text, supplied) {
  if (!supplied || supplied.model !== embedModel(env) || !Array.isArray(supplied.items)) return void 0;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const h = [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const hit = supplied.items.find((x) => x.h === h);
  if (!hit) return void 0;
  try {
    const bytes = Uint8Array.from(atob(hit.v), (c) => c.charCodeAt(0));
    if (bytes.byteLength !== supplied.dims * 4) return void 0;
    const vec = [...new Float32Array(bytes.buffer)];
    return vec.every(Number.isFinite) ? vec : void 0;
  } catch {
    return void 0;
  }
}
function embedEnabled(env) {
  return !!(vectorsOf(env) && embedProviderOf(env));
}
async function embedText(env, text) {
  const t = (text ?? "").trim();
  const provider = embedProviderOf(env);
  if (!t || !provider) return null;
  const out = await provider.embed(embedModel(env), [t]);
  return out?.[0] ?? null;
}
async function embedOnWrite(env, entry, opts = {}) {
  if (!embedEnabled(env)) return false;
  if (!entry.templates) entry = (await withTemplates(dbOf(env), [entry]))[0];
  if (!isEmbeddable(entry)) return false;
  const vec = opts.vec ?? await embedText(env, await vectorTextOf(dbOf(env), entry));
  if (!vec) return false;
  await vectorsOf(env).upsert([
    {
      id: entry.id,
      values: vec,
      // metadata 走 indexed 範圍：owner_id（租戶隔離）、source（#5.1 過濾與語義共用）、
      // library（portal-auth P1「庫」filter）。種類（template）不進向量 metadata：種類住在歸屬關係裡，
      // 語意搜尋要按種類篩時，等 hydrate 回 entry 之後用同一條關係判斷（#301，見 routes/entries.ts）。library 在寫入端正規化：未標記＝'general'（design §3.2
      // 「未蓋章的舊資料視同 general」——D1 側用查詢端 COALESCE fallback，Vectorize filter 做不了
      // COALESCE，故在 upsert 時蓋 'general'，查詢端單純 $in 即可）。
      metadata: {
        owner_id: entry.owner_id ?? "",
        source: readSource(entry) ?? "",
        library: readLibrary(entry) ?? "general"
      }
    }
  ]);
  await dbOf(env).run("UPDATE entries SET is_embedded = 1, content_hash = ? WHERE id = ?", [embedModel(env), entry.id]);
  return true;
}
function inVectorScope(entry) {
  return (entry.templates ?? []).some((t) => VECTOR_ENTRY_TYPES.includes(t));
}
function isEmbeddable(entry) {
  if (!inVectorScope(entry)) return false;
  const meta = parseMeta2(entry.metadata_json);
  return meta?.embed === true;
}
async function vectorTextOf(db, entry) {
  const name = (entry.content ?? "").trim();
  if (!(entry.templates ?? []).includes("entity") || !name) return name;
  try {
    const cell = await db.first("SELECT content FROM entries WHERE id = ?", [`${entry.id}~v~description`]);
    const cellDesc = (cell?.content ?? "").trim();
    if (cellDesc) return `${name}\uFF1A${cellDesc}`;
    const hit = await recordsByFieldValuePage(db, "triplet", "subject", canonicalEntity(name), entry.owner_id ?? void 0, 50, 0);
    const desc = hit?.records.filter((r) => r.values.predicate === "description").map((r) => (r.values.object ?? "").trim()).find((o) => o !== "");
    return desc ? `${name}\uFF1A${desc}` : name;
  } catch {
    return name;
  }
}
function readSource(entry) {
  const meta = parseMeta2(entry.metadata_json);
  const s = meta?.source;
  return typeof s === "string" ? s : null;
}
function readLibrary(entry) {
  const meta = parseMeta2(entry.metadata_json);
  const l = meta?.library;
  return typeof l === "string" && l.trim() !== "" ? l : null;
}
function parseMeta2(json) {
  if (!json) return null;
  try {
    const p = JSON.parse(json);
    return p && typeof p === "object" ? p : null;
  } catch {
    return null;
  }
}
function backfillDailyLimit(env) {
  const raw2 = env.EMBED_BACKFILL_DAILY_LIMIT;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_BACKFILL_DAILY_LIMIT;
}
function utcDay3() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function backfillUsageId() {
  return `embed-backfill-usage:${utcDay3()}`;
}
async function getBackfillUsageToday(db) {
  const row = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [backfillUsageId()]);
  if (!row) return 0;
  try {
    const parsed = row.metadata_json ? JSON.parse(row.metadata_json) : {};
    return Number(parsed.embedded) || 0;
  } catch {
    return 0;
  }
}
async function addBackfillUsage(db, by) {
  if (by <= 0) return;
  const id = backfillUsageId();
  const existing = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [id]);
  let prev = 0;
  if (existing) {
    try {
      const parsed = existing.metadata_json ? JSON.parse(existing.metadata_json) : {};
      prev = Number(parsed.embedded) || 0;
    } catch {
      prev = 0;
    }
    await db.run("UPDATE entries SET metadata_json = ?, updated_at = unixepoch() WHERE id = ?", [JSON.stringify({ day: utcDay3(), embedded: prev + by }), id]);
  } else {
    await createEntry(db, { id, template: "embed_backfill_usage", metadata_json: JSON.stringify({ day: utcDay3(), embedded: by }) });
  }
}
function selectionCriteriaPredicate(opts) {
  const conds = [];
  const params = [];
  if (opts.owner_id) {
    conds.push("owner_id = ?");
    params.push(opts.owner_id);
  }
  if (opts.source) {
    conds.push("json_extract(metadata_json, '$.source') = ?");
    params.push(opts.source);
  }
  if (opts.library) {
    conds.push(`${ENTRY_LIBRARY} = ?`);
    params.push(opts.library);
  }
  if (typeof opts.since === "number") {
    conds.push("created_at >= ?");
    params.push(opts.since);
  }
  if (typeof opts.until === "number") {
    conds.push("created_at < ?");
    params.push(opts.until);
  }
  return { conds, params };
}
async function backfillEmbeddings(env, opts = {}) {
  if (!embedEnabled(env)) {
    return {
      enabled: false,
      processed: 0,
      skipped: 0,
      remaining: 0,
      scanned: 0,
      quota_limit: 0,
      quota_used_today: 0,
      quota_exceeded: false
    };
  }
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const allOwners = !opts.owner_id && !opts.reindex;
  const basePredicate = opts.reindex ? `content IS NOT NULL AND content <> '' AND json_extract(metadata_json, '$.embed') = 1 AND ${ENTRY_TYPE_GATE}` : allOwners ? SCOPED_PENDING_PREDICATE : BACKFILL_PREDICATE;
  const sel = selectionCriteriaPredicate(opts);
  const conds = [basePredicate, "COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'", ...sel.conds];
  const params = [...sel.params];
  const where = conds.join(" AND ");
  const rawRows = (await dbOf(env).all(`SELECT * FROM entries WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset])).results ?? [];
  const rows = await withTemplates(dbOf(env), rawRows);
  const scanned = rows.length;
  const dailyCap = backfillDailyLimit(env);
  let usedToday = 0;
  try {
    usedToday = await getBackfillUsageToday(dbOf(env));
  } catch {
    usedToday = 0;
  }
  const remainingQuota = Math.max(0, dailyCap - usedToday);
  let processed = 0;
  const candidates = rows.filter((e) => (e.content ?? "").trim().length > 0);
  const embeddable = candidates.slice(0, remainingQuota);
  const quotaExceeded = candidates.length > embeddable.length;
  const provider = embedProviderOf(env);
  const store2 = vectorsOf(env);
  if (embeddable.length > 0 && provider && store2) {
    const texts = await Promise.all(embeddable.map((e) => vectorTextOf(dbOf(env), e)));
    const data = await provider.embed(embedModel(env), texts) ?? [];
    const vectors = embeddable.map((e, i) => ({ e, vec: data[i] })).filter((x) => Array.isArray(x.vec) && x.vec.length > 0).map((x) => ({
      id: x.e.id,
      values: x.vec,
      metadata: {
        owner_id: x.e.owner_id ?? "",
        source: readSource(x.e) ?? "",
        library: readLibrary(x.e) ?? "general"
        // 同 embedOnWrite：寫入端正規化（P1）
      }
    }));
    if (vectors.length > 0) {
      await store2.upsert(vectors);
      const ids = vectors.map((v) => v.id);
      const placeholders = ids.map(() => "?").join(",");
      await dbOf(env).run(`UPDATE entries SET is_embedded = 1, content_hash = ? WHERE id IN (${placeholders})`, [embedModel(env), ...ids]);
      processed = vectors.length;
      try {
        await addBackfillUsage(dbOf(env), processed);
      } catch {
      }
    }
  }
  const totalMatching = (await dbOf(env).first(`SELECT COUNT(*) as c FROM entries WHERE ${where}`, [...params]))?.c ?? 0;
  const remaining = opts.reindex ? Math.max(0, totalMatching - (offset + scanned)) : totalMatching;
  return {
    enabled: true,
    processed,
    skipped: scanned - processed,
    remaining,
    scanned,
    quota_limit: dailyCap,
    quota_used_today: usedToday + processed,
    quota_exceeded: quotaExceeded
  };
}
async function countPendingAllOwners(env, extra, params) {
  const db = dbOf(env);
  const [named, nullOwner] = await Promise.all([
    db.first(`SELECT COUNT(*) as c FROM entries WHERE owner_id >= '' AND ${BACKFILL_PREDICATE}${extra}`, [...params]),
    db.first(`SELECT COUNT(*) as c FROM entries WHERE owner_id IS NULL AND ${BACKFILL_PREDICATE}${extra}`, [...params])
  ]);
  return (named?.c ?? 0) + (nullOwner?.c ?? 0);
}
async function countPendingEmbeddings(env, owner_id) {
  try {
    if (owner_id) {
      const row = await dbOf(env).first(
        `SELECT COUNT(*) as c FROM entries WHERE ${BACKFILL_PREDICATE} AND owner_id = ?`,
        [owner_id]
      );
      return row?.c ?? 0;
    }
    return await countPendingAllOwners(env, "", []);
  } catch {
    return null;
  }
}
function isAiDailyQuotaError(message) {
  return /\b4006\b|daily free allocation|used up your daily|neurons|daily limit/i.test(message);
}
async function backfillStatus(env, opts = {}) {
  const conds = [];
  const params = [];
  if (opts.owner_id) {
    conds.push("owner_id = ?");
    params.push(opts.owner_id);
  }
  if (opts.source) {
    conds.push("json_extract(metadata_json, '$.source') = ?");
    params.push(opts.source);
  }
  const extra = conds.length ? ` AND ${conds.join(" AND ")}` : "";
  const pendingRow = opts.owner_id ? await dbOf(env).first(`SELECT COUNT(*) as c FROM entries WHERE ${BACKFILL_PREDICATE}${extra}`, [...params]) : { c: await countPendingAllOwners(env, extra, params) };
  const embeddedRow = await dbOf(env).first(`SELECT COUNT(*) as c FROM entries WHERE is_embedded = 1 AND json_extract(metadata_json, '$.embed') = 1${extra}`, [...params]);
  return { enabled: embedEnabled(env), pending: pendingRow?.c ?? 0, embedded: embeddedRow?.c ?? 0 };
}
async function reconcileEmbedGeneration(env, opts = {}) {
  if (!embedEnabled(env)) {
    return {
      enabled: false,
      checked: 0,
      confirmed_current: 0,
      reset_to_pending: 0,
      remaining: 0,
      scanned: 0,
      quota_limit: 0,
      quota_used_today: 0,
      quota_exceeded: false
    };
  }
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const currentModel = embedModel(env);
  const sel = selectionCriteriaPredicate(opts);
  const conds = [
    "is_embedded = 1",
    // 收錄範圍外的（舊的卡片向量）不在這裡核對——核對會把「不在 index」的重置回待補嵌，
    // 而它們根本不該被補嵌；它們隨舊索引整個丟掉（安裝器換索引，c19183 A）。
    ENTRY_TYPE_GATE,
    "(content_hash IS NULL OR content_hash != ?)",
    "COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'",
    ...sel.conds
  ];
  const params = [currentModel, ...sel.params];
  const where = conds.join(" AND ");
  const res = await dbOf(env).all(`SELECT id FROM entries WHERE ${where} ORDER BY created_at DESC LIMIT ?`, [...params, limit]);
  const scannedIds = (res.results ?? []).map((r) => r.id);
  const scanned = scannedIds.length;
  const budget = await maintenanceBudgetToday(env, dbOf(env));
  const ids = scannedIds.slice(0, budget.remaining);
  const quotaExceeded = scanned > ids.length;
  const checked = ids.length;
  let confirmed_current = 0;
  let reset_to_pending = 0;
  const store2 = vectorsOf(env);
  if (ids.length > 0 && store2) {
    const found = await store2.getByIds(ids);
    const foundIds = new Set(found.map((v) => v.id));
    const presentIds = ids.filter((id) => foundIds.has(id));
    const missingIds = ids.filter((id) => !foundIds.has(id));
    if (presentIds.length > 0) {
      const ph = presentIds.map(() => "?").join(",");
      await dbOf(env).run(`UPDATE entries SET content_hash = ? WHERE id IN (${ph})`, [currentModel, ...presentIds]);
      confirmed_current = presentIds.length;
    }
    if (missingIds.length > 0) {
      const ph = missingIds.map(() => "?").join(",");
      await dbOf(env).run(`UPDATE entries SET is_embedded = 0, content_hash = NULL WHERE id IN (${ph})`, [...missingIds]);
      reset_to_pending = missingIds.length;
    }
  }
  const remRow = await dbOf(env).first(`SELECT COUNT(*) as c FROM entries WHERE ${where}`, [...params]);
  const written = confirmed_current + reset_to_pending;
  try {
    await addMaintenanceUsage(dbOf(env), written);
  } catch {
  }
  return {
    enabled: true,
    checked,
    confirmed_current,
    reset_to_pending,
    remaining: remRow?.c ?? 0,
    scanned,
    quota_limit: budget.limit,
    quota_used_today: budget.used + written,
    quota_exceeded: quotaExceeded
  };
}
async function syncVectorIndex(env, opts = {}) {
  const off = { enabled: false, healthy: false, sweeping: false, checked: 0, reset_to_pending: 0, re_embedded: 0, more: false, quota_exceeded: false };
  const store2 = vectorsOf(env);
  if (!embedEnabled(env) || !store2) return off;
  const db = dbOf(env);
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? SYNC_DEFAULT_LIMIT) || SYNC_DEFAULT_LIMIT, 1), SYNC_MAX_LIMIT);
  const state = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [SYNC_STATE_ID]);
  let cursor = null;
  if (state) {
    const m = parseMeta2(state.metadata_json);
    cursor = typeof m?.cursor === "string" ? m.cursor : "";
  }
  if (cursor === null) {
    const probe = await db.all(`SELECT id FROM entries WHERE ${SCOPED_EMBEDDED_PREDICATE} LIMIT ?`, [SYNC_PROBE]);
    const ids2 = (probe.results ?? []).map((r) => r.id);
    if (ids2.length > 0) {
      const present = new Set((await store2.getByIds(ids2)).map((v) => v.id));
      if (ids2.every((id) => present.has(id))) {
        const b2 = await backfillEmbeddings(env, { limit: 25 });
        return { ...off, enabled: true, healthy: true, re_embedded: b2.processed, more: b2.remaining > 0 && !b2.quota_exceeded, quota_exceeded: b2.quota_exceeded };
      }
      cursor = "";
    } else {
      const b2 = await backfillEmbeddings(env, { limit: 25 });
      return { ...off, enabled: true, healthy: true, re_embedded: b2.processed, more: b2.remaining > 0 && !b2.quota_exceeded, quota_exceeded: b2.quota_exceeded };
    }
  }
  const budget = await maintenanceBudgetToday(env, db);
  const affordable = Math.floor(budget.remaining / SYNC_ROW_WRITES);
  if (affordable <= 0) return { ...off, enabled: true, sweeping: true, more: true, quota_exceeded: true };
  const take = Math.min(limit, affordable);
  const res = await db.all(
    `SELECT id FROM entries WHERE ${SCOPED_EMBEDDED_PREDICATE} AND id > ? ORDER BY id LIMIT ?`,
    [cursor, take]
  );
  const ids = (res.results ?? []).map((r) => r.id);
  let reset = 0;
  if (ids.length > 0) {
    const present = new Set((await store2.getByIds(ids)).map((v) => v.id));
    const missing = ids.filter((id) => !present.has(id));
    for (let i = 0; i < missing.length; i += 90) {
      const part = missing.slice(i, i + 90);
      const ph = part.map(() => "?").join(",");
      await db.run(`UPDATE entries SET is_embedded = 0, content_hash = NULL WHERE id IN (${ph})`, part);
    }
    reset = missing.length;
    if (reset > 0) {
      try {
        await addMaintenanceUsage(db, reset * SYNC_ROW_WRITES);
      } catch {
      }
    }
  }
  const sweepDone = ids.length < take;
  if (sweepDone) {
    await db.run("DELETE FROM entries WHERE id = ?", [SYNC_STATE_ID]);
  } else {
    await db.run("DELETE FROM entries WHERE id = ?", [SYNC_STATE_ID]);
    await createEntry(db, { id: SYNC_STATE_ID, template: "embed_sync_state", metadata_json: JSON.stringify({ cursor: ids[ids.length - 1] }) });
  }
  const b = await backfillEmbeddings(env, { limit: 25 });
  return {
    enabled: true,
    healthy: false,
    sweeping: true,
    checked: ids.length,
    reset_to_pending: reset,
    re_embedded: b.processed,
    more: !sweepDone || b.remaining > 0 && !b.quota_exceeded,
    quota_exceeded: b.quota_exceeded
  };
}
async function expectedVectorCount(env, opts = {}) {
  const params = [];
  const own = opts.owner_id ? " AND +owner_id = ?" : "";
  if (opts.owner_id) params.push(opts.owner_id);
  const base = `${IN_SCOPE_IDS_SQL} AND length(content) > 0 AND json_extract(metadata_json, '$.embed') = 1 AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'${own}`;
  const row = await dbOf(env).first(
    `SELECT COUNT(*) AS expected, SUM(+is_embedded) AS marked FROM entries WHERE ${base}`,
    [...params]
  );
  const expected = row?.expected ?? 0;
  const marked = row?.marked ?? 0;
  return { enabled: embedEnabled(env), expected, marked_embedded: marked, pending: Math.max(expected - marked, 0) };
}
async function embedSelfTest(env, opts = {}) {
  if (!embedEnabled(env)) {
    return { enabled: false, tested: false, passed: null, note: `embed \u6A21\u7D44\u672A\u958B\uFF08${embedConfigProblem(env) ?? "\u5D4C\u5165\u4F9B\u61C9\u8005\u6216\u5411\u91CF\u5E95\u5EA7\u6C92\u8A2D\u597D"}\uFF09\uFF0C\u8A9E\u7FA9\u641C\u5C0B\u9019\u689D\u8DEF\u76EE\u524D\u4E0D\u5B58\u5728` };
  }
  const conds = ["is_embedded = 1", "content IS NOT NULL AND content <> ''"];
  const params = [];
  if (opts.owner_id) {
    conds.push("owner_id = ?");
    params.push(opts.owner_id);
  }
  const where = conds.join(" AND ");
  const row = await dbOf(env).first(`SELECT * FROM entries WHERE ${where} ORDER BY updated_at DESC LIMIT 1`, [...params]);
  if (!row) {
    return { enabled: true, tested: false, passed: null, note: "\u5C1A\u7121\u4EFB\u4F55\u5361\u7247\u88AB\u6A19\u8A18\u70BA\u300C\u5DF2\u5D4C\u5165\u300D\uFF0C\u7121\u6CD5\u81EA\u6211\u6AA2\u67E5\uFF08\u53EF\u80FD\u662F\u9084\u6C92\u5361\u7247\uFF0C\u4E5F\u53EF\u80FD\u662F\u5D4C\u5165\u5F9E\u672A\u6210\u529F\u904E\uFF09" };
  }
  const sample = (row.content ?? "").trim().slice(0, 200);
  if (!sample) {
    return { enabled: true, tested: false, passed: null, note: "\u53D6\u6A23\u5361\u7247\u5167\u5BB9\u70BA\u7A7A\uFF0C\u8DF3\u904E\u81EA\u6211\u6AA2\u67E5" };
  }
  let hits2;
  try {
    hits2 = await semanticSearch(env, sample, { owner_id: opts.owner_id, topK: 10, min_score: 0 });
  } catch (e) {
    if (e instanceof EmbedQueryFailedError) {
      return { enabled: true, tested: false, passed: null, note: `\u81EA\u6211\u6AA2\u67E5\u6C92\u8DD1\u6210\uFF1A${e.message}\uFF08\u8A9E\u7FA9\u641C\u5C0B\u6B64\u523B\u540C\u6A23\u6703\u6545\u969C\uFF0C\u591A\u534A\u662F Workers AI \u984D\u5EA6\u6216\u670D\u52D9\u554F\u984C\uFF09` };
    }
    throw e;
  }
  if (hits2 === null) {
    return { enabled: false, tested: false, passed: null, note: "embed \u6A21\u7D44\u56DE\u5831\u672A\u958B\uFF08binding \u6AA2\u67E5\u671F\u9593\u6D88\u5931\uFF0C\u7F55\u898B\uFF09" };
  }
  const passed = hits2.some((h) => h.id === row.id);
  return {
    enabled: true,
    tested: true,
    passed,
    note: passed ? "\u62FF\u4E00\u5F35\u5DF2\u6A19\u8A18\u300C\u5DF2\u5D4C\u5165\u300D\u7684\u5361\u7247\u81EA\u6211\u67E5\u8A62\uFF0C\u80FD\u641C\u5230\u81EA\u5DF1\u2014\u2014\u8A9E\u7FA9\u641C\u5C0B\u9019\u689D\u8DEF\u662F\u901A\u7684" : "\u62FF\u4E00\u5F35\u5DF2\u6A19\u8A18\u300C\u5DF2\u5D4C\u5165\u300D\u7684\u5361\u7247\u81EA\u6211\u67E5\u8A62\uFF0C\u537B\u641C\u4E0D\u5230\u81EA\u5DF1\u2014\u2014\u50CF\u662F index \u6C92\u6536\u9304\u5230\u9019\u6279\u5411\u91CF\uFF08\u9700\u8981\u91CD\u65B0 reindex\uFF09"
  };
}
async function semanticSearch(env, q, opts = {}) {
  if (!embedEnabled(env)) return null;
  if (!(q ?? "").trim()) return [];
  let vec;
  try {
    vec = await embedText(env, q);
  } catch (e) {
    throw new EmbedQueryFailedError(e instanceof Error ? e.message : String(e));
  }
  if (!vec) throw new EmbedQueryFailedError(`${embedProviderOf(env)?.name ?? "\u5D4C\u5165\u4F9B\u61C9\u8005"} \u6C92\u6709\u56DE\u51FA\u5411\u91CF\uFF08\u56DE\u61C9\u5F62\u72C0\u7570\u5E38\u6216\u7A7A\u56DE\u61C9\uFF09`);
  const filter = {};
  if (opts.owner_id) filter.owner_id = opts.owner_id;
  if (opts.source) filter.source = opts.source;
  if (opts.library && opts.library.length > 0) filter.library = { $in: opts.library };
  const res = await vectorsOf(env).query(vec, {
    topK: Math.min(opts.topK ?? 20, 100),
    returnMetadata: "indexed",
    ...Object.keys(filter).length ? { filter } : {}
  });
  const minScore2 = opts.min_score ?? MIN_SCORE_ABS_FLOOR;
  return (res.matches ?? []).filter((m) => m.score >= minScore2).map((m) => ({
    id: m.id,
    score: m.score,
    owner_id: m.metadata?.owner_id,
    source: m.metadata?.source,
    library: m.metadata?.library
  }));
}
async function embedForEntity(env, text) {
  if (!embedEnabled(env)) return null;
  return embedText(env, text);
}
async function embedManyForEntity(env, texts) {
  const provider = embedProviderOf(env);
  if (!provider || !embedEnabled(env) || texts.length === 0) return null;
  return provider.embed(embedModel(env), texts);
}
async function nearestEntities(env, vec, owner, topK = 3) {
  const store2 = vectorsOf(env);
  if (!store2) return [];
  const res = await store2.query(vec, {
    topK: Math.min(Math.max(topK, 1), 10),
    returnMetadata: "indexed",
    filter: { owner_id: owner }
  });
  return (res.matches ?? []).map((m) => ({ id: m.id, score: m.score }));
}
var DEFAULT_EMBED_MODEL, MIN_SCORE_ABS_FLOOR, MIN_SCORE_TOP_RATIO, VECTOR_ENTRY_TYPES, VECTOR_ENTRY_TYPES_SQL, IN_VECTOR_SCOPE_SQL, ENTRY_TYPE_GATE, IN_SCOPE_IDS_SQL, SCOPED_PENDING_PREDICATE, SCOPED_EMBEDDED_PREDICATE, BACKFILL_PREDICATE, DEFAULT_BACKFILL_DAILY_LIMIT, SYNC_STATE_ID, SYNC_PROBE, SYNC_DEFAULT_LIMIT, SYNC_MAX_LIMIT, SYNC_ROW_WRITES, EmbedQueryFailedError;
var init_embed = __esm({
  "kbdb/src/embed.ts"() {
    "use strict";
    init_maintenance_quota();
    init_entry_crud();
    init_kind();
    init_library_predicate();
    init_d1();
    init_graph_query();
    init_entity_canon();
    init_select();
    DEFAULT_EMBED_MODEL = "@cf/baai/bge-m3";
    MIN_SCORE_ABS_FLOOR = 0.45;
    MIN_SCORE_TOP_RATIO = 0.8;
    VECTOR_ENTRY_TYPES = ["entity", "predicate", "alias", "source_passage"];
    VECTOR_ENTRY_TYPES_SQL = `(${VECTOR_ENTRY_TYPES.map((t) => `'${t}'`).join(",")})`;
    IN_VECTOR_SCOPE_SQL = `EXISTS (SELECT 1 FROM entries vb WHERE vb.src_id = entries.id AND vb.rel_id = '${SYS_BELONGS}' AND vb.dst_id IN (SELECT id FROM templates WHERE name IN ${VECTOR_ENTRY_TYPES_SQL}))`;
    ENTRY_TYPE_GATE = IN_VECTOR_SCOPE_SQL;
    IN_SCOPE_IDS_SQL = `id IN (SELECT vb.src_id FROM entries vb WHERE vb.rel_id = '${SYS_BELONGS}' AND vb.dst_id IN (SELECT id FROM templates WHERE name IN ${VECTOR_ENTRY_TYPES_SQL}))`;
    SCOPED_PENDING_PREDICATE = `${IN_SCOPE_IDS_SQL} AND +is_embedded = 0 AND length(content) > 0 AND json_extract(metadata_json, '$.embed') = 1`;
    SCOPED_EMBEDDED_PREDICATE = `${IN_SCOPE_IDS_SQL} AND +is_embedded = 1`;
    BACKFILL_PREDICATE = `is_embedded = 0 AND content IS NOT NULL AND content <> '' AND json_extract(metadata_json, '$.embed') = 1 AND ${ENTRY_TYPE_GATE}`;
    DEFAULT_BACKFILL_DAILY_LIMIT = 1800;
    SYNC_STATE_ID = "kbdb-embed-sync-state";
    SYNC_PROBE = 5;
    SYNC_DEFAULT_LIMIT = 100;
    SYNC_MAX_LIMIT = 200;
    SYNC_ROW_WRITES = 2;
    EmbedQueryFailedError = class extends Error {
      constructor(detail) {
        super(`\u67E5\u8A62\u5411\u91CF\u5316\u5931\u6557\uFF1A${detail}`);
        this.name = "EmbedQueryFailedError";
      }
    };
  }
});

// kbdb/src/actions/relation-orphans.ts
var relation_orphans_exports = {};
__export(relation_orphans_exports, {
  scanRelationOrphans: () => scanRelationOrphans
});
async function scanRelationOrphans(db, limit = 200) {
  const cap = Math.min(Math.max(limit, 1), 1e3);
  const res = await db.all(
    `SELECT relation_id, role, missing_id FROM (
         SELECT r.id AS relation_id, 'src' AS role, r.src_id AS missing_id
           FROM entries r LEFT JOIN entries t ON t.id = r.src_id
          WHERE r.src_id IS NOT NULL AND t.id IS NULL
         UNION ALL
         SELECT r.id, 'rel', r.rel_id
           FROM entries r LEFT JOIN entries t ON t.id = r.rel_id
          WHERE r.rel_id IS NOT NULL AND t.id IS NULL
         UNION ALL
         SELECT r.id, 'dst', r.dst_id
           FROM entries r LEFT JOIN entries t ON t.id = r.dst_id
          WHERE r.dst_id IS NOT NULL AND t.id IS NULL
       ) LIMIT ?`,
    [cap + 1]
  );
  const rows = res.results ?? [];
  const truncated = rows.length > cap;
  const orphans = truncated ? rows.slice(0, cap) : rows;
  return { orphans, count: orphans.length, truncated };
}
var init_relation_orphans = __esm({
  "kbdb/src/actions/relation-orphans.ts"() {
    "use strict";
  }
});

// kbdb/src/actions/accelerator-indexes.ts
var accelerator_indexes_exports = {};
__export(accelerator_indexes_exports, {
  ACCELERATOR_INDEX_SQL: () => ACCELERATOR_INDEX_SQL,
  buildAcceleratorIndexes: () => buildAcceleratorIndexes
});
async function existingIndexes(db) {
  const res = await db.all("SELECT name FROM sqlite_master WHERE type = 'index'");
  return new Set((res.results ?? []).map((r) => r.name));
}
async function buildAcceleratorIndexes(db, opts) {
  const have = await existingIndexes(db);
  const items = [];
  for (const name of Object.keys(ACCELERATOR_INDEX_SQL)) {
    if (have.has(name)) {
      items.push({ name, state: "present" });
      continue;
    }
    if (!opts.confirm) {
      items.push({ name, state: "missing" });
      continue;
    }
    try {
      const r = await db.run(ACCELERATOR_INDEX_SQL[name]);
      items.push({ name, state: "built", rows_written: r?.meta?.rows_written, rows_read: r?.meta?.rows_read });
    } catch (e) {
      items.push({ name, state: "failed", error: e instanceof Error ? e.message : String(e) });
    }
  }
  const missing = items.filter((i) => i.state === "missing").map((i) => i.name);
  const failed = items.filter((i) => i.state === "failed");
  const built = items.filter((i) => i.state === "built");
  let message;
  if (failed.length > 0) {
    message = `\u6709 ${failed.length} \u652F\u52A0\u901F\u7D22\u5F15\u6C92\u5EFA\u6210\uFF08${failed.map((f) => `${f.name}\uFF1A${f.error}`).join("\uFF1B")}\uFF09\u3002\u9019\u662F\u53EF\u91CD\u8A66\u7684\uFF1A\u7D22\u5F15\u6C92\u5EFA\u597D\u4E0D\u5F71\u97FF\u8CC7\u6599\uFF0C\u904E\u4E00\u9663\u5B50\uFF08\u984D\u5EA6\u6216\u5FD9\u788C\u89E3\u9664\u5F8C\uFF09\u518D\u6309\u4E00\u6B21\u3002`;
  } else if (missing.length > 0) {
    message = `\u9084\u7F3A ${missing.length} \u652F\u52A0\u901F\u7D22\u5F15\uFF08${missing.join("\u3001")}\uFF09\u3002\u5EFA\u7ACB\u6642\u8981\u8B80\u4E00\u6B21\u6574\u5F35\u8868\u3001\u5BEB\u5165\u4E00\u4EFD\u7D22\u5F15\uFF0C\u6703\u7528\u6389\u7576\u5929\u7684\u4E00\u7B46\u984D\u5EA6\uFF1B\u78BA\u8A8D\u5F8C\u624D\u6703\u5EFA\u3002`;
  } else if (built.length > 0) {
    message = `\u5DF2\u5EFA\u597D ${built.length} \u652F\u52A0\u901F\u7D22\u5F15\uFF08${built.map((b) => b.name).join("\u3001")}\uFF09\u3002`;
  } else {
    message = "\u52A0\u901F\u7D22\u5F15\u90FD\u5DF2\u7D93\u5728\u4E86\uFF0C\u4E0D\u7528\u52D5\u4F5C\u3002";
  }
  return { confirmed: opts.confirm, items, message };
}
var ACCELERATOR_INDEX_SQL;
var init_accelerator_indexes = __esm({
  "kbdb/src/actions/accelerator-indexes.ts"() {
    "use strict";
    ACCELERATOR_INDEX_SQL = {
      idx_entries_owner_library_created: "CREATE INDEX IF NOT EXISTS idx_entries_owner_library_created ON entries(owner_id, json_extract(metadata_json, '$.library'), created_at) WHERE json_extract(metadata_json, '$.library') IS NOT NULL"
      // kbdb-sql-ok: 牆內，與 migrations/0009 逐字相同（Arcrun#406）
    };
  }
});

// kbdb/src/actions/kind-orphans.ts
var kind_orphans_exports = {};
__export(kind_orphans_exports, {
  scanKindOrphans: () => scanKindOrphans
});
async function scanKindOrphans(db, opts = {}) {
  const cap = Math.min(Math.max(opts.limit ?? 200, 1), 1e3);
  const params = [];
  let owner = "";
  if (opts.owner_id) {
    owner = "AND owner_id = ?";
    params.push(opts.owner_id);
  }
  const res = await db.all(
    `SELECT id, owner_id, page_name, created_at FROM entries
        WHERE ${notStructureSql()}
          ${owner}
          AND NOT EXISTS (SELECT 1 FROM entries b WHERE b.src_id = entries.id AND b.rel_id = '${SYS_BELONGS}')
          AND NOT EXISTS (SELECT 1 FROM entries d WHERE d.dst_id = entries.id)
        ORDER BY created_at DESC
        LIMIT ?`,
    [...params, cap + 1]
  );
  const rows = res.results ?? [];
  const truncated = rows.length > cap;
  const orphans = truncated ? rows.slice(0, cap) : rows;
  return { orphans, count: orphans.length, truncated };
}
var init_kind_orphans = __esm({
  "kbdb/src/actions/kind-orphans.ts"() {
    "use strict";
    init_kind();
  }
});

// kbdb/src/actions/orphan-purge.ts
var orphan_purge_exports = {};
__export(orphan_purge_exports, {
  PURGE_MAX_IDS: () => PURGE_MAX_IDS,
  PurgeInputError: () => PurgeInputError,
  purgeKindOrphans: () => purgeKindOrphans
});
async function purgeKindOrphans(db, input) {
  const ids = [...new Set(input.ids)];
  if (ids.length === 0) throw new PurgeInputError("ids \u4E0D\u80FD\u662F\u7A7A\u7684\uFF1A\u5148\u7528 GET /maintenance/kind-orphans \u5DE1\u6AA2\uFF0C\u518D\u628A\u8981\u6E05\u7684 id \u5E36\u9032\u4F86");
  if (ids.length > PURGE_MAX_IDS) throw new PurgeInputError(`\u4E00\u6B21\u6700\u591A ${PURGE_MAX_IDS} \u500B id\uFF08\u6536\u5230 ${ids.length}\uFF09\uFF1A\u5206\u6279\u9001`);
  const confirm = input.confirm === true;
  const items = [];
  for (const id of ids) {
    const params = [id];
    let owner = "";
    if (input.owner_id) {
      owner = "AND owner_id = ?";
      params.push(input.owner_id);
    }
    const row = await db.first(
      `SELECT id, owner_id, page_name, metadata_json, is_embedded, created_at, length(content) AS content_length FROM entries
        WHERE id = ?
          ${owner}
          AND ${notStructureSql()}
          AND NOT EXISTS (SELECT 1 FROM entries b WHERE b.src_id = entries.id AND b.rel_id = '${SYS_BELONGS}')
          AND NOT EXISTS (SELECT 1 FROM entries d WHERE d.dst_id = entries.id)`,
      params
    );
    if (!row) {
      items.push({ id, verdict: "skipped", reason: "not_orphan_or_missing", detail: "\u4E0D\u5B58\u5728\u3001\u4E0D\u5C6C\u65BC\u9019\u500B\u79DF\u6236\uFF0C\u6216\u73FE\u5728\u5DF2\u7D93\u4E0D\u662F\u5B64\u5152\uFF08\u639B\u4E0A\u4E86 template \u6216\u6709 record \u6307\u8457\u5B83\uFF09" });
      continue;
    }
    const shape = (row.page_name == null || row.page_name === "") && row.metadata_json == null ? "value_cell" : "content";
    const was_embedded = row.is_embedded === 1;
    const audit = { owner_id: row.owner_id, created_at: row.created_at, content_length: row.content_length ?? 0 };
    if (shape === "content" && input.include_content !== true) {
      items.push({ id, shape, verdict: "skipped", reason: "content_shape_needs_include_content", detail: "\u5B83\u6709\u9801\u540D\u6216 metadata\uFF0C\u50CF\u4E00\u7B46\u771F\u7684\u5167\u5BB9\uFF1B\u78BA\u8A8D\u8981\u6E05\u8ACB\u660E\u8B1B include_content:true", was_embedded, audit });
      continue;
    }
    if (!confirm) {
      items.push({ id, shape, verdict: "would_delete", was_embedded, audit });
      continue;
    }
    try {
      await deleteEntry(db, id);
      items.push({ id, shape, verdict: "deleted", was_embedded, audit });
    } catch (e) {
      items.push({ id, shape, verdict: "skipped", reason: "delete_failed", detail: e instanceof Error ? e.message : String(e), was_embedded, audit });
    }
  }
  const count = (v) => items.filter((i) => i.verdict === v).length;
  return { dry_run: !confirm, requested: ids.length, would_delete: count("would_delete"), deleted: count("deleted"), skipped: count("skipped"), items };
}
var PURGE_MAX_IDS, PurgeInputError;
var init_orphan_purge = __esm({
  "kbdb/src/actions/orphan-purge.ts"() {
    "use strict";
    init_kind();
    init_entry_crud();
    PURGE_MAX_IDS = 100;
    PurgeInputError = class extends Error {
    };
  }
});

// kbdb/src/actions/card-migrate.ts
var card_migrate_exports = {};
__export(card_migrate_exports, {
  CARD_COPY_BATCH_DEFAULT: () => CARD_COPY_BATCH_DEFAULT,
  CARD_COPY_BATCH_MAX: () => CARD_COPY_BATCH_MAX,
  CARD_RETENTION_DAYS: () => CARD_RETENTION_DAYS,
  CardFormatError: () => CardFormatError,
  MEMBER_INDEX_SQL: () => MEMBER_INDEX_SQL,
  cardFormatAbort: () => cardFormatAbort,
  cardFormatCleanup: () => cardFormatCleanup,
  cardFormatCopy: () => cardFormatCopy,
  cardFormatStatus: () => cardFormatStatus,
  cardFormatSwitch: () => cardFormatSwitch,
  cardFormatVerify: () => cardFormatVerify,
  runCardFormat: () => runCardFormat,
  sameProps: () => sameProps
});
async function loadTemplate(db, name) {
  const tpl = await getTemplate(db, name);
  if (!tpl) throw new CardFormatError(404, `template not found: ${name}`);
  return tpl;
}
async function assertSwitchable(db, tpl) {
  if (SYSTEM_TEMPLATES.has(tpl.name) || isMapTrackedTemplate(tpl.name)) {
    throw new CardFormatError(422, `template ${tpl.name} \u662F\u7CFB\u7D71 template\uFF1A\u5B83\u7684\u5C08\u7528\u8B80\u5BEB\u8DEF\u5F91\u9084\u6C92\u63A5\u5361\u7247\u5217\uFF0C\u4E0D\u80FD\u5207\u6210\u4E00\u5361\u4E00\u5217`);
  }
  try {
    const spec = await db.first("SELECT rel_id FROM field_value_index_spec WHERE template_id = ? LIMIT 1", [tpl.id]);
    if (spec) throw new CardFormatError(422, `template ${tpl.name} \u958B\u904E\u6B04\u4F4D\u503C\u7D22\u5F15\uFF08POST /records/field-index\uFF09\uFF1A\u6B04\u4F4D\u503C\u7D22\u5F15\u9084\u6C92\u63A5\u5361\u7247\u5217\uFF0C\u4E0D\u80FD\u5207\u6210\u4E00\u5361\u4E00\u5217`);
  } catch (e) {
    if (e instanceof CardFormatError) throw e;
    if (!/no such table/i.test(String(e?.message ?? e))) throw e;
  }
}
function parseCursor(s) {
  if (!s) return { created: -1, rowid: -1 };
  const [c, r] = s.split(":");
  const created = Number(c), rowid = Number(r);
  return Number.isFinite(created) && Number.isFinite(rowid) ? { created, rowid } : { created: -1, rowid: -1 };
}
async function nextMembers(db, tplId, cur, limit) {
  const res = await db.all(
    `SELECT src_id AS id, created_at, rowid FROM entries
      WHERE dst_id = ?1 AND rel_id = '${SYS_BELONGS}' AND (created_at > ?2 OR (created_at = ?2 AND rowid > ?3))
      ORDER BY created_at, rowid LIMIT ?4`,
    [tplId, cur.created, cur.rowid, limit]
  );
  return res.results ?? [];
}
async function legacyCards(db, ids, map) {
  const ph = ids.map(() => "?").join(",");
  const idents = await db.all(`SELECT id, owner_id FROM entries WHERE id IN (${ph})`, [...ids]);
  const cells = await db.all(
    `SELECT r.src_id AS rid, f.content AS slot, v.id AS vid, v.content AS content
       FROM entries r JOIN entries f ON r.rel_id = f.id JOIN entries v ON r.dst_id = v.id
      WHERE r.src_id IN (${ph}) AND r.rel_id != '${SYS_BELONGS}'`,
    [...ids]
  );
  const cellRows = cells.results ?? [];
  const vids = [...new Set(cellRows.map((c) => c.vid))];
  const incoming = /* @__PURE__ */ new Map();
  for (let i = 0; i < vids.length; i += 90) {
    const chunk = vids.slice(i, i + 90);
    const r = await db.all(`SELECT dst_id, COUNT(*) AS n FROM entries WHERE dst_id IN (${chunk.map(() => "?").join(",")}) GROUP BY dst_id`, [...chunk]);
    for (const x of r.results ?? []) incoming.set(x.dst_id, x.n);
  }
  const unknown = /* @__PURE__ */ new Set();
  const byId = /* @__PURE__ */ new Map();
  for (const r of idents.results ?? []) byId.set(r.id, { id: r.id, owner_id: r.owner_id, props: {}, extraSlots: [] });
  for (const c of cellRows) {
    const card = byId.get(c.rid);
    if (!card || c.content === null) continue;
    const f = map.by_name[c.slot];
    if (!f) {
      unknown.add(c.slot);
      continue;
    }
    const pointer = (incoming.get(c.vid) ?? 0) > 1 || !DEDICATED_CELL.test(c.vid);
    if (pointer) {
      card.props[f] = { $ref: c.vid };
      continue;
    }
    if (isRelationName(c.slot)) {
      const cur = Array.isArray(card.props[f]) ? card.props[f] : [];
      if (!cur.includes(c.content)) cur.push(c.content);
      card.props[f] = cur.sort();
    } else {
      card.props[f] = c.content;
    }
  }
  return { cards: ids.map((id) => byId.get(id)).filter((x) => !!x), unknownSlots: unknown };
}
function sameProps(a, b) {
  const norm3 = (p) => JSON.stringify(Object.keys(p).sort().map((k) => [k, p[k]]));
  return norm3(a) === norm3(b);
}
function writeCardStatement(card, tplId) {
  return { sql: "UPDATE entries SET props = ?, tpl_id = ?, fmt = ? WHERE id = ?", params: [JSON.stringify(card.props), tplId, CARD_FORMAT_VERSION, card.id] };
}
async function ensureMapFor(db, tpl, extraSlots) {
  const slots = JSON.parse(tpl.slots_json);
  const base = parseFieldMap(tpl.fields_json);
  const want = [.../* @__PURE__ */ new Set([...slots, ...Object.keys(base.by_name), ...extraSlots])];
  const synced = syncFieldMap(base, want);
  if (synced.changed || !tpl.fields_json) {
    await db.run("UPDATE templates SET fields_json = ? WHERE id = ?", [JSON.stringify(synced.map), tpl.id]);
    tpl.fields_json = JSON.stringify(synced.map);
  }
  return synced.map;
}
function clampBatch(n2) {
  return Math.max(1, Math.min(n2 ?? CARD_COPY_BATCH_DEFAULT, CARD_COPY_BATCH_MAX));
}
function report(tpl, action, extra) {
  return {
    template: tpl.name,
    action,
    state: tpl.card_state ?? null,
    card_format: isCardTemplate(tpl),
    processed: 0,
    done: false,
    cursor: tpl.card_cursor ?? null,
    est_rows_per_record: EST_ROWS_PER_RECORD,
    ...extra
  };
}
async function cardFormatStatus(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  const extra = {};
  if (opts.count) {
    const n2 = await db.first(`SELECT COUNT(*) AS n FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}'`, [tpl.id]);
    extra.members = n2?.n ?? 0;
    extra.est_total_rows_written = (n2?.n ?? 0) * EST_ROWS_PER_RECORD;
  }
  return report(tpl, "status", extra);
}
async function ensureMemberIndex(db) {
  await db.run(MEMBER_INDEX_SQL);
}
async function cardFormatCopy(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  if (isCardTemplate(tpl)) throw new CardFormatError(409, `template ${tpl.name} \u5DF2\u7D93\u662F\u4E00\u5361\u4E00\u5217`);
  await assertSwitchable(db, tpl);
  await ensureMemberIndex(db);
  const limit = clampBatch(opts.batch);
  const members = await nextMembers(db, tpl.id, parseCursor(tpl.card_cursor), limit);
  if (members.length === 0) {
    if (!tpl.card_state) {
      await db.run("UPDATE templates SET card_state = 'copying' WHERE id = ?", [tpl.id]);
      tpl.card_state = "copying";
    }
    return report(tpl, "copy", { done: true, note: "\u6C92\u6709\u66F4\u591A\u820A\u8CC7\u6599\u8981\u642C\uFF1B\u53EF\u4EE5\u8DD1 verify" });
  }
  let map = await ensureMapFor(db, tpl, []);
  let { cards, unknownSlots } = await legacyCards(db, members.map((m) => m.id), map);
  if (unknownSlots.size > 0) {
    map = await ensureMapFor(db, tpl, unknownSlots);
    ({ cards } = await legacyCards(db, members.map((m) => m.id), map));
  }
  const last = members[members.length - 1];
  const cursor = `${last.created_at}:${last.rowid}`;
  await db.batch([
    ...cards.map((c) => writeCardStatement(c, tpl.id)),
    { sql: "UPDATE templates SET card_cursor = ?, card_state = 'copying', card_verify_cursor = NULL WHERE id = ?", params: [cursor, tpl.id] }
  ]);
  tpl.card_cursor = cursor;
  tpl.card_state = "copying";
  return report(tpl, "copy", { processed: cards.length, done: members.length < limit, cursor });
}
async function cardFormatVerify(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  if (isCardTemplate(tpl)) throw new CardFormatError(409, `template ${tpl.name} \u5DF2\u7D93\u662F\u4E00\u5361\u4E00\u5217`);
  if (tpl.card_state !== "copying" && tpl.card_state !== "verified") throw new CardFormatError(409, "\u5148\u8DD1 copy\uFF08\u72C0\u614B\u4E0D\u662F copying\uFF09");
  const rest = await nextMembers(db, tpl.id, parseCursor(tpl.card_cursor), 1);
  if (rest.length > 0) throw new CardFormatError(409, "\u9084\u6709\u6C92\u642C\u5B8C\u7684\u820A\u8CC7\u6599\uFF1A\u5148\u628A copy \u8DD1\u5230 done");
  const limit = clampBatch(opts.batch);
  const [curStr, repairedSoFar] = (tpl.card_verify_cursor ?? "").split("|");
  const members = await nextMembers(db, tpl.id, parseCursor(curStr), limit);
  const map = parseFieldMap(tpl.fields_json);
  let repaired = 0;
  if (members.length > 0) {
    const ids = members.map((m) => m.id);
    const { cards } = await legacyCards(db, ids, map);
    const stored = await db.all(
      `SELECT id, props, tpl_id, fmt FROM entries WHERE id IN (${ids.map(() => "?").join(",")})`,
      [...ids]
    );
    const have = new Map((stored.results ?? []).map((r) => [r.id, r]));
    const fix = [];
    for (const c of cards) {
      const s = have.get(c.id);
      if (s && s.fmt === 1 && s.tpl_id === tpl.id && sameProps(parseProps(s.props), c.props)) continue;
      fix.push(writeCardStatement(c, tpl.id));
      repaired += 1;
    }
    if (fix.length > 0) await db.batch(fix);
  }
  const total = Number(repairedSoFar ?? 0) + repaired;
  if (members.length < limit) {
    const state = total === 0 ? "verified" : "copying";
    await db.run("UPDATE templates SET card_state = ?, card_verify_cursor = NULL WHERE id = ?", [state, tpl.id]);
    tpl.card_state = state;
    tpl.card_verify_cursor = null;
    return report(tpl, "verify", { processed: members.length, repaired, done: true, note: total === 0 ? "\u6574\u8F2A\u6838\u5C0D 0 \u4FEE\u5FA9\uFF0C\u53EF\u4EE5 switch" : `\u672C\u8F2A\u4FEE\u4E86 ${total} \u7B46\uFF0C\u9700\u8981\u518D\u8DD1\u4E00\u8F2A verify` });
  }
  const last = members[members.length - 1];
  const cursor = `${last.created_at}:${last.rowid}|${total}`;
  await db.run("UPDATE templates SET card_verify_cursor = ? WHERE id = ?", [cursor, tpl.id]);
  tpl.card_verify_cursor = cursor;
  return report(tpl, "verify", { processed: members.length, repaired, done: false });
}
async function cardFormatSwitch(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  if (isCardTemplate(tpl)) throw new CardFormatError(409, `template ${tpl.name} \u5DF2\u7D93\u662F\u4E00\u5361\u4E00\u5217`);
  if (tpl.card_state !== "verified") throw new CardFormatError(409, "\u53EA\u6709\u6838\u5C0D\u904E\uFF08state=verified\uFF09\u624D\u80FD\u5207\u63DB\uFF1A\u5148\u8DD1 verify \u5230 0 \u4FEE\u5FA9");
  await assertSwitchable(db, tpl);
  await ensureMemberIndex(db);
  const at = opts.now ?? Math.floor(Date.now() / 1e3);
  await db.run("UPDATE templates SET card_format = 1, card_state = 'switched', card_verify_cursor = ? WHERE id = ?", [`switched_at:${at}`, tpl.id]);
  tpl.card_format = 1;
  tpl.card_state = "switched";
  let tail = 0;
  for (let i = 0; i < 20; i++) {
    const members = await nextMembers(db, tpl.id, parseCursor(tpl.card_cursor), CARD_COPY_BATCH_MAX);
    if (members.length === 0) break;
    const map = await ensureMapFor(db, tpl, []);
    const { cards } = await legacyCards(db, members.map((m) => m.id), map);
    const last = members[members.length - 1];
    const cursor = `${last.created_at}:${last.rowid}`;
    await db.batch([...cards.map((c) => writeCardStatement(c, tpl.id)), { sql: "UPDATE templates SET card_cursor = ? WHERE id = ?", params: [cursor, tpl.id] }]);
    tpl.card_cursor = cursor;
    tail += cards.length;
  }
  return report(tpl, "switch", { processed: tail, done: true, note: `\u5DF2\u5207\u63DB\uFF1B\u88DC\u5C3E\u5DF4 ${tail} \u7B46\u3002\u820A\u683C\u5B50\u4FDD\u7559 ${CARD_RETENTION_DAYS} \u5929\u5F8C\u624D\u80FD cleanup` });
}
async function cardFormatAbort(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  if (isCardTemplate(tpl)) throw new CardFormatError(409, "\u5DF2\u7D93\u5207\u63DB\uFF1A\u5207\u63DB\u5F8C\u7684\u6574\u500B\u9000\u56DE\u9084\u6C92\u505A\uFF08\u820A\u683C\u5B50\u4FDD\u7559\u4E2D\uFF0C\u6C92\u6709\u907A\u5931\uFF09");
  if (!tpl.card_state) return report(tpl, "abort", { done: true, note: "\u6C92\u6709\u9032\u884C\u4E2D\u7684\u642C\u9077" });
  const limit = clampBatch(opts.batch);
  const res = await db.all("SELECT id FROM entries WHERE tpl_id = ? AND fmt = 1 LIMIT ?", [tpl.id, limit]);
  const ids = (res.results ?? []).map((r) => r.id);
  if (ids.length > 0) {
    await db.run(`UPDATE entries SET props = NULL, tpl_id = NULL, fmt = NULL WHERE id IN (${ids.map(() => "?").join(",")})`, [...ids]);
  }
  if (ids.length < limit) {
    await db.run("UPDATE templates SET card_state = NULL, card_cursor = NULL, card_verify_cursor = NULL WHERE id = ?", [tpl.id]);
    tpl.card_state = null;
    tpl.card_cursor = null;
    return report(tpl, "abort", { processed: ids.length, done: true, note: "\u5DF2\u9000\u56DE\u820A\u5B58\u6CD5\uFF08\u820A\u683C\u5B50\u4E00\u76F4\u90FD\u5728\uFF09" });
  }
  return report(tpl, "abort", { processed: ids.length, done: false });
}
async function cardFormatCleanup(db, name, opts = {}) {
  const tpl = await loadTemplate(db, name);
  if (!isCardTemplate(tpl) || tpl.card_state !== "switched") throw new CardFormatError(409, "\u53EA\u6709\u5DF2\u5207\u63DB\u7684 template \u624D\u80FD\u6E05\u820A\u683C\u5B50");
  const switchedAt = Number((tpl.card_verify_cursor ?? "").replace("switched_at:", ""));
  const days = opts.retention_days ?? CARD_RETENTION_DAYS;
  const now = opts.now ?? Math.floor(Date.now() / 1e3);
  if (Number.isFinite(switchedAt) && now < switchedAt + days * 86400) {
    throw new CardFormatError(409, `\u4FDD\u7559\u671F\u672A\u5230\uFF1A\u5207\u63DB\u5F8C ${days} \u5929\u5167\u820A\u683C\u5B50\u4E0D\u52D5\uFF08\u9084\u5269 ${Math.ceil((switchedAt + days * 86400 - now) / 86400)} \u5929\uFF09`);
  }
  const limit = clampBatch(opts.batch);
  const members = await db.all(`SELECT src_id AS id FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' LIMIT ?`, [tpl.id, limit]);
  const ids = (members.results ?? []).map((m) => m.id);
  if (ids.length === 0) return report(tpl, "cleanup", { done: true, note: "\u820A\u683C\u5B50\u5DF2\u5168\u90E8\u6E05\u5B8C" });
  const ph = ids.map(() => "?").join(",");
  const cards = await db.all(`SELECT id FROM entries WHERE id IN (${ph}) AND fmt = 1 AND props IS NOT NULL`, [...ids]);
  const safe = (cards.results ?? []).map((c) => c.id);
  if (safe.length === 0) throw new CardFormatError(409, `\u6709 ${ids.length} \u7B46\u820A\u6210\u54E1\u6C92\u6709\u5C0D\u61C9\u7684\u5361\u7247\u5217\uFF1A\u4E0D\u6E05\uFF08\u5148\u67E5\u70BA\u4EC0\u9EBC\u6C92\u642C\u5230\uFF09`);
  const sph = safe.map(() => "?").join(",");
  const cells = await db.all(`SELECT dst_id AS vid FROM entries WHERE src_id IN (${sph}) AND rel_id != '${SYS_BELONGS}'`, [...safe]);
  const vids = [...new Set((cells.results ?? []).map((c) => c.vid))].filter((v) => DEDICATED_CELL.test(v));
  const stmts = [
    { sql: `DELETE FROM entries WHERE src_id IN (${sph}) AND (rel_id != '${SYS_BELONGS}' OR dst_id = ?)`, params: [...safe, tpl.id] }
  ];
  for (let i = 0; i < vids.length; i += 90) {
    const chunk = vids.slice(i, i + 90);
    stmts.push({ sql: `DELETE FROM entries WHERE id IN (${chunk.map(() => "?").join(",")}) AND NOT EXISTS (SELECT 1 FROM entries r WHERE r.dst_id = entries.id) AND src_id IS NULL`, params: [...chunk] });
  }
  await db.batch(stmts);
  return report(tpl, "cleanup", { processed: safe.length, done: safe.length < limit && ids.length < limit });
}
async function runCardFormat(db, action, template, opts = {}) {
  switch (action) {
    case "status":
      return cardFormatStatus(db, template, opts);
    case "copy":
      return cardFormatCopy(db, template, opts);
    case "verify":
      return cardFormatVerify(db, template, opts);
    case "switch":
      return cardFormatSwitch(db, template, opts);
    case "abort":
      return cardFormatAbort(db, template, opts);
    case "cleanup":
      return cardFormatCleanup(db, template, opts);
  }
}
var CARD_COPY_BATCH_DEFAULT, CARD_COPY_BATCH_MAX, CARD_RETENTION_DAYS, SYSTEM_TEMPLATES, CardFormatError, EST_ROWS_PER_RECORD, DEDICATED_CELL, MEMBER_INDEX_SQL;
var init_card_migrate = __esm({
  "kbdb/src/actions/card-migrate.ts"() {
    "use strict";
    init_record_crud();
    init_kind();
    init_library_map_store();
    init_card_row();
    CARD_COPY_BATCH_DEFAULT = 50;
    CARD_COPY_BATCH_MAX = 80;
    CARD_RETENTION_DAYS = 30;
    SYSTEM_TEMPLATES = /* @__PURE__ */ new Set(["triplet", "library_map", "execution_log", "credential", "recipe_stat", "portal_library"]);
    CardFormatError = class extends Error {
      constructor(status, message) {
        super(message);
        this.status = status;
        this.name = "CardFormatError";
      }
      status;
    };
    EST_ROWS_PER_RECORD = 4;
    DEDICATED_CELL = /^(e_|.*~v~|.*~mv~)/;
    MEMBER_INDEX_SQL = "CREATE INDEX IF NOT EXISTS idx_entries_tpl_member ON entries(tpl_id, created_at) WHERE tpl_id IS NOT NULL";
  }
});

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/compose.js
var compose = (middleware, onError, onNotFound) => {
  return (context, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context.req.routeIndex = i;
      } else {
        handler = i === middleware.length && next || void 0;
      }
      if (handler) {
        try {
          res = await handler(context, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context.error = err;
            res = await onError(err, context);
            isError = true;
          } else {
            throw err;
          }
        }
      } else {
        if (context.finalized === false && onNotFound) {
          res = await onNotFound(context);
        }
      }
      if (res && (context.finalized === false || isError)) {
        context.res = res;
      }
      return context;
    }
  };
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/http-exception.js
var HTTPException = class extends Error {
  res;
  status;
  /**
   * Creates an instance of `HTTPException`.
   * @param status - HTTP status code for the exception. Defaults to 500.
   * @param options - Additional options for the exception.
   */
  constructor(status = 500, options) {
    super(options?.message, { cause: options?.cause });
    this.res = options?.res;
    this.status = status;
  }
  /**
   * Returns the response object associated with the exception.
   * If a response object is not provided, a new response is created with the error message and status code.
   * @returns The response object.
   */
  getResponse() {
    if (this.res) {
      const newResponse = new Response(this.res.body, {
        status: this.status,
        headers: this.res.headers
      });
      return newResponse;
    }
    return new Response(this.message, {
      status: this.status
    });
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = /* @__PURE__ */ Symbol();

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/utils/body.js
var parseBody = async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const headers = request instanceof HonoRequest ? request.raw.headers : request.headers;
  const contentType = headers.get("Content-Type");
  if (contentType?.startsWith("multipart/form-data") || contentType?.startsWith("application/x-www-form-urlencoded")) {
    return parseFormData(request, { all, dot });
  }
  return {};
};
async function parseFormData(request, options) {
  const formData = await request.formData();
  if (formData) {
    return convertFormDataToBodyData(formData, options);
  }
  return {};
}
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  formData.forEach((value, key) => {
    const shouldParseAllValues = options.all || key.endsWith("[]");
    if (!shouldParseAllValues) {
      form[key] = value;
    } else {
      handleParsingAllValues(form, key, value);
    }
  });
  if (options.dot) {
    Object.entries(form).forEach(([key, value]) => {
      const shouldParseDotValues = key.includes(".");
      if (shouldParseDotValues) {
        handleParsingNestedValues(form, key, value);
        delete form[key];
      }
    });
  }
  return form;
}
var handleParsingAllValues = (form, key, value) => {
  if (form[key] !== void 0) {
    if (Array.isArray(form[key])) {
      ;
      form[key].push(value);
    } else {
      form[key] = [form[key], value];
    }
  } else {
    if (!key.endsWith("[]")) {
      form[key] = value;
    } else {
      form[key] = [value];
    }
  }
};
var handleParsingNestedValues = (form, key, value) => {
  if (/(?:^|\.)__proto__\./.test(key)) {
    return;
  }
  let nestedForm = form;
  const keys = key.split(".");
  keys.forEach((key2, index) => {
    if (index === keys.length - 1) {
      nestedForm[key2] = value;
    } else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/utils/url.js
var splitPath = (path) => {
  const paths = path.split("/");
  if (paths[0] === "") {
    paths.shift();
  }
  return paths;
};
var splitRoutingPath = (routePath) => {
  const { groups, path } = extractGroupsFromPath(routePath);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
};
var extractGroupsFromPath = (path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match2, index) => {
    const mark = `@${index}`;
    groups.push([mark, match2]);
    return mark;
  });
  return { groups, path };
};
var replaceGroupMarks = (paths, groups) => {
  for (let i = groups.length - 1; i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1; j >= 0; j--) {
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
    }
  }
  return paths;
};
var patternCache = {};
var getPattern = (label, next) => {
  if (label === "*") {
    return "*";
  }
  const match2 = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match2) {
    const cacheKey = `${label}#${next}`;
    if (!patternCache[cacheKey]) {
      if (match2[2]) {
        patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [cacheKey, match2[1], new RegExp(`^${match2[2]}(?=/${next})`)] : [label, match2[1], new RegExp(`^${match2[2]}$`)];
      } else {
        patternCache[cacheKey] = [label, match2[1], true];
      }
    }
    return patternCache[cacheKey];
  }
  return null;
};
var tryDecode = (str2, decoder) => {
  try {
    return decoder(str2);
  } catch {
    return str2.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match2) => {
      try {
        return decoder(match2);
      } catch {
        return match2;
      }
    });
  }
};
var tryDecodeURI = (str2) => tryDecode(str2, decodeURI);
var getPath = (request) => {
  const url = request.url;
  const start = url.indexOf("/", url.indexOf(":") + 4);
  let i = start;
  for (; i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const hashIndex = url.indexOf("#", i);
      const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
      const path = url.slice(start, end);
      return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
    } else if (charCode === 63 || charCode === 35) {
      break;
    }
  }
  return url.slice(start, i);
};
var getPathNoStrict = (request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
};
var mergePath = (base, sub, ...rest) => {
  if (rest.length) {
    sub = mergePath(sub, ...rest);
  }
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
};
var checkOptionalParameter = (path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) {
    return null;
  }
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment)) {
      basePath += "/" + segment;
    } else if (/\:/.test(segment)) {
      if (/\?/.test(segment)) {
        if (results.length === 0 && basePath === "") {
          results.push("/");
        } else {
          results.push(basePath);
        }
        const optionalSegment = segment.replace("?", "");
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else {
        basePath += "/" + segment;
      }
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
};
var _decodeURI = (value) => {
  if (!/[%+]/.test(value)) {
    return value;
  }
  if (value.indexOf("+") !== -1) {
    value = value.replace(/\+/g, " ");
  }
  return value.indexOf("%") !== -1 ? tryDecode(value, decodeURIComponent_) : value;
};
var _getQueryParam = (url, key, multiple) => {
  let encoded;
  if (!multiple && key && !/[%+]/.test(key)) {
    let keyIndex2 = url.indexOf("?", 8);
    if (keyIndex2 === -1) {
      return void 0;
    }
    if (!url.startsWith(key, keyIndex2 + 1)) {
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61) {
        const valueIndex = keyIndex2 + key.length + 2;
        const endIndex = url.indexOf("&", valueIndex);
        return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
      } else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) {
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded) {
      return void 0;
    }
  }
  const results = {};
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) {
      valueIndex = -1;
    }
    let name = url.slice(
      keyIndex + 1,
      valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex
    );
    if (encoded) {
      name = _decodeURI(name);
    }
    keyIndex = nextKeyIndex;
    if (name === "") {
      continue;
    }
    let value;
    if (valueIndex === -1) {
      value = "";
    } else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
      if (encoded) {
        value = _decodeURI(value);
      }
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name]))) {
        results[name] = [];
      }
      ;
      results[name].push(value);
    } else {
      results[name] ??= value;
    }
  }
  return key ? results[key] : results;
};
var getQueryParam = _getQueryParam;
var getQueryParams = (url, key) => {
  return _getQueryParam(url, key, true);
};
var decodeURIComponent_ = decodeURIComponent;

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/request.js
var tryDecodeURIComponent = (str2) => tryDecode(str2, decodeURIComponent_);
var HonoRequest = class {
  /**
   * `.raw` can get the raw Request object.
   *
   * @see {@link https://hono.dev/docs/api/request#raw}
   *
   * @example
   * ```ts
   * // For Cloudflare Workers
   * app.post('/', async (c) => {
   *   const metadata = c.req.raw.cf?.hostMetadata?
   *   ...
   * })
   * ```
   */
  raw;
  #validatedData;
  // Short name of validatedData
  #matchResult;
  routeIndex = 0;
  /**
   * `.path` can get the pathname of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#path}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const pathname = c.req.path // `/about/me`
   * })
   * ```
   */
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
    this.#validatedData = {};
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex][1][key];
    const param = this.#getParamValue(paramKey);
    return param && /\%/.test(param) ? tryDecodeURIComponent(param) : param;
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex][1]);
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value !== void 0) {
        decoded[key] = /\%/.test(value) ? tryDecodeURIComponent(value) : value;
      }
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name) {
      return this.raw.headers.get(name) ?? void 0;
    }
    const headerData = {};
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return parseBody(this, options);
  }
  #cachedBody = (key) => {
    const { bodyCache, raw: raw2 } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody) {
      return cachedBody;
    }
    const anyCachedKey = Object.keys(bodyCache)[0];
    if (anyCachedKey) {
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json") {
          body = JSON.stringify(body);
        }
        return new Response(body)[key]();
      });
    }
    return bodyCache[key] = raw2[key]();
  };
  /**
   * `.json()` can parse Request body of type `application/json`
   *
   * @see {@link https://hono.dev/docs/api/request#json}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.json()
   * })
   * ```
   */
  json() {
    return this.#cachedBody("text").then((text) => JSON.parse(text));
  }
  /**
   * `.text()` can parse Request body of type `text/plain`
   *
   * @see {@link https://hono.dev/docs/api/request#text}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.text()
   * })
   * ```
   */
  text() {
    return this.#cachedBody("text");
  }
  /**
   * `.arrayBuffer()` parse Request body as an `ArrayBuffer`
   *
   * @see {@link https://hono.dev/docs/api/request#arraybuffer}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.arrayBuffer()
   * })
   * ```
   */
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  /**
   * `.bytes()` parses the request body as a `Uint8Array`.
   *
   * @see {@link https://hono.dev/docs/api/request#bytes}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.bytes()
   * })
   * ```
   */
  bytes() {
    return this.#cachedBody("arrayBuffer").then((buffer) => new Uint8Array(buffer));
  }
  /**
   * Parses the request body as a `Blob`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.blob();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#blob
   */
  blob() {
    return this.#cachedBody("blob");
  }
  /**
   * Parses the request body as `FormData`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.formData();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#formdata
   */
  formData() {
    return this.#cachedBody("formData");
  }
  /**
   * Adds validated data to the request.
   *
   * @param target - The target of the validation.
   * @param data - The validated data to add.
   */
  addValidatedData(target, data) {
    this.#validatedData[target] = data;
  }
  valid(target) {
    return this.#validatedData[target];
  }
  /**
   * `.url()` can get the request url strings.
   *
   * @see {@link https://hono.dev/docs/api/request#url}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const url = c.req.url // `http://localhost:8787/about/me`
   *   ...
   * })
   * ```
   */
  get url() {
    return this.raw.url;
  }
  /**
   * `.method()` can get the method name of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#method}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const method = c.req.method // `GET`
   * })
   * ```
   */
  get method() {
    return this.raw.method;
  }
  get [GET_MATCH_RESULT]() {
    return this.#matchResult;
  }
  /**
   * `.matchedRoutes()` can return a matched route in the handler
   *
   * @deprecated
   *
   * Use matchedRoutes helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#matchedroutes}
   *
   * @example
   * ```ts
   * app.use('*', async function logger(c, next) {
   *   await next()
   *   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
   *     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
   *     console.log(
   *       method,
   *       ' ',
   *       path,
   *       ' '.repeat(Math.max(10 - path.length, 0)),
   *       name,
   *       i === c.req.routeIndex ? '<- respond from here' : ''
   *     )
   *   })
   * })
   * ```
   */
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  /**
   * `routePath()` can retrieve the path registered within the handler
   *
   * @deprecated
   *
   * Use routePath helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#routepath}
   *
   * @example
   * ```ts
   * app.get('/posts/:id', (c) => {
   *   return c.json({ path: c.req.routePath })
   * })
   * ```
   */
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = (value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
};
var resolveCallback = async (str2, phase, preserveCallbacks, context, buffer) => {
  if (typeof str2 === "object" && !(str2 instanceof String)) {
    if (!(str2 instanceof Promise)) {
      str2 = str2.toString();
    }
    if (str2 instanceof Promise) {
      str2 = await str2;
    }
  }
  const callbacks = str2.callbacks;
  if (!callbacks?.length) {
    return Promise.resolve(str2);
  }
  if (buffer) {
    buffer[0] += str2;
  } else {
    buffer = [str2];
  }
  const resStr = Promise.all(callbacks.map((c) => c({ phase, buffer, context }))).then(
    (res) => Promise.all(
      res.filter(Boolean).map((str22) => resolveCallback(str22, phase, false, context, buffer))
    ).then(() => buffer[0])
  );
  if (preserveCallbacks) {
    return raw(await resStr, callbacks);
  } else {
    return resStr;
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = (contentType, headers) => {
  return {
    "Content-Type": contentType,
    ...headers
  };
};
var createResponseInstance = (body, init) => new Response(body, init);
var Context = class {
  #rawRequest;
  #req;
  /**
   * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
   *
   * @see {@link https://hono.dev/docs/api/context#env}
   *
   * @example
   * ```ts
   * // Environment object for Cloudflare Workers
   * app.get('*', async c => {
   *   const counter = c.env.COUNTER
   * })
   * ```
   */
  env = {};
  #var;
  finalized = false;
  /**
   * `.error` can get the error object from the middleware if the Handler throws an error.
   *
   * @see {@link https://hono.dev/docs/api/context#error}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   await next()
   *   if (c.error) {
   *     // do something...
   *   }
   * })
   * ```
   */
  error;
  #status;
  #executionCtx;
  #res;
  #layout;
  #renderer;
  #notFoundHandler;
  #preparedHeaders;
  #matchResult;
  #path;
  /**
   * Creates an instance of the Context class.
   *
   * @param req - The Request object.
   * @param options - Optional configuration options for the context.
   */
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  /**
   * `.req` is the instance of {@link HonoRequest}.
   */
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#event}
   * The FetchEvent associated with the current request.
   *
   * @throws Will throw an error if the context does not have a FetchEvent.
   */
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no FetchEvent");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#executionctx}
   * The ExecutionContext associated with the current request.
   *
   * @throws Will throw an error if the context does not have an ExecutionContext.
   */
  get executionCtx() {
    if (this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no ExecutionContext");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#res}
   * The Response object for the current request.
   */
  get res() {
    return this.#res ||= createResponseInstance(null, {
      headers: this.#preparedHeaders ??= new Headers()
    });
  }
  /**
   * Sets the Response object for the current request.
   *
   * @param _res - The Response object to set.
   */
  set res(_res) {
    if (this.#res && _res) {
      _res = createResponseInstance(_res.body, _res);
      for (const [k, v] of this.#res.headers.entries()) {
        if (k === "content-type") {
          continue;
        }
        if (k === "set-cookie") {
          const cookies = this.#res.headers.getSetCookie();
          _res.headers.delete("set-cookie");
          for (const cookie of cookies) {
            _res.headers.append("set-cookie", cookie);
          }
        } else {
          _res.headers.set(k, v);
        }
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  /**
   * `.render()` can create a response within a layout.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   return c.render('Hello!')
   * })
   * ```
   */
  render = (...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  };
  /**
   * Sets the layout for the response.
   *
   * @param layout - The layout to set.
   * @returns The layout function.
   */
  setLayout = (layout) => this.#layout = layout;
  /**
   * Gets the current layout for the response.
   *
   * @returns The current layout function.
   */
  getLayout = () => this.#layout;
  /**
   * `.setRenderer()` can set the layout in the custom middleware.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```tsx
   * app.use('*', async (c, next) => {
   *   c.setRenderer((content) => {
   *     return c.html(
   *       <html>
   *         <body>
   *           <p>{content}</p>
   *         </body>
   *       </html>
   *     )
   *   })
   *   await next()
   * })
   * ```
   */
  setRenderer = (renderer) => {
    this.#renderer = renderer;
  };
  /**
   * `.header()` can set headers.
   *
   * @see {@link https://hono.dev/docs/api/context#header}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  header = (name, value, options) => {
    if (this.finalized) {
      this.#res = createResponseInstance(this.#res.body, this.#res);
    }
    const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
    if (value === void 0) {
      headers.delete(name);
    } else if (options?.append) {
      headers.append(name, value);
    } else {
      headers.set(name, value);
    }
  };
  status = (status) => {
    this.#status = status;
  };
  /**
   * `.set()` can set the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   c.set('message', 'Hono is hot!!')
   *   await next()
   * })
   * ```
   */
  set = (key, value) => {
    this.#var ??= /* @__PURE__ */ new Map();
    this.#var.set(key, value);
  };
  /**
   * `.get()` can use the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   const message = c.get('message')
   *   return c.text(`The message is "${message}"`)
   * })
   * ```
   */
  get = (key) => {
    return this.#var ? this.#var.get(key) : void 0;
  };
  /**
   * `.var` can access the value of a variable.
   *
   * @see {@link https://hono.dev/docs/api/context#var}
   *
   * @example
   * ```ts
   * const result = c.var.client.oneMethod()
   * ```
   */
  // c.var.propName is a read-only
  get var() {
    if (!this.#var) {
      return {};
    }
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    const responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders ?? new Headers();
    if (typeof arg === "object" && "headers" in arg) {
      const argHeaders = arg.headers instanceof Headers ? arg.headers : new Headers(arg.headers);
      for (const [key, value] of argHeaders) {
        if (key.toLowerCase() === "set-cookie") {
          responseHeaders.append(key, value);
        } else {
          responseHeaders.set(key, value);
        }
      }
    }
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        if (typeof v === "string") {
          responseHeaders.set(k, v);
        } else {
          responseHeaders.delete(k);
          for (const v2 of v) {
            responseHeaders.append(k, v2);
          }
        }
      }
    }
    const status = typeof arg === "number" ? arg : arg?.status ?? this.#status;
    return createResponseInstance(data, { status, headers: responseHeaders });
  }
  newResponse = (...args) => this.#newResponse(...args);
  /**
   * `.body()` can return the HTTP response.
   * You can set headers with `.header()` and set HTTP status code with `.status`.
   * This can also be set in `.text()`, `.json()` and so on.
   *
   * @see {@link https://hono.dev/docs/api/context#body}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *   // Set HTTP status code
   *   c.status(201)
   *
   *   // Return the response body
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  body = (data, arg, headers) => this.#newResponse(data, arg, headers);
  /**
   * `.text()` can render text as `Content-Type:text/plain`.
   *
   * @see {@link https://hono.dev/docs/api/context#text}
   *
   * @example
   * ```ts
   * app.get('/say', (c) => {
   *   return c.text('Hello!')
   * })
   * ```
   */
  text = (text, arg, headers) => {
    return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(
      text,
      arg,
      setDefaultContentType(TEXT_PLAIN, headers)
    );
  };
  /**
   * `.json()` can render JSON as `Content-Type:application/json`.
   *
   * @see {@link https://hono.dev/docs/api/context#json}
   *
   * @example
   * ```ts
   * app.get('/api', (c) => {
   *   return c.json({ message: 'Hello!' })
   * })
   * ```
   */
  json = (object, arg, headers) => {
    return this.#newResponse(
      JSON.stringify(object),
      arg,
      setDefaultContentType("application/json", headers)
    );
  };
  html = (html, arg, headers) => {
    const res = (html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers));
    return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
  };
  /**
   * `.redirect()` can Redirect, default status code is 302.
   *
   * @see {@link https://hono.dev/docs/api/context#redirect}
   *
   * @example
   * ```ts
   * app.get('/redirect', (c) => {
   *   return c.redirect('/')
   * })
   * app.get('/redirect-permanently', (c) => {
   *   return c.redirect('/', 301)
   * })
   * ```
   */
  redirect = (location, status) => {
    const locationString = String(location);
    this.header(
      "Location",
      // Multibyes should be encoded
      // eslint-disable-next-line no-control-regex
      !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString)
    );
    return this.newResponse(null, status ?? 302);
  };
  /**
   * `.notFound()` can return the Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/context#notfound}
   *
   * @example
   * ```ts
   * app.get('/notfound', (c) => {
   *   return c.notFound()
   * })
   * ```
   */
  notFound = () => {
    this.#notFoundHandler ??= () => createResponseInstance();
    return this.#notFoundHandler(this);
  };
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router.js
var METHOD_NAME_ALL = "ALL";
var METHOD_NAME_ALL_LOWERCASE = "all";
var METHODS = ["get", "post", "put", "delete", "options", "patch"];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/hono-base.js
var notFoundHandler = (c) => {
  return c.text("404 Not Found", 404);
};
var errorHandler = (err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
};
var Hono = class _Hono {
  get;
  post;
  put;
  delete;
  options;
  patch;
  all;
  on;
  use;
  /*
    This class is like an abstract class and does not have a router.
    To use it, inherit the class and implement router in the constructor.
  */
  router;
  getPath;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    const allMethods = [...METHODS, METHOD_NAME_ALL_LOWERCASE];
    allMethods.forEach((method) => {
      this[method] = (args1, ...args) => {
        if (typeof args1 === "string") {
          this.#path = args1;
        } else {
          this.#addRoute(method, this.#path, args1);
        }
        args.forEach((handler) => {
          this.#addRoute(method, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          handlers.map((handler) => {
            this.#addRoute(m.toUpperCase(), this.#path, handler);
          });
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string") {
        this.#path = arg1;
      } else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute(METHOD_NAME_ALL, this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone2 = new _Hono({
      router: this.router,
      getPath: this.getPath
    });
    clone2.errorHandler = this.errorHandler;
    clone2.#notFoundHandler = this.#notFoundHandler;
    clone2.routes = this.routes;
    return clone2;
  }
  #notFoundHandler = notFoundHandler;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  errorHandler = errorHandler;
  /**
   * `.route()` allows grouping other Hono instance in routes.
   *
   * @see {@link https://hono.dev/docs/api/routing#grouping}
   *
   * @param {string} path - base Path
   * @param {Hono} app - other Hono instance
   * @returns {Hono} routed Hono instance
   *
   * @example
   * ```ts
   * const app = new Hono()
   * const app2 = new Hono()
   *
   * app2.get("/user", (c) => c.text("user"))
   * app.route("/api", app2) // GET /api/user
   * ```
   */
  route(path, app2) {
    const subApp = this.basePath(path);
    app2.routes.map((r) => {
      let handler;
      if (app2.errorHandler === errorHandler) {
        handler = r.handler;
      } else {
        handler = async (c, next) => (await compose([], app2.errorHandler)(c, () => r.handler(c, next))).res;
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler, r.basePath);
    });
    return this;
  }
  /**
   * `.basePath()` allows base paths to be specified.
   *
   * @see {@link https://hono.dev/docs/api/routing#base-path}
   *
   * @param {string} path - base Path
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * const api = new Hono().basePath('/api')
   * ```
   */
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  /**
   * `.onError()` handles an error and returns a customized Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#error-handling}
   *
   * @param {ErrorHandler} handler - request Handler for error
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.onError((err, c) => {
   *   console.error(`${err}`)
   *   return c.text('Custom Error Message', 500)
   * })
   * ```
   */
  onError = (handler) => {
    this.errorHandler = handler;
    return this;
  };
  /**
   * `.notFound()` allows you to customize a Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#not-found}
   *
   * @param {NotFoundHandler} handler - request handler for not-found
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.notFound((c) => {
   *   return c.text('Custom 404 Message', 404)
   * })
   * ```
   */
  notFound = (handler) => {
    this.#notFoundHandler = handler;
    return this;
  };
  /**
   * `.mount()` allows you to mount applications built with other frameworks into your Hono application.
   *
   * @see {@link https://hono.dev/docs/api/hono#mount}
   *
   * @param {string} path - base Path
   * @param {Function} applicationHandler - other Request Handler
   * @param {MountOptions} [options] - options of `.mount()`
   * @returns {Hono} mounted Hono instance
   *
   * @example
   * ```ts
   * import { Router as IttyRouter } from 'itty-router'
   * import { Hono } from 'hono'
   * // Create itty-router application
   * const ittyRouter = IttyRouter()
   * // GET /itty-router/hello
   * ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
   *
   * const app = new Hono()
   * app.mount('/itty-router', ittyRouter.handle)
   * ```
   *
   * @example
   * ```ts
   * const app = new Hono()
   * // Send the request to another application without modification.
   * app.mount('/app', anotherApp, {
   *   replaceRequest: (req) => req,
   * })
   * ```
   */
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function") {
        optionHandler = options;
      } else {
        optionHandler = options.optionHandler;
        if (options.replaceRequest === false) {
          replaceRequest = (request) => request;
        } else {
          replaceRequest = options.replaceRequest;
        }
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = void 0;
      try {
        executionContext = c.executionCtx;
      } catch {
      }
      return [c.env, executionContext];
    };
    replaceRequest ||= (() => {
      const mergedPath = mergePath(this._basePath, path);
      const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
      return (request) => {
        const url = new URL(request.url);
        url.pathname = this.getPath(request).slice(pathPrefixLength) || "/";
        return new Request(url, request);
      };
    })();
    const handler = async (c, next) => {
      const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
      if (res) {
        return res;
      }
      await next();
    };
    this.#addRoute(METHOD_NAME_ALL, mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler, baseRoutePath) {
    method = method.toUpperCase();
    path = mergePath(this._basePath, path);
    const r = {
      basePath: baseRoutePath !== void 0 ? mergePath(this._basePath, baseRoutePath) : this._basePath,
      path,
      method,
      handler
    };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error) {
      return this.errorHandler(err, c);
    }
    throw err;
  }
  #dispatch(request, executionCtx, env, method) {
    if (method === "HEAD") {
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
    }
    const path = this.getPath(request, { env });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then(
        (resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))
      ).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context = await composed(c);
        if (!context.finalized) {
          throw new Error(
            "Context is not finalized. Did you forget to return a Response object or `await next()`?"
          );
        }
        return context.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  /**
   * `.fetch()` will be entry point of your app.
   *
   * @see {@link https://hono.dev/docs/api/hono#fetch}
   *
   * @param {Request} request - request Object of request
   * @param {Env} Env - env Object
   * @param {ExecutionContext} - context of execution
   * @returns {Response | Promise<Response>} response of request
   *
   */
  fetch = (request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  };
  /**
   * `.request()` is a useful method for testing.
   * You can pass a URL or pathname to send a GET request.
   * app will return a Response object.
   * ```ts
   * test('GET /hello is ok', async () => {
   *   const res = await app.request('/hello')
   *   expect(res.status).toBe(200)
   * })
   * ```
   * @see https://hono.dev/docs/api/hono#request
   */
  request = (input, requestInit, Env, executionCtx) => {
    if (input instanceof Request) {
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    }
    input = input.toString();
    return this.fetch(
      new Request(
        /^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`,
        requestInit
      ),
      Env,
      executionCtx
    );
  };
  /**
   * `.fire()` automatically adds a global fetch event listener.
   * This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
   * @deprecated
   * Use `fire` from `hono/service-worker` instead.
   * ```ts
   * import { Hono } from 'hono'
   * import { fire } from 'hono/service-worker'
   *
   * const app = new Hono()
   * // ...
   * fire(app)
   * ```
   * @see https://hono.dev/docs/api/hono#fire
   * @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
   * @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
   */
  fire = () => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
    });
  };
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
  const matchers = this.buildAllMatchers();
  const match2 = ((method2, path2) => {
    const matcher = matchers[method2] || matchers[METHOD_NAME_ALL];
    const staticMatch = matcher[2][path2];
    if (staticMatch) {
      return staticMatch;
    }
    const match3 = path2.match(matcher[0]);
    if (!match3) {
      return [[], emptyParam];
    }
    const index = match3.indexOf("", 1);
    return [matcher[1][index], match3];
  });
  this.match = match2;
  return match2(method, path);
}

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = ".*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = /* @__PURE__ */ Symbol();
var regExpMetaChars = new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1) {
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  }
  if (b.length === 1) {
    return 1;
  }
  if (a === ONLY_WILDCARD_REG_EXP_STR || a === TAIL_WILDCARD_REG_EXP_STR) {
    return 1;
  } else if (b === ONLY_WILDCARD_REG_EXP_STR || b === TAIL_WILDCARD_REG_EXP_STR) {
    return -1;
  }
  if (a === LABEL_REG_EXP_STR) {
    return 1;
  } else if (b === LABEL_REG_EXP_STR) {
    return -1;
  }
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
var Node = class _Node {
  #index;
  #varIndex;
  #children = /* @__PURE__ */ Object.create(null);
  insert(tokens, index, paramMap, context, pathErrorCheckOnly) {
    if (tokens.length === 0) {
      if (this.#index !== void 0) {
        throw PATH_ERROR;
      }
      if (pathErrorCheckOnly) {
        return;
      }
      this.#index = index;
      return;
    }
    const [token, ...restTokens] = tokens;
    const pattern = token === "*" ? restTokens.length === 0 ? ["", "", ONLY_WILDCARD_REG_EXP_STR] : ["", "", LABEL_REG_EXP_STR] : token === "/*" ? ["", "", TAIL_WILDCARD_REG_EXP_STR] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
    let node;
    if (pattern) {
      const name = pattern[1];
      let regexpStr = pattern[2] || LABEL_REG_EXP_STR;
      if (name && pattern[2]) {
        if (regexpStr === ".*") {
          throw PATH_ERROR;
        }
        regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
        if (/\((?!\?:)/.test(regexpStr)) {
          throw PATH_ERROR;
        }
      }
      node = this.#children[regexpStr];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[regexpStr] = new _Node();
        if (name !== "") {
          node.#varIndex = context.varIndex++;
        }
      }
      if (!pathErrorCheckOnly && name !== "") {
        paramMap.push([name, node.#varIndex]);
      }
    } else {
      node = this.#children[token];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k.length > 1 && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[token] = new _Node();
      }
    }
    node.insert(restTokens, index, paramMap, context, pathErrorCheckOnly);
  }
  buildRegExpStr() {
    const childKeys = Object.keys(this.#children).sort(compareKey);
    const strList = childKeys.map((k) => {
      const c = this.#children[k];
      return (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + c.buildRegExpStr();
    });
    if (typeof this.#index === "number") {
      strList.unshift(`#${this.#index}`);
    }
    if (strList.length === 0) {
      return "";
    }
    if (strList.length === 1) {
      return strList[0];
    }
    return "(?:" + strList.join("|") + ")";
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
  #context = { varIndex: 0 };
  #root = new Node();
  insert(path, index, pathErrorCheckOnly) {
    const paramAssoc = [];
    const groups = [];
    for (let i = 0; ; ) {
      let replaced = false;
      path = path.replace(/\{[^}]+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced) {
        break;
      }
    }
    const tokens = path.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1; j >= 0; j--) {
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
      }
    }
    this.#root.insert(tokens, index, paramAssoc, this.#context, pathErrorCheckOnly);
    return paramAssoc;
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "") {
      return [/^$/, [], []];
    }
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== void 0) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== void 0) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [new RegExp(`^${regexp}`), indexReplacementMap, paramReplacementMap];
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/reg-exp-router/router.js
var nullMatcher = [/^$/, [], /* @__PURE__ */ Object.create(null)];
var wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
function buildWildcardRegExp(path) {
  return wildcardRegExpCache[path] ??= new RegExp(
    path === "*" ? "" : `^${path.replace(
      /\/\*$|([.\\+*[^\]$()])/g,
      (_, metaChar) => metaChar ? `\\${metaChar}` : "(?:|/.*)"
    )}$`
  );
}
function clearWildcardRegExpCache() {
  wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
}
function buildMatcherFromPreprocessedRoutes(routes) {
  const trie = new Trie();
  const handlerData = [];
  if (routes.length === 0) {
    return nullMatcher;
  }
  const routesWithStaticPathFlag = routes.map(
    (route) => [!/\*|\/:/.test(route[0]), ...route]
  ).sort(
    ([isStaticA, pathA], [isStaticB, pathB]) => isStaticA ? 1 : isStaticB ? -1 : pathA.length - pathB.length
  );
  const staticMap = /* @__PURE__ */ Object.create(null);
  for (let i = 0, j = -1, len = routesWithStaticPathFlag.length; i < len; i++) {
    const [pathErrorCheckOnly, path, handlers] = routesWithStaticPathFlag[i];
    if (pathErrorCheckOnly) {
      staticMap[path] = [handlers.map(([h]) => [h, /* @__PURE__ */ Object.create(null)]), emptyParam];
    } else {
      j++;
    }
    let paramAssoc;
    try {
      paramAssoc = trie.insert(path, j, pathErrorCheckOnly);
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
    if (pathErrorCheckOnly) {
      continue;
    }
    handlerData[j] = handlers.map(([h, paramCount]) => {
      const paramIndexMap = /* @__PURE__ */ Object.create(null);
      paramCount -= 1;
      for (; paramCount >= 0; paramCount--) {
        const [key, value] = paramAssoc[paramCount];
        paramIndexMap[key] = value;
      }
      return [h, paramIndexMap];
    });
  }
  const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
  for (let i = 0, len = handlerData.length; i < len; i++) {
    for (let j = 0, len2 = handlerData[i].length; j < len2; j++) {
      const map = handlerData[i][j]?.[1];
      if (!map) {
        continue;
      }
      const keys = Object.keys(map);
      for (let k = 0, len3 = keys.length; k < len3; k++) {
        map[keys[k]] = paramReplacementMap[map[keys[k]]];
      }
    }
  }
  const handlerMap = [];
  for (const i in indexReplacementMap) {
    handlerMap[i] = handlerData[indexReplacementMap[i]];
  }
  return [regexp, handlerMap, staticMap];
}
function findMiddleware(middleware, path) {
  if (!middleware) {
    return void 0;
  }
  for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) {
    if (buildWildcardRegExp(k).test(path)) {
      return [...middleware[k]];
    }
  }
  return void 0;
}
var RegExpRouter = class {
  name = "RegExpRouter";
  #middleware;
  #routes;
  constructor() {
    this.#middleware = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
    this.#routes = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
  }
  add(method, path, handler) {
    const middleware = this.#middleware;
    const routes = this.#routes;
    if (!middleware || !routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    if (!middleware[method]) {
      ;
      [middleware, routes].forEach((handlerMap) => {
        handlerMap[method] = /* @__PURE__ */ Object.create(null);
        Object.keys(handlerMap[METHOD_NAME_ALL]).forEach((p) => {
          handlerMap[method][p] = [...handlerMap[METHOD_NAME_ALL][p]];
        });
      });
    }
    if (path === "/*") {
      path = "*";
    }
    const paramCount = (path.match(/\/:/g) || []).length;
    if (/\*$/.test(path)) {
      const re = buildWildcardRegExp(path);
      if (method === METHOD_NAME_ALL) {
        Object.keys(middleware).forEach((m) => {
          middleware[m][path] ||= findMiddleware(middleware[m], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
        });
      } else {
        middleware[method][path] ||= findMiddleware(middleware[method], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
      }
      Object.keys(middleware).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(middleware[m]).forEach((p) => {
            re.test(p) && middleware[m][p].push([handler, paramCount]);
          });
        }
      });
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(routes[m]).forEach(
            (p) => re.test(p) && routes[m][p].push([handler, paramCount])
          );
        }
      });
      return;
    }
    const paths = checkOptionalParameter(path) || [path];
    for (let i = 0, len = paths.length; i < len; i++) {
      const path2 = paths[i];
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          routes[m][path2] ||= [
            ...findMiddleware(middleware[m], path2) || findMiddleware(middleware[METHOD_NAME_ALL], path2) || []
          ];
          routes[m][path2].push([handler, paramCount - len + i + 1]);
        }
      });
    }
  }
  match = match;
  buildAllMatchers() {
    const matchers = /* @__PURE__ */ Object.create(null);
    Object.keys(this.#routes).concat(Object.keys(this.#middleware)).forEach((method) => {
      matchers[method] ||= this.#buildMatcher(method);
    });
    this.#middleware = this.#routes = void 0;
    clearWildcardRegExpCache();
    return matchers;
  }
  #buildMatcher(method) {
    const routes = [];
    let hasOwnRoute = method === METHOD_NAME_ALL;
    [this.#middleware, this.#routes].forEach((r) => {
      const ownRoute = r[method] ? Object.keys(r[method]).map((path) => [path, r[method][path]]) : [];
      if (ownRoute.length !== 0) {
        hasOwnRoute ||= true;
        routes.push(...ownRoute);
      } else if (method !== METHOD_NAME_ALL) {
        routes.push(
          ...Object.keys(r[METHOD_NAME_ALL]).map((path) => [path, r[METHOD_NAME_ALL][path]])
        );
      }
    });
    if (!hasOwnRoute) {
      return null;
    } else {
      return buildMatcherFromPreprocessedRoutes(routes);
    }
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    this.#routes.push([method, path, handler]);
  }
  match(method, path) {
    if (!this.#routes) {
      throw new Error("Fatal error");
    }
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (; i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length; i2 < len2; i2++) {
          router.add(...routes[i2]);
        }
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue;
        }
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = void 0;
      break;
    }
    if (i === len) {
      throw new Error("Fatal error");
    }
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error("No active router has been determined yet.");
    }
    return this.#routers[0];
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/trie-router/node.js
var emptyParams = /* @__PURE__ */ Object.create(null);
var hasChildren = (children) => {
  for (const _ in children) {
    return true;
  }
  return false;
};
var Node2 = class _Node2 {
  #methods;
  #children;
  #patterns;
  #order = 0;
  #params = emptyParams;
  constructor(method, handler, children) {
    this.#children = children || /* @__PURE__ */ Object.create(null);
    this.#methods = [];
    if (method && handler) {
      const m = /* @__PURE__ */ Object.create(null);
      m[method] = { handler, possibleKeys: [], score: 0 };
      this.#methods = [m];
    }
    this.#patterns = [];
  }
  insert(method, path, handler) {
    this.#order = ++this.#order;
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = [];
    for (let i = 0, len = parts.length; i < len; i++) {
      const p = parts[i];
      const nextP = parts[i + 1];
      const pattern = getPattern(p, nextP);
      const key = Array.isArray(pattern) ? pattern[0] : p;
      if (key in curNode.#children) {
        curNode = curNode.#children[key];
        if (pattern) {
          possibleKeys.push(pattern[1]);
        }
        continue;
      }
      curNode.#children[key] = new _Node2();
      if (pattern) {
        curNode.#patterns.push(pattern);
        possibleKeys.push(pattern[1]);
      }
      curNode = curNode.#children[key];
    }
    curNode.#methods.push({
      [method]: {
        handler,
        possibleKeys: possibleKeys.filter((v, i, a) => a.indexOf(v) === i),
        score: this.#order
      }
    });
    return curNode;
  }
  #pushHandlerSets(handlerSets, node, method, nodeParams, params) {
    for (let i = 0, len = node.#methods.length; i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m[METHOD_NAME_ALL];
      const processedSet = {};
      if (handlerSet !== void 0) {
        handlerSet.params = /* @__PURE__ */ Object.create(null);
        handlerSets.push(handlerSet);
        if (nodeParams !== emptyParams || params && params !== emptyParams) {
          for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
            const key = handlerSet.possibleKeys[i2];
            const processed = processedSet[handlerSet.score];
            handlerSet.params[key] = params?.[key] && !processed ? params[key] : nodeParams[key] ?? params?.[key];
            processedSet[handlerSet.score] = true;
          }
        }
      }
    }
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    const curNode = this;
    let curNodes = [curNode];
    const parts = splitPath(path);
    const curNodesQueue = [];
    const len = parts.length;
    let partOffsets = null;
    for (let i = 0; i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length; j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"]) {
              this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
            }
            this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
          } else {
            tempNodes.push(nextNode);
          }
        }
        for (let k = 0, len3 = node.#patterns.length; k < len3; k++) {
          const pattern = node.#patterns[k];
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (pattern === "*") {
            const astNode = node.#children["*"];
            if (astNode) {
              this.#pushHandlerSets(handlerSets, astNode, method, node.#params);
              astNode.#params = params;
              tempNodes.push(astNode);
            }
            continue;
          }
          const [key, name, matcher] = pattern;
          if (!part && !(matcher instanceof RegExp)) {
            continue;
          }
          const child = node.#children[key];
          if (matcher instanceof RegExp) {
            if (partOffsets === null) {
              partOffsets = new Array(len);
              let offset = path[0] === "/" ? 1 : 0;
              for (let p = 0; p < len; p++) {
                partOffsets[p] = offset;
                offset += parts[p].length + 1;
              }
            }
            const restPathString = path.substring(partOffsets[i]);
            const m = matcher.exec(restPathString);
            if (m) {
              params[name] = m[0];
              this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
              if (hasChildren(child.#children)) {
                child.#params = params;
                const componentCount = m[0].match(/\//)?.length ?? 0;
                const targetCurNodes = curNodesQueue[componentCount] ||= [];
                targetCurNodes.push(child);
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            params[name] = part;
            if (isLast) {
              this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
              if (child.#children["*"]) {
                this.#pushHandlerSets(
                  handlerSets,
                  child.#children["*"],
                  method,
                  params,
                  node.#params
                );
              }
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      const shifted = curNodesQueue.shift();
      curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
    }
    if (handlerSets.length > 1) {
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    }
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
  name = "TrieRouter";
  #node;
  constructor() {
    this.#node = new Node2();
  }
  add(method, path, handler) {
    const results = checkOptionalParameter(path);
    if (results) {
      for (let i = 0, len = results.length; i < len; i++) {
        this.#node.insert(method, results[i], handler);
      }
      return;
    }
    this.#node.insert(method, path, handler);
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
};

// kbdb/node_modules/.pnpm/hono@4.12.23/node_modules/hono/dist/hono.js
var Hono2 = class extends Hono {
  /**
   * Creates an instance of the Hono class.
   *
   * @param options - Optional configuration options for the Hono instance.
   */
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({
      routers: [new RegExpRouter(), new TrieRouter()]
    });
  }
};

// kbdb/src/index.ts
init_transient_error();

// kbdb/src/actions/speedometer.ts
init_front_stats();
init_record_crud();
init_maintenance_quota();
init_brake_settings();
init_port();
init_brake_settings();
var FREE_TIER_DAILY_ROWS_WRITTEN = 1e5;
var FREE_TIER_DAILY_ROWS_READ = 5e6;
var PAID_MONTHLY_INCLUDED_ROWS_READ = 25e9;
var PAID_MONTHLY_INCLUDED_ROWS_WRITTEN = 5e7;
var OP_CEILING_FRACTION = 0.05;
var OP_GLOBAL_WRITE_CEILING = FREE_TIER_DAILY_ROWS_WRITTEN * OP_CEILING_FRACTION;
var OP_GLOBAL_READ_CEILING = FREE_TIER_DAILY_ROWS_READ * OP_CEILING_FRACTION;
var SAFETY_FACTOR = 3;
var CARD_WRITE_BUDGET = 800;
var DEFAULT_CEILING = {
  write: OP_GLOBAL_WRITE_CEILING,
  read: OP_GLOBAL_READ_CEILING,
  normalWrite: OP_GLOBAL_WRITE_CEILING,
  basis: "\u5168\u57DF\u4E0A\u9650\uFF1A\u514D\u8CBB\u65B9\u6848\u55AE\u65E5\u984D\u5EA6\u7684 5%"
};
var SINGLE_WRITE = {
  write: CARD_WRITE_BUDGET * SAFETY_FACTOR,
  // 2,400
  read: OP_GLOBAL_READ_CEILING,
  normalWrite: CARD_WRITE_BUDGET,
  basis: `\u4E00\u6B21\u5BEB\u5165\uFF1A\u4E00\u6574\u5F35\u5361\u7684\u91CF\uFF08${CARD_WRITE_BUDGET} \u5217\uFF0Ccard-rows-written-gate\uFF09\xD7 ${SAFETY_FACTOR}`
};
var DECLARED_MAINTENANCE = {
  write: DEFAULT_FTS_BACKFILL_RESERVE,
  // 10,500
  read: OP_GLOBAL_READ_CEILING,
  normalWrite: DEFAULT_FTS_BACKFILL_RESERVE,
  basis: `\u80CC\u666F\u7DAD\u8B77\uFF1A\u55AE\u6B21\u6279\u91CF\u4E0A\u9650\uFF08FTS \u88DC\u7D22\u5F15\u4E00\u6279\uFF0Bbookkeeping\uFF1D${DEFAULT_FTS_BACKFILL_RESERVE} \u5217\uFF0Cmaintenance-quota.ts\uFF09`
};
var OP_CEILINGS = {
  "POST /entries": SINGLE_WRITE,
  "PUT /entries/:id": SINGLE_WRITE,
  "PATCH /entries/:id": SINGLE_WRITE,
  "POST /records": SINGLE_WRITE,
  "PATCH /records/:id": SINGLE_WRITE,
  "POST /entries/fts-backfill": DECLARED_MAINTENANCE,
  "POST /entries/backfill-library": DECLARED_MAINTENANCE,
  "POST /embed/backfill": DECLARED_MAINTENANCE,
  "POST /embed/reconcile": DECLARED_MAINTENANCE,
  "POST /embed/sync": DECLARED_MAINTENANCE,
  // 開欄位值索引（0016）：一次回填 ≤1000 筆 record × 開的格數 × 3 列（表＋兩支索引），AHub 一次開 ≤3 格 ⇒ ≤9,000 列
  "POST /records/field-index": DECLARED_MAINTENANCE
};
function ceilingFor(op) {
  return OP_CEILINGS[op] ?? DEFAULT_CEILING;
}
var OP_LABELS = {
  "POST /entries": "\u5BEB\u5165\u4E00\u6BB5\u77E5\u8B58",
  "PUT /entries/:id": "\u8986\u5BEB\u4E00\u7B46\u8CC7\u6599",
  "PATCH /entries/:id": "\u4FEE\u6539\u4E00\u7B46\u8CC7\u6599",
  "POST /records": "\u5BEB\u5165\u4E00\u7B46\u8A18\u9304\uFF08\u4F8B\u5982\u95DC\u4FC2\uFF09",
  "PATCH /records/:id": "\u4FEE\u6539\u4E00\u7B46\u8A18\u9304",
  "GET /entries/search": "\u641C\u5C0B",
  "PATCH /entries/deprecate-by-library": "\u4E0B\u67B6\u4E00\u6574\u500B\u5EAB",
  "POST /entries/fts-backfill": "\u88DC\u641C\u5C0B\u7D22\u5F15",
  "POST /entries/backfill-library": "\u88DC\u6A19\u5EAB",
  "POST /embed/backfill": "\u88DC\u5411\u91CF",
  "POST /embed/reconcile": "\u5411\u91CF\u4E16\u4EE3\u6838\u5C0D",
  "POST /embed/sync": "\u63DB\u7D22\u5F15\u5F8C\u91CD\u5D4C\u5411\u91CF",
  "POST /records/field-index": "\u958B\u6B04\u4F4D\u503C\u7D22\u5F15",
  "POST /map/recompute": "\u91CD\u7B97\u85CF\u66F8\u5730\u5716",
  "POST /graph/canonicalize-entities": "\u6574\u4F75\u5716\u4E0A\u7684\u540C\u540D\u7BC0\u9EDE",
  "POST /execution-log/cleanup": "\u6E05\u7406\u904E\u671F\u57F7\u884C\u7D00\u9304",
  [`DAILY writes`]: "\u4ECA\u5929\u5168\u90E8\u7684\u5BEB\u5165",
  [`DAILY reads`]: "\u4ECA\u5929\u5168\u90E8\u7684\u8B80\u53D6"
};
function opLabel(op) {
  return OP_LABELS[op] ?? op;
}
var LITERAL_SEGMENTS = /* @__PURE__ */ new Set([
  "entries",
  "templates",
  "sheets",
  "records",
  "recipe-stats",
  "execution-log",
  "embed",
  "map",
  "graph",
  "maintenance",
  "usage-brakes",
  "usage",
  "health",
  "notified",
  "libraries",
  "library-cards",
  "library-stats",
  "search",
  "deprecate-by-library",
  "backfill-library",
  "status",
  "fts-backfill",
  "record",
  "latest",
  "retention",
  "cleanup",
  "backfill",
  "reconcile",
  "selftest",
  "sync",
  "expected",
  "canonicalize-entities",
  "neighbors",
  "select",
  "recompute",
  "narrative",
  "triplet-stats",
  "by-template",
  "by-source",
  "relation-orphans",
  "release",
  "field-index"
]);
function opKey(method, path) {
  const segs = path.split("/").filter(Boolean).map((s) => LITERAL_SEGMENTS.has(s) ? s : ":id");
  return `${method.toUpperCase()} /${segs.join("/")}`;
}
function isWriteSql(sql) {
  return /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i.test(sql);
}
var DAILY_WARN_PERCENTS = [20, 50, 80];
function utcDay2(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}
var odo = { day: utcDay2(), written: 0, read: 0, pendingWritten: 0, pendingRead: 0, lastFlushAt: 0 };
var odoEnsuredDay = null;
function rollDay(now = Date.now()) {
  const d = utcDay2(now);
  if (odo.day !== d) odo = { day: d, written: 0, read: 0, pendingWritten: 0, pendingRead: 0, lastFlushAt: 0 };
}
function todayUsage(now = Date.now()) {
  rollDay(now);
  return { day: odo.day, written: odo.written + odo.pendingWritten, read: odo.read + odo.pendingRead };
}
var monthBase = null;
var MONTH_BASE_CACHE_MS = 5 * 6e4;
var planProof = null;
var planProbing = null;
var PLAN_PROBE_COOLDOWN_MS = 5 * 6e4;
async function defaultPlanProbe(db) {
  const r = await db.all("SELECT id FROM entries LIMIT 1");
  return Array.isArray(r.results);
}
async function ensurePlanProof(db, probe, now = Date.now(), knownWritten = 0) {
  const today = todayUsage(now);
  if (today.read < FREE_TIER_DAILY_ROWS_READ && Math.max(today.written, knownWritten) < FREE_TIER_DAILY_ROWS_WRITTEN) return;
  const month = utcDay2(now).slice(0, 7);
  if (planProof && planProof.month === month && (planProof.paid || now - planProof.at < PLAN_PROBE_COOLDOWN_MS)) return;
  if (planProbing) return planProbing;
  planProbing = (async () => {
    let ok = false;
    try {
      ok = await (probe ? probe() : defaultPlanProbe(db));
    } catch {
      ok = false;
    }
    planProof = { month, paid: ok, at: now, usedRead: today.read, usedWritten: Math.max(today.written, knownWritten) };
  })().finally(() => {
    planProbing = null;
  });
  return planProbing;
}
function nextMonthStart(now) {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
}
var monthInflight = null;
async function loadMonthBase(db, now = Date.now()) {
  const day = utcDay2(now);
  if (monthBase && monthBase.day === day && now - monthBase.at < MONTH_BASE_CACHE_MS) return monthBase;
  if (monthInflight) return monthInflight;
  const p = readMonthBase(db, now, day).finally(() => {
    monthInflight = null;
  });
  monthInflight = p;
  return p;
}
async function readMonthBase(db, now, day) {
  const month = day.slice(0, 7);
  const dom = Number(day.slice(8, 10));
  const ids = Array.from({ length: dom - 1 }, (_, i) => usageDayRecordId(`${month}-${String(i + 1).padStart(2, "0")}`));
  const recs = ids.length ? await getRecords(db, ids) : [];
  let w = 0;
  let r = 0;
  let days = 0;
  let exceeded = false;
  for (const rec of recs) {
    const dw = Number(rec.values.rows_written ?? 0);
    const dr = Number(rec.values.rows_read ?? 0);
    days += 1;
    w += dw;
    r += dr;
    if (dw > FREE_TIER_DAILY_ROWS_WRITTEN || dr > FREE_TIER_DAILY_ROWS_READ) exceeded = true;
  }
  monthBase = { day, at: now, r, w, days, exceeded };
  return monthBase;
}
function warmBrakeState(db) {
  if (brakeKnownDisabled()) return;
  void recentBrakes(db).catch(() => void 0);
  void loadMonthBase(db).catch(() => void 0);
}
function monthBaseSnapshot(now = Date.now()) {
  return monthBase && monthBase.day === utcDay2(now) ? monthBase : null;
}
function judgePlan(now = Date.now()) {
  const today = todayUsage(now);
  const base = monthBaseSnapshot(now);
  const proof = planProof && planProof.month === utcDay2(now).slice(0, 7) ? planProof : null;
  if (proof?.paid) {
    return {
      plan: "paid",
      period: "month",
      limitRead: PAID_MONTHLY_INCLUDED_ROWS_READ,
      limitWritten: PAID_MONTHLY_INCLUDED_ROWS_WRITTEN,
      usedRead: (base?.r ?? 0) + today.read,
      usedWritten: (base?.w ?? 0) + today.written,
      reason: `\u4ED8\u8CBB\u65B9\u6848\u6BCF\u6708\u5167\u542B\u984D\u5EA6\uFF08\u8B80 ${n(PAID_MONTHLY_INCLUDED_ROWS_READ)}\uFF0F\u5BEB ${n(PAID_MONTHLY_INCLUDED_ROWS_WRITTEN)} \u5217\uFF09\uFF1A\u7528\u91CF\u5230\u4E86\u514D\u8CBB\u6BCF\u65E5\u7DDA\uFF08\u8B80 ${n(proof.usedRead)}\uFF0F\u5BEB ${n(proof.usedWritten)} \u5217\uFF0C\u7DDA\u662F\u8B80 ${n(FREE_TIER_DAILY_ROWS_READ)}\uFF0F\u5BEB ${n(FREE_TIER_DAILY_ROWS_WRITTEN)}\uFF09\u6642\uFF0C\u8CC7\u6599\u5EAB\u4ECD\u80AF\u670D\u52D9\u63A2\u6E2C\u67E5\u8A62\uFF08\u514D\u8CBB\u5E33\u865F Cloudflare \u6703\u62D2\u7D55\uFF09\uFF0C\u6240\u4EE5\u5224\u65B7\u662F\u4ED8\u8CBB\u65B9\u6848`,
      resetAt: nextMonthStart(now).toISOString()
    };
  }
  return {
    plan: "free",
    period: "day",
    limitRead: FREE_TIER_DAILY_ROWS_READ,
    limitWritten: FREE_TIER_DAILY_ROWS_WRITTEN,
    usedRead: today.read,
    usedWritten: today.written,
    reason: `\u514D\u8CBB\u65B9\u6848\u6BCF\u65E5\u984D\u5EA6\uFF08\u5BEB\u5165 ${n(FREE_TIER_DAILY_ROWS_WRITTEN)} \u5217\uFF0F\u8B80\u53D6 ${n(FREE_TIER_DAILY_ROWS_READ)} \u5217\uFF09\uFF1A\u5224\u65B7\u4E0D\u51FA\u65B9\u6848\u2014\u2014` + (proof ? "\u7528\u91CF\u5230\u4E86\u514D\u8CBB\u6BCF\u65E5\u7DDA\u6642\uFF0C\u63A2\u6E2C\u67E5\u8A62\u88AB\u8CC7\u6599\u5EAB\u62D2\u7D55\u6216\u5931\u6557\uFF0C\u6C92\u6709\u8B49\u64DA\u53EF\u8B49\u660E\u662F\u4ED8\u8CBB\uFF0C\u6240\u4EE5\u7167\u514D\u8CBB\u7DDA\uFF085 \u5206\u9418\u5F8C\u518D\u63A2\u6E2C\uFF09" : "\u7528\u91CF\u9084\u6C92\u5230\u514D\u8CBB\u6BCF\u65E5\u7DDA\uFF0C\u6C92\u6709\u8B49\u64DA\u53EF\u8B49\u660E\u662F\u4ED8\u8CBB\uFF0C\u6240\u4EE5\u7167\u514D\u8CBB\u7DDA\uFF1B\u7528\u91CF\u5230\u7DDA\u6642\u6703\u81EA\u52D5\u63A2\u6E2C\u4E00\u6B21"),
    resetAt: nextQuotaReset(now).toISOString()
  };
}
var ESSENTIAL_HEADER = "X-Arcrun-Essential";
var ESSENTIAL_DAILY_WRITES = 5e3;
var ESSENTIAL_DAILY_READS = 15e4;
var ESSENTIAL_PREFIXES = ["/records", "/templates", "/entries"];
var essentialUse = { day: utcDay2(), written: 0, read: 0 };
function rollEssential(now = Date.now()) {
  const d = utcDay2(now);
  if (essentialUse.day !== d) essentialUse = { day: d, written: 0, read: 0 };
}
function essentialReserveApplies(path, headerValue) {
  if (headerValue !== "account") return false;
  if (!ESSENTIAL_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  rollEssential();
  return essentialUse.written < ESSENTIAL_DAILY_WRITES && essentialUse.read < ESSENTIAL_DAILY_READS;
}
function addEssentialUse(written, read) {
  rollEssential();
  essentialUse.written += written;
  essentialUse.read += read;
}
function essentialUsageToday() {
  rollEssential();
  return { ...essentialUse, limit_written: ESSENTIAL_DAILY_WRITES, limit_read: ESSENTIAL_DAILY_READS };
}
function newTally(op) {
  return {
    op,
    ceiling: ceilingFor(op),
    rowsRead: 0,
    rowsWritten: 0,
    statements: 0,
    top: null,
    over: false,
    blocked: false,
    dailyBlocked: null,
    dailyReleased: { writes: false, reads: false },
    plan: null
  };
}
var UsageBrakeError = class extends Error {
  constructor(tally) {
    super(`usage brake: ${tally.op} \u5DF2\u5BEB ${tally.rowsWritten} \u5217\uFF0F\u8B80 ${tally.rowsRead} \u5217`);
    this.tally = tally;
    this.name = "UsageBrakeError";
  }
  tally;
};
function isOver(t) {
  return t.rowsWritten >= t.ceiling.write || t.rowsRead >= t.ceiling.read;
}
function add(t, sql, meta) {
  const w = Number(meta?.rows_written ?? 0);
  const r = Number(meta?.rows_read ?? 0);
  t.rowsWritten += w;
  t.rowsRead += r;
  t.statements += 1;
  rollDay();
  odo.pendingWritten += w;
  odo.pendingRead += r;
  if (!t.top || w > t.top.rowsWritten || w === t.top.rowsWritten && r > t.top.rowsRead) {
    t.top = { sql: sql.replace(/\s+/g, " ").trim().slice(0, 200), rowsWritten: w, rowsRead: r };
  }
  if (r > 0 && (!t.topRead || r > t.topRead.rowsRead)) {
    t.topRead = { sql: sql.replace(/\s+/g, " ").trim().slice(0, 200), rowsRead: r };
  }
  if (isOver(t)) t.over = true;
}
var HEAVY_READ_ROWS = 1e3;
var HEAVY_RING_MAX = 200;
var heavyRing = [];
var TEMPLATE_AFTER = /* @__PURE__ */ new Set(["by-source", "by-template"]);
var NAME_RE = /^[\w.\-:@\u4e00-\u9fff]{1,80}$/;
function describeHeavyRequest(method, path, query) {
  const segs = path.split("/").filter(Boolean);
  let template = null;
  const shape = segs.map((sg, i) => {
    if (LITERAL_SEGMENTS.has(sg)) return sg;
    if (i > 0 && TEMPLATE_AFTER.has(segs[i - 1])) {
      try {
        template = decodeURIComponent(sg);
      } catch {
        template = sg;
      }
      return ":template";
    }
    return ":id";
  });
  const qt = query.get("template");
  if (!template && qt && NAME_RE.test(qt)) template = qt;
  if (template && !NAME_RE.test(template)) template = null;
  const fields = [query.get("field"), ...(query.get("fields") ?? "").split(",")].map((x) => (x ?? "").trim()).filter((x) => x && NAME_RE.test(x)).slice(0, 10);
  return {
    op: opKey(method, path),
    method: method.toUpperCase(),
    path_shape: `/${shape.join("/")}`,
    template,
    fields: [...new Set(fields)],
    query_keys: [.../* @__PURE__ */ new Set([...query.keys()])].slice(0, 20)
  };
}
function noteHeavyRequest(t, info, caller, status, now = Date.now()) {
  if (t.rowsRead < HEAVY_READ_ROWS) return null;
  const rec = {
    at: new Date(now).toISOString(),
    ...info,
    caller,
    status,
    rows_read: t.rowsRead,
    rows_written: t.rowsWritten,
    statements: t.statements,
    d1_ms: t.d1Ms ?? 0,
    d1_calls: t.d1Calls ?? 0,
    top_read_sql: t.topRead?.sql ?? null,
    top_read_rows: t.topRead?.rowsRead ?? null
  };
  heavyRing.push(rec);
  if (heavyRing.length > HEAVY_RING_MAX) heavyRing.shift();
  try {
    console.warn(`[kbdb heavy-read] ${JSON.stringify(rec)}`);
  } catch {
  }
  return rec;
}
function listHeavyRequests(limit = 50) {
  return heavyRing.slice(-limit).reverse();
}
function noteD1(t, t0) {
  t.d1Calls = (t.d1Calls ?? 0) + 1;
  t.d1Ms = (t.d1Ms ?? 0) + (Date.now() - t0);
}
function guard(t, sqls) {
  if (isOver(t)) {
    t.over = true;
    t.blocked = true;
    throw new UsageBrakeError(t);
  }
  const j = judgePlan();
  t.plan = j;
  if (j.usedRead >= j.limitRead && !t.dailyReleased.reads) {
    t.dailyBlocked = "reads";
    throw new UsageBrakeError(t);
  }
  if (j.usedWritten >= j.limitWritten && !t.dailyReleased.writes && sqls.some(isWriteSql)) {
    t.dailyBlocked = "writes";
    throw new UsageBrakeError(t);
  }
}
function releaseDailyWriteBrakeIfSystemOwner(env, ownerId) {
  if (!isSystemAssetOwner(ownerId)) return;
  const t = env.__kbdbTally;
  if (t) t.dailyReleased.writes = true;
}
function scanWatch(t, sql, meta, returned) {
  try {
    noteStatement(sql, Number(meta?.rows_read ?? 0), returned, t.caller ?? "unknown");
  } catch {
  }
}
function meterDb(db, t) {
  const port = {
    [SQL_PORT]: true,
    info: db.info,
    async all(sql, params) {
      guard(t, [sql]);
      const t0 = Date.now();
      const r = await db.all(sql, params);
      noteD1(t, t0);
      add(t, sql, r.meta);
      scanWatch(t, sql, r.meta, r.results?.length ?? 0);
      return r;
    },
    async run(sql, params) {
      guard(t, [sql]);
      const t0 = Date.now();
      const r = await db.run(sql, params);
      noteD1(t, t0);
      add(t, sql, r.meta);
      return r;
    },
    async first(sql, params) {
      guard(t, [sql]);
      const t0 = Date.now();
      const r = await db.all(sql, params);
      noteD1(t, t0);
      add(t, sql, r.meta);
      scanWatch(t, sql, r.meta, r.results?.length ?? 0);
      return r.results?.[0] ?? null;
    },
    async batch(stmts) {
      guard(t, stmts.map((x) => x.sql));
      const t0 = Date.now();
      const results = await db.batch(stmts);
      noteD1(t, t0);
      results.forEach((r, i) => {
        add(t, stmts[i].sql, r.meta);
        scanWatch(t, stmts[i].sql, r.meta, r.results?.length ?? 0);
      });
      return results;
    }
  };
  return port;
}
var USAGE_DAY_TEMPLATE_ID = "tpl-usage-day";
var USAGE_DAY_SLOTS = ["day", "rows_written", "rows_read", "warned_percent"];
function usageDayRecordId(day) {
  return `usage_day_${day}`;
}
async function ensureTemplate(db, id, name, description, slots) {
  const tpl = await getTemplate(db, id);
  if (tpl) {
    const have = JSON.parse(tpl.slots_json);
    if (slots.every((s) => have.includes(s))) return;
    await updateTemplate(db, id, { slots: [.../* @__PURE__ */ new Set([...have, ...slots])] });
    return;
  }
  await createTemplate(db, { id, name, description, slots, created_by: "kbdb-speedometer" }, { skipShapeGate: true });
}
async function ensureUsageDay(db, day) {
  if (odoEnsuredDay === day) return;
  await ensureTemplate(
    db,
    USAGE_DAY_TEMPLATE_ID,
    "usage_day",
    "\u6BCF\u65E5\u7528\u91CF\u91CC\u7A0B\u8868\uFF08inkstone/InkStoneCo#147\uFF09\uFF1AKBDB \u9598\u53E3\u81EA\u5DF1\u7B97\u7684\u4ECA\u5929\u8B80\u5BEB\u5217\u6578\uFF0C\u5C0D\u7167\u514D\u8CBB\u65B9\u6848\u6BCF\u65E5\u984D\u5EA6\u3002",
    USAGE_DAY_SLOTS
  );
  await createRecord(db, {
    template: USAGE_DAY_TEMPLATE_ID,
    record_id: usageDayRecordId(day),
    derived_cell_ids: true,
    owner_id: null,
    values: { day, rows_written: "0", rows_read: "0", warned_percent: "0" }
  });
  odoEnsuredDay = day;
}
async function flushOdometer(db, now = Date.now()) {
  rollDay(now);
  odo.lastFlushAt = now;
  const day = odo.day;
  const w = odo.pendingWritten;
  const r = odo.pendingRead;
  if (w === 0 && r === 0) return null;
  odo.pendingWritten = 0;
  odo.pendingRead = 0;
  try {
    await ensureUsageDay(db, day);
    const rid = usageDayRecordId(day);
    const wId = derivedCellIds(rid, "rows_written").value;
    const rId = derivedCellIds(rid, "rows_read").value;
    const res = await db.batch([
      { sql: `UPDATE entries SET content = CAST(content AS INTEGER) + ? WHERE id = ? RETURNING content`, params: [w, wId] },
      { sql: `UPDATE entries SET content = CAST(content AS INTEGER) + ? WHERE id = ? RETURNING content`, params: [r, rId] }
    ]);
    let selfW = 0;
    let selfR = 0;
    for (const x of res) {
      selfW += Number(x.meta?.rows_written ?? 0);
      selfR += Number(x.meta?.rows_read ?? 0);
    }
    odo.pendingWritten += selfW;
    odo.pendingRead += selfR;
    odo.written = Number(res[0].results?.[0]?.content ?? odo.written + w);
    odo.read = Number(res[1].results?.[0]?.content ?? odo.read + r);
    const pct = judgePlan(now).plan === "paid" ? 0 : Math.floor(Math.max(odo.written / FREE_TIER_DAILY_ROWS_WRITTEN, odo.read / FREE_TIER_DAILY_ROWS_READ) * 100);
    const level = [...DAILY_WARN_PERCENTS, 100].filter((p) => pct >= p).pop() ?? null;
    let crossed = null;
    if (level !== null) {
      const warnId = derivedCellIds(rid, "warned_percent").value;
      const u = await db.run(`UPDATE entries SET content = ? WHERE id = ? AND CAST(content AS INTEGER) < ?`, [String(level), warnId, level]);
      odo.pendingWritten += Number(u.meta?.rows_written ?? 0);
      odo.pendingRead += Number(u.meta?.rows_read ?? 0);
      if (Number(u.meta?.changes ?? 0) > 0) crossed = level;
    }
    return { day, written: odo.written, read: odo.read, crossedPercent: crossed, selfWritten: selfW, selfRead: selfR };
  } catch (e) {
    odo.pendingWritten += w;
    odo.pendingRead += r;
    console.warn("[kbdb speedometer] odometer flush failed", e);
    return null;
  }
}
var ODOMETER_FLUSH_DELAY_MS = 72e5;
var ODOMETER_MAX_PENDING_WRITTEN = 2e3;
var ODOMETER_MAX_PENDING_READ = 1e5;
function odometerDueForFlush(now = Date.now()) {
  if (odo.pendingWritten <= 0 && odo.pendingRead <= 0) return false;
  if (odo.pendingWritten >= ODOMETER_MAX_PENDING_WRITTEN) return true;
  if (odo.pendingRead >= ODOMETER_MAX_PENDING_READ) return true;
  return now - odo.lastFlushAt >= ODOMETER_FLUSH_DELAY_MS;
}
function projectExhaustion(used, limit, now = Date.now()) {
  const dayStart = Date.parse(`${utcDay2(now)}T00:00:00Z`);
  const elapsed = Math.max(6e4, now - dayStart);
  if (used <= 0) return null;
  if (used >= limit) return new Date(now).toISOString();
  const eta = dayStart + limit / used * elapsed;
  return eta < nextQuotaReset(now).getTime() ? new Date(eta).toISOString() : null;
}
var BRAKE_TEMPLATE_ID = "tpl-usage-brake";
var BRAKE_SLOTS = [
  "kind",
  // brake（剎住了）／warning（今天用量過門檻，只提醒）
  "op",
  // 操作代號，例如 POST /entries；每日那種是 DAILY writes／DAILY reads
  "op_label",
  // 人話
  "caller",
  // 誰打的（X-Arcrun-Caller；執行器帶 workflow:<名字>）
  "rows_written",
  "rows_read",
  "statements",
  "ceiling_write",
  "ceiling_read",
  "basis",
  // 上限的依據
  "top_sql",
  // 寫最多的那一句（只有 SQL 樣式，不含綁定值）
  "blocked",
  // 'true'＝有語句被擋下沒送出；'false'＝越線的那一句已經做完
  "tripped_at",
  // ISO
  "release_at",
  // ISO：自動放行（下一次 00:00 UTC＝台北 08:00）
  "released_at",
  // ISO：手動放行
  "released_by",
  "notified_at",
  // ISO：通知已送出（執行器 tick 填）
  "message"
  // 給人看的整句話
];
function toBrake(r, now) {
  const v = r.values;
  const releasedAt = v.released_at || null;
  const releaseAt = v.release_at || "";
  const kind = v.kind === "warning" ? "warning" : "brake";
  const active = kind === "brake" && !releasedAt && (!releaseAt || Date.parse(releaseAt) > now);
  return {
    id: r.record_id,
    kind,
    op: v.op ?? "",
    op_label: v.op_label ?? "",
    caller: v.caller ?? "",
    rows_written: Number(v.rows_written ?? 0),
    rows_read: Number(v.rows_read ?? 0),
    ceiling_write: Number(v.ceiling_write ?? 0),
    ceiling_read: Number(v.ceiling_read ?? 0),
    basis: v.basis ?? "",
    top_sql: v.top_sql ?? "",
    blocked: v.blocked === "true",
    tripped_at: v.tripped_at ?? "",
    release_at: releaseAt,
    released_at: releasedAt,
    released_by: v.released_by || null,
    notified_at: v.notified_at || null,
    message: v.message ?? "",
    active
  };
}
function nextQuotaReset(now) {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
}
function taipeiClock(iso) {
  const d = new Date(Date.parse(iso) + 8 * 36e5);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${mi}\uFF08\u53F0\u5317\uFF09`;
}
var n = (x) => x.toLocaleString("en-US");
function brakeMessage(t, caller, releaseAt, id) {
  const release = `\u5728 Portal\u300C\u7BA1\u7406\u300D\u9801\u7684\u300C\u6BCF\u65E5\u984D\u5EA6\u524E\u8ECA\u300D\u6309\u300C\u653E\u884C\u300D\uFF0C\u6216\u547C\u53EB POST /usage-brakes/${id}/release`;
  if (t.dailyBlocked) {
    const j = t.plan ?? judgePlan();
    const stops = t.dailyBlocked === "writes" ? "\u5BEB\u5165\u5148\u505C\u3001\u8B80\u53D6\u7167\u5E38" : "\u8B80\u5BEB\u90FD\u5148\u505C";
    if (j.plan === "paid") {
      const what3 = t.dailyBlocked === "writes" ? `\u672C\u6708\u5168\u90E8\u7684\u5BEB\u5165\u5DF2\u7D93\u5230 ${n(j.limitWritten)} \u5217\uFF08\u4ED8\u8CBB\u65B9\u6848\u4E00\u500B\u6708\u7684\u5167\u542B\u984D\u5EA6\uFF09` : `\u672C\u6708\u5168\u90E8\u7684\u8B80\u53D6\u5DF2\u7D93\u5230 ${n(j.limitRead)} \u5217\uFF08\u4ED8\u8CBB\u65B9\u6848\u4E00\u500B\u6708\u7684\u5167\u542B\u984D\u5EA6\uFF09`;
      return `\u5DF2\u81EA\u52D5\u524E\u8ECA\uFF1A${what3}\u3002\u9019\u500B\u5E33\u865F\u5224\u65B7\u662F\u4ED8\u8CBB\u65B9\u6848\uFF0C\u524E\u8ECA\u7DDA\u7167\u4ED8\u8CBB\u5167\u542B\u984D\u5EA6\u8D70\uFF0C\u518D\u7528\u4E0B\u53BB\u5C31\u958B\u59CB\u8A08\u8CBB\uFF0C${stops}\uFF0C${taipeiClock(releaseAt)} \u984D\u5EA6\u91CD\u7F6E\u6642\u81EA\u52D5\u6062\u5FA9\uFF1B\u8981\u63D0\u65E9\u6062\u5FA9\uFF08\u63A5\u53D7\u8D85\u51FA\u7684\u90E8\u5206\u8A08\u8CBB\uFF09\uFF0C${release}\u3002`;
    }
    const what2 = t.dailyBlocked === "writes" ? `\u4ECA\u5929\u5168\u90E8\u7684\u5BEB\u5165\u5DF2\u7D93\u5230 ${n(FREE_TIER_DAILY_ROWS_WRITTEN)} \u5217\uFF08\u514D\u8CBB\u65B9\u6848\u4E00\u5929\u7684\u4E0A\u9650\uFF09` : `\u4ECA\u5929\u5168\u90E8\u7684\u8B80\u53D6\u5DF2\u7D93\u5230 ${n(FREE_TIER_DAILY_ROWS_READ)} \u5217\uFF08\u514D\u8CBB\u65B9\u6848\u4E00\u5929\u7684\u4E0A\u9650\uFF09`;
    return `\u5DF2\u81EA\u52D5\u524E\u8ECA\uFF1A${what2}\u3002\u5224\u65B7\u4E0D\u51FA\u9019\u500B\u5E33\u865F\u662F\u4ED8\u8CBB\u65B9\u6848\uFF08\u7528\u91CF\u5230\u514D\u8CBB\u6BCF\u65E5\u7DDA\u6642\u81EA\u52D5\u63A2\u6E2C\u8CC7\u6599\u5EAB\uFF0C\u6C92\u6709\u8B49\u64DA\u53EF\u8B49\u660E\u662F\u4ED8\u8CBB\uFF09\uFF0C\u6240\u4EE5\u7167\u514D\u8CBB\u984D\u5EA6\u505C\u4E0B\u4F86\uFF0C${stops}\uFF0C${taipeiClock(releaseAt)} \u984D\u5EA6\u91CD\u7F6E\u6642\u81EA\u52D5\u6062\u5FA9\uFF1B\u8981\u63D0\u65E9\u6062\u5FA9\uFF0C${release}\u3002`;
  }
  const what = t.rowsWritten >= t.ceiling.write ? t.ceiling.normalWrite < t.ceiling.write ? `\u9019\u4E00\u6B21\u5BEB\u4E86 ${n(t.rowsWritten)} \u5217\uFF08\u9019\u985E\u64CD\u4F5C\u6B63\u5E38\u4E0D\u8D85\u904E ${n(t.ceiling.normalWrite)} \u5217\uFF0C\u55AE\u6B21\u4E0A\u9650 ${n(t.ceiling.write)}\uFF09` : `\u9019\u4E00\u6B21\u5BEB\u4E86 ${n(t.rowsWritten)} \u5217\uFF08\u4EFB\u4F55\u55AE\u4E00\u64CD\u4F5C\u7684\u4E0A\u9650\u662F ${n(t.ceiling.write)} \u5217\uFF1D\u514D\u8CBB\u65B9\u6848\u4E00\u5929\u7684 5%\uFF09` : `\u9019\u4E00\u6B21\u8B80\u4E86 ${n(t.rowsRead)} \u5217\uFF08\u55AE\u6B21\u4E0A\u9650 ${n(t.ceiling.read)}\uFF09`;
  const stopped = t.blocked ? "\u5F8C\u9762\u7684\u6B65\u9A5F\u5DF2\u7D93\u505C\u4E0B\u6C92\u6709\u9001\u51FA" : "\u9019\u4E00\u6B21\u5DF2\u7D93\u505A\u5B8C\uFF0C\u4F46\u540C\u6A23\u7684\u64CD\u4F5C\u5148\u505C\u4F4F";
  return `\u5DF2\u81EA\u52D5\u524E\u8ECA\uFF1A\u300C${opLabel(t.op)}\u300D${what}\u3002${stopped}\uFF0C\u514D\u5F97\u628A\u4ECA\u5929\u7684\u514D\u8CBB\u984D\u5EA6\uFF08\u5BEB\u5165 ${n(FREE_TIER_DAILY_ROWS_WRITTEN)} \u5217\uFF0F\u5929\uFF09\u71D2\u5149\u3002\u4F86\u6E90\u300C${caller}\u300D\u7684\u9019\u500B\u64CD\u4F5C\u6703\u505C\u5230 ${taipeiClock(releaseAt)} \u984D\u5EA6\u91CD\u7F6E\u6642\u81EA\u52D5\u653E\u884C\uFF1B\u8981\u63D0\u65E9\u653E\u884C\uFF0C${release}\u3002`;
}
function warningMessage(percent, written, read, now = Date.now()) {
  const wEta = projectExhaustion(written, FREE_TIER_DAILY_ROWS_WRITTEN, now);
  const rEta = projectExhaustion(read, FREE_TIER_DAILY_ROWS_READ, now);
  const eta = wEta ?? rEta;
  const speed = eta ? `\u7167\u76EE\u524D\u7684\u901F\u5EA6\uFF0C${taipeiClock(eta)} \u6703\u7528\u5B8C` : "\u7167\u76EE\u524D\u7684\u901F\u5EA6\uFF0C\u4ECA\u5929\u7528\u4E0D\u5B8C";
  return `\u7528\u91CF\u63D0\u9192\uFF1A\u4ECA\u5929\u5DF2\u7528\u6389\u514D\u8CBB\u984D\u5EA6\u7684 ${percent}%\uFF08\u5BEB\u5165 ${n(written)}/${n(FREE_TIER_DAILY_ROWS_WRITTEN)}\u3001\u8B80\u53D6 ${n(read)}/${n(FREE_TIER_DAILY_ROWS_READ)}\uFF09\u3002${speed}\uFF1B\u5230 100% \u6703\u81EA\u52D5\u524E\u4F4F\u5BEB\u5165\uFF0C${taipeiClock(nextQuotaReset(now).toISOString())} \u91CD\u7F6E\u3002`;
}
var ACTIVE_CACHE_MS = 3e4;
var ACTIVE_FULL_RELOAD_MS = 5 * 6e4;
var activeCache = null;
async function listBrakes(db, limit = 100) {
  const tpl = await getTemplate(db, BRAKE_TEMPLATE_ID);
  if (!tpl) return [];
  const now = Date.now();
  const recs = await searchByTemplate(db, BRAKE_TEMPLATE_ID, void 0, limit, 0);
  return recs.map((r) => toBrake(r, now));
}
var BRAKE_PAGE = 5;
async function readBrakesSince(db, tplId, sinceIso2, maxRecords) {
  const now = Date.now();
  const out = [];
  let newestId = null;
  for (let offset = 0; out.length < maxRecords; offset += BRAKE_PAGE) {
    const ids = await memberRecordIds(db, tplId, void 0, BRAKE_PAGE, offset);
    if (offset === 0) newestId = ids[0] ?? null;
    if (ids.length === 0) break;
    const recs = await hydrateRecordValues(db, tplId, ids);
    const page = recs.map((r) => toBrake(r, now));
    out.push(...page);
    if (ids.length < BRAKE_PAGE) break;
    const oldest = page[page.length - 1]?.tripped_at ?? "";
    if (oldest && oldest < sinceIso2) break;
  }
  return { out, newestId };
}
var brakesInflight = null;
async function recentBrakes(db) {
  const now = Date.now();
  if (activeCache && now - activeCache.at <= ACTIVE_CACHE_MS) return activeCache.brakes;
  if (brakesInflight) return brakesInflight;
  const p = loadRecentBrakes(db).finally(() => {
    brakesInflight = null;
  });
  brakesInflight = p;
  return p;
}
async function loadRecentBrakes(db) {
  const now = Date.now();
  const today = utcDay2(now);
  const tpl = await getTemplate(db, BRAKE_TEMPLATE_ID);
  if (activeCache && activeCache.day === today && now - activeCache.fullAt < ACTIVE_FULL_RELOAD_MS) {
    const [newest] = tpl ? await memberRecordIds(db, tpl.id, void 0, 1, 0) : [];
    if ((newest ?? null) === activeCache.newestId) {
      activeCache = { ...activeCache, at: now };
      return activeCache.brakes;
    }
  }
  const { out: all, newestId } = tpl ? await readBrakesSince(db, tpl.id, `${today}T00:00:00.000Z`, 100) : { out: [], newestId: null };
  activeCache = {
    at: now,
    fullAt: now,
    day: today,
    newestId,
    brakes: all.filter((b) => b.active || (b.op.startsWith("DAILY") || !!b.released_at) && b.tripped_at.startsWith(today))
  };
  return activeCache.brakes;
}
var NOTIFY_WINDOW_MS = 24 * 36e5;
var NOTIFY_CLEAN_TTL_MS = 10 * 6e4;
var notifyClean = null;
async function listPendingNotifyBrakes(db, now = Date.now()) {
  const tpl = await getTemplate(db, BRAKE_TEMPLATE_ID);
  if (!tpl) return [];
  const [newest] = await memberRecordIds(db, tpl.id, void 0, 1, 0);
  if (!newest) return [];
  if (notifyClean && notifyClean.newestId === newest && now - notifyClean.at < NOTIFY_CLEAN_TTL_MS) return [];
  const since = new Date(now - NOTIFY_WINDOW_MS).toISOString();
  const pending2 = [];
  for (let offset = 0; pending2.length < 100; offset += BRAKE_PAGE) {
    const ids = await memberRecordIds(db, tpl.id, void 0, BRAKE_PAGE, offset);
    if (ids.length === 0) break;
    const page = (await hydrateRecordValues(db, tpl.id, ids)).map((r) => toBrake(r, now));
    const fresh = page.filter((b) => b.tripped_at >= since);
    const pendingHere = fresh.filter((b) => !b.notified_at);
    pending2.push(...pendingHere);
    if (ids.length < BRAKE_PAGE || pendingHere.length === 0 || fresh.length < page.length) break;
  }
  notifyClean = pending2.length === 0 ? { newestId: newest, at: now } : null;
  return pending2;
}
async function findActiveBrake(db, op, caller) {
  const now = Date.now();
  const list = await recentBrakes(db);
  return list.find((b) => b.kind === "brake" && b.op === op && b.caller === caller && !b.released_at && Date.parse(b.release_at) > now) ?? null;
}
async function dailyReleased(db) {
  if (!await brakeEnabled(db)) return { writes: true, reads: true };
  const today = utcDay2();
  const list = await recentBrakes(db);
  const rel = (op) => list.some((b) => b.op === op && b.tripped_at.startsWith(today) && !!b.released_at);
  return { writes: rel("DAILY writes"), reads: rel("DAILY reads") };
}
async function opBrakeSuspended(db, op) {
  if (!await brakeEnabled(db)) return true;
  const today = utcDay2();
  const list = await recentBrakes(db);
  return list.some((b) => b.kind === "brake" && b.op === op && b.tripped_at.startsWith(today) && !!b.released_at);
}
async function ensureBrakeTemplate(db) {
  await ensureTemplate(
    db,
    BRAKE_TEMPLATE_ID,
    "usage_brake",
    "\u7528\u91CF\u524E\u8ECA\u7D00\u9304\uFF08inkstone/InkStoneCo#147\uFF09\uFF1A\u67D0\u500B\u64CD\u4F5C\u55AE\u6B21\u82B1\u8CBB\u8D85\u904E\u4E0A\u9650\u3001\u6216\u4ECA\u5929\u7528\u91CF\u904E\u9580\u6ABB\u6642\uFF0C\u9598\u53E3\u81EA\u52D5\u8A18\u5728\u9019\u88E1\u3002",
    BRAKE_SLOTS
  );
}
async function recordBrake(db, t, caller, now = Date.now()) {
  await ensureBrakeTemplate(db);
  const trippedAt = new Date(now).toISOString();
  const plan = t.dailyBlocked ? t.plan ?? judgePlan(now) : null;
  const releaseAt = (plan?.plan === "paid" ? nextMonthStart(now) : nextQuotaReset(now)).toISOString();
  const op = t.dailyBlocked ? `DAILY ${t.dailyBlocked}` : t.op;
  const who = t.dailyBlocked ? "*" : caller;
  const recordId = t.dailyBlocked ? `brake_daily_${t.dailyBlocked}_${utcDay2(now)}` : `brake_${crypto.randomUUID()}`;
  const values = {
    kind: "brake",
    op,
    op_label: opLabel(op),
    caller: who,
    rows_written: String(plan ? plan.usedWritten : t.rowsWritten),
    rows_read: String(plan ? plan.usedRead : t.rowsRead),
    statements: String(t.statements),
    ceiling_write: String(plan ? plan.limitWritten : t.ceiling.write),
    ceiling_read: String(plan ? plan.limitRead : t.ceiling.read),
    basis: plan ? plan.reason : t.ceiling.basis,
    top_sql: t.top?.sql ?? "",
    blocked: t.blocked || t.dailyBlocked ? "true" : "false",
    tripped_at: trippedAt,
    release_at: releaseAt,
    message: brakeMessage(t, caller, releaseAt, recordId)
  };
  const rec = await createRecord(db, {
    template: BRAKE_TEMPLATE_ID,
    record_id: recordId,
    values,
    owner_id: null,
    derived_cell_ids: Boolean(t.dailyBlocked)
  });
  const trueRec = t.dailyBlocked ? await getRecord(db, recordId) : null;
  const brake = trueRec ? toBrake(trueRec, now) : toBrake(rec, now);
  if (activeCache) activeCache = { ...activeCache, newestId: brake.id, brakes: [brake, ...activeCache.brakes.filter((b) => b.id !== brake.id)] };
  return brake;
}
async function recordWarning(db, percent, written, read, now = Date.now()) {
  await ensureBrakeTemplate(db);
  const day = utcDay2(now);
  const recordId = `warn_${day}_${percent}`;
  const values = {
    kind: "warning",
    op: "DAILY usage",
    op_label: "\u4ECA\u5929\u7684\u7528\u91CF",
    caller: "*",
    rows_written: String(written),
    rows_read: String(read),
    ceiling_write: String(FREE_TIER_DAILY_ROWS_WRITTEN),
    ceiling_read: String(FREE_TIER_DAILY_ROWS_READ),
    basis: `\u514D\u8CBB\u65B9\u6848\u6BCF\u65E5\u984D\u5EA6\u7684 ${percent}%`,
    tripped_at: new Date(now).toISOString(),
    release_at: nextQuotaReset(now).toISOString(),
    message: warningMessage(percent, written, read, now)
  };
  const rec = await createRecord(db, { template: BRAKE_TEMPLATE_ID, record_id: recordId, values, owner_id: null, derived_cell_ids: true });
  return toBrake(rec, now);
}
var METERED_ITEMS = ["ai"];
var METERED_LABELS = {
  ai: { label: "\u4ECA\u5929\u7684 Workers AI \u7528\u91CF", unit: "neurons", what: "Workers AI", stopped: "\u96F2\u7AEF\u8403\u53D6\u5148\u66AB\u505C" }
};
async function recordMeteredBrake(db, input, now = Date.now()) {
  await ensureBrakeTemplate(db);
  const meta = METERED_LABELS[input.item];
  const op = `DAILY ${input.item}`;
  const recordId = `brake_daily_${input.item}_${utcDay2(now)}`;
  const releaseAt = nextQuotaReset(now).toISOString();
  const values = {
    kind: "brake",
    op,
    op_label: meta.label,
    caller: "*",
    rows_written: "0",
    rows_read: "0",
    statements: "0",
    ceiling_write: "0",
    ceiling_read: "0",
    basis: `${meta.what} \u514D\u8CBB\u984D\u5EA6\u6BCF\u65E5 ${n(input.limit)} ${meta.unit}\uFF08\u4ECA\u5929\u5DF2\u7528 ${n(input.used)}\uFF09`,
    top_sql: "",
    blocked: "true",
    tripped_at: new Date(now).toISOString(),
    release_at: releaseAt,
    message: `\u5DF2\u81EA\u52D5\u524E\u8ECA\uFF1A\u4ECA\u5929\u7684 ${meta.what} \u5DF2\u7528 ${n(input.used)} ${meta.unit}\uFF0C\u5230\u4E86\u514D\u8CBB\u65B9\u6848\u4E00\u5929\u7684\u4E0A\u9650 ${n(input.limit)}\u3002\u518D\u7528\u4E0B\u53BB\u5C31\u958B\u59CB\u8A08\u8CBB\uFF0C\u6240\u4EE5${meta.stopped}\uFF0C${taipeiClock(releaseAt)} \u984D\u5EA6\u91CD\u7F6E\u6642\u81EA\u52D5\u6062\u5FA9\uFF1B\u8981\u63D0\u65E9\u6062\u5FA9\uFF08\u63A5\u53D7\u8D85\u51FA\u7684\u90E8\u5206\u8A08\u8CBB\uFF09\uFF0C\u5728 Portal\u300C\u7BA1\u7406\u300D\u9801\u7684\u300C\u6BCF\u65E5\u984D\u5EA6\u524E\u8ECA\u300D\u6309\u300C\u653E\u884C\u300D\uFF0C\u6216\u547C\u53EB POST /usage-brakes/${recordId}/release\u3002`
  };
  const rec = await createRecord(db, { template: BRAKE_TEMPLATE_ID, record_id: recordId, values, owner_id: null, derived_cell_ids: true });
  const trueRec = await getRecord(db, recordId);
  const brake = toBrake(trueRec ?? rec, now);
  if (activeCache) activeCache = { ...activeCache, newestId: brake.id, brakes: [brake, ...activeCache.brakes.filter((b) => b.id !== brake.id)] };
  return brake;
}
async function getBrake(db, id) {
  const { getRecord: getRecord2 } = await Promise.resolve().then(() => (init_record_crud(), record_crud_exports));
  const rec = await getRecord2(db, id);
  if (!rec || rec.template_id !== BRAKE_TEMPLATE_ID) return null;
  return toBrake(rec, Date.now());
}
async function releaseBrake(db, id, by) {
  const existing = await getBrake(db, id);
  if (!existing) return null;
  const updated = await updateRecord(db, id, { released_at: (/* @__PURE__ */ new Date()).toISOString(), released_by: by || "manual" });
  brakesInflight = null;
  activeCache = null;
  return updated ? toBrake(updated, Date.now()) : null;
}
async function markBrakeNotified(db, id) {
  const existing = await getBrake(db, id);
  if (!existing) return null;
  const updated = await updateRecord(db, id, { notified_at: (/* @__PURE__ */ new Date()).toISOString() });
  return updated ? toBrake(updated, Date.now()) : null;
}
function brakeBody(b) {
  return { success: false, error: "usage_brake", message: b.message, brake: b };
}
async function entryWriteBudgetNow(env, db) {
  const budget = await entryWriteBudgetToday(env, db, judgePlan().plan === "paid");
  if (budget.remaining > 0 || budget.used < FREE_TIER_DAILY_ROWS_WRITTEN) return budget;
  await ensurePlanProof(db, env.__kbdbPlanProbe, Date.now(), budget.used);
  return judgePlan().plan === "paid" ? entryWriteBudgetToday(env, db, true) : budget;
}

// kbdb/src/routes/entries.ts
init_kind();
init_library_map_store();
init_template_guard();
init_entry_crud();

// kbdb/src/search-rank.ts
var MACHINE_SECTIONS = /* @__PURE__ */ new Set([
  "\u51FA\u8655",
  "\u5361\u7247\u95DC\u4FC2",
  "\u5167\u6587\u77E5\u8B58\u95DC\u4FC2",
  "\u95DC\u806F",
  "\u4F86\u6E90",
  "\u53CD\u5411\u9023\u7D50",
  "source",
  "sources",
  "relations",
  "related",
  "links",
  "references",
  "backlinks"
]);
var ATX_HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
var LIST_MARKER = /^\s*(?:[-*+]|\d{1,3}[.)])\s+/;
var BREADCRUMB_ARROW = /^\s*(?:←|→|⇐|⇒)\s*/;
var TRIPLE_SEP = ">".repeat(2);
var WORD_CHAR = /[A-Za-z0-9぀-ヿ㐀-䶿一-鿿豈-﫿]/;
function isMachineLine(raw2) {
  const line = raw2.trim();
  if (!line) return true;
  if (ATX_HEADING.test(line)) return true;
  if (line.includes(TRIPLE_SEP)) return true;
  if (/^-{3,}$|^\*{3,}$|^={3,}$/.test(line)) return true;
  let rest = line.replace(LIST_MARKER, "").replace(BREADCRUMB_ARROW, "");
  rest = rest.replace(/\[\[[^\]]*\]\]/g, " ").replace(/!?\[[^\]]*\]\([^)]*\)/g, " ").replace(/`[^`]*`/g, " ").replace(/[*_~]/g, " ");
  return !WORD_CHAR.test(rest);
}
function classifyBlock(content) {
  const text = (content ?? "").trim();
  if (!text) return 1 /* Structural */;
  const lines = text.split("\n");
  const head = lines.find((l) => ATX_HEADING.test(l.trim()));
  if (head) {
    const name = (head.trim().match(ATX_HEADING)?.[1] ?? "").trim().toLowerCase();
    if (MACHINE_SECTIONS.has(name)) return 1 /* Structural */;
  }
  return lines.every(isMachineLine) ? 1 /* Structural */ : 0 /* Fact */;
}
function rankByTier(entries) {
  return entries.map((e, i) => ({ e, i, tier: classifyBlock(e.content) })).sort((a, b) => a.tier - b.tier || b.e.score - a.e.score || a.i - b.i).map((x) => x.e);
}
function topPages(entries, limit) {
  const best = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const page = (e.page_name ?? "").trim();
    if (!page) continue;
    const key = `${e.owner_id ?? ""}\0${page}`;
    const cur = best.get(key);
    if (!cur || e.score > cur.score) {
      best.set(key, { page_name: page, owner_id: e.owner_id, score: e.score, matched_block_id: e.id });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

// kbdb/src/routes/entries.ts
init_library_predicate();
init_library_index();
init_embed();
init_select();

// kbdb/src/actions/credential-legacy-migration.ts
init_entry_crud();
init_record_crud();
async function legacyCredentialsTableExists(db) {
  const row = await db.first(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'credentials'`);
  return row !== null;
}
async function migrateLegacyCredentialsForOwner(db, ownerId) {
  if (!ownerId) return 0;
  if (!await legacyCredentialsTableExists(db)) return 0;
  const tplId = await ensureKindTemplate(db, "credential");
  const pending2 = await db.all(
    `SELECT c.name, c.service, c.sensitivity, c.secret_ref, c.last_used_at, c.created_at
       FROM credentials c
      WHERE c.api_key = ?1
        AND NOT EXISTS (
          SELECT 1 FROM entries e
           WHERE e.owner_id = c.api_key AND e.page_name = c.name
             AND EXISTS (SELECT 1 FROM entries b WHERE b.src_id = e.id AND b.rel_id = 'sys_belongs' AND b.dst_id = ?2)
        )`,
    [ownerId, tplId]
  );
  let moved = 0;
  for (const c of pending2.results ?? []) {
    const created = await createEntry(db, {
      template: "credential",
      owner_id: ownerId,
      page_name: c.name,
      metadata_json: JSON.stringify({ service: c.service, sensitivity: c.sensitivity, secret_ref: c.secret_ref, last_used_at: c.last_used_at })
    });
    if (c.created_at != null) {
      await db.run(`UPDATE entries SET created_at = ?1 WHERE id = ?2 OR src_id = ?2`, [c.created_at, created.id]);
    }
    moved += 1;
  }
  return moved;
}

// kbdb/src/actions/library-backfill.ts
init_maintenance_quota();
init_library_predicate();
init_library_map_store();
init_record_crud();
init_kind();

// kbdb/src/actions/library-map.ts
init_record_crud();
init_kind();
init_library_predicate();
init_library_map_store();
var DETAIL_TOP_ENTITIES = 10;
async function deprecateStaleMapBlocks(db, library, keepId, owner_id) {
  const params = [library, keepId];
  if (owner_id) params.push(owner_id);
  const kindIds = [];
  for (const name of [LIBRARY_MAP_TEMPLATE_NAME, "block"]) {
    const id = await templateIdByName(db, name);
    if (id) kindIds.push(id);
  }
  if (kindIds.length === 0) return 0;
  const res = await db.run(
    `UPDATE entries
          SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.status', 'deprecated'),
              updated_at = unixepoch()
        WHERE id IN (SELECT src_id FROM entries WHERE rel_id = 'sys_belongs' AND dst_id IN (${kindIds.map(() => "?").join(",")})${owner_id ? " AND +owner_id = ?" : ""})
          AND content IS NOT NULL
          AND json_extract(metadata_json, '$.kind') = 'library_map'
          AND json_extract(metadata_json, '$.library') = ?
          AND id != ?
          ${owner_id ? "AND owner_id = ?" : ""}
          AND (json_extract(metadata_json, '$.status') IS NULL
               OR json_extract(metadata_json, '$.status') != 'deprecated')`,
    [...kindIds, ...owner_id ? [owner_id] : [], ...params]
  );
  return res.meta?.changes ?? 0;
}
function toRow(m) {
  return {
    library: m.library,
    narrative: m.narrative,
    top_entities: m.entities.slice(0, 3).map((e) => e.name),
    triplet_count: m.triplet_count,
    entry_count: m.entry_count,
    updated_at: m.updated_at
  };
}
function bridgesFor(target, all) {
  const mine = new Set(target.entities.map((e) => e.name));
  const pairs = [];
  for (const m of all) {
    if (m.library === target.library) continue;
    for (const e of m.entities) if (mine.has(e.name)) pairs.push({ entity: e.name, library: m.library });
  }
  pairs.sort((a, b) => a.entity < b.entity ? -1 : a.entity > b.entity ? 1 : a.library < b.library ? -1 : a.library > b.library ? 1 : 0);
  const grouped = /* @__PURE__ */ new Map();
  for (const p of pairs) {
    if (!grouped.has(p.entity) && grouped.size >= 50) continue;
    const libs = grouped.get(p.entity) ?? [];
    if (!libs.includes(p.library)) libs.push(p.library);
    grouped.set(p.entity, libs);
  }
  return [...grouped.entries()].map(([entity, libraries]) => ({ entity, libraries }));
}
function toDetail(m, all) {
  const top = m.entities.slice(0, DETAIL_TOP_ENTITIES);
  return {
    record_id: m.record_id,
    library: m.library,
    narrative: m.narrative,
    content: mapContent(m.library, m.narrative, top.slice(0, 3).map((e) => e.name)),
    top_entities: top,
    relation_profile: m.relations,
    bridges: bridgesFor(m, all),
    triplet_count: m.triplet_count,
    entry_count: m.entry_count,
    commit_hash: m.commit_hash,
    status: "active",
    updated_at: m.updated_at
  };
}
async function listLibraryMaps(db, owner_id) {
  const maps = await readStoredMaps(db, owner_id);
  return maps.map(toRow).sort((a, b) => a.library.localeCompare(b.library));
}
async function getLibraryMapDetail(db, library, owner_id) {
  const maps = await readStoredMaps(db, owner_id);
  const m = maps.find((x) => x.library === library);
  return m ? toDetail(m, maps) : null;
}
async function storedTripletCountsByLibrary(db, owner_id) {
  const out = /* @__PURE__ */ new Map();
  for (const m of await readStoredMaps(db, owner_id)) if (m.triplet_count > 0) out.set(m.library, m.triplet_count);
  return out;
}
async function recomputeLibraryMap(db, input) {
  const library = input.library.trim();
  if (!library) throw new Error("library required");
  const tripletTemplateName = input.triplet_template ?? DEFAULT_TRIPLET_TEMPLATE;
  await ensureLibraryMapTemplate(db);
  const librarySlotAdded = await ensureTripletLibrarySlot(db, tripletTemplateName);
  const tripletTpl = await getTemplate(db, tripletTemplateName);
  if (!tripletTpl) throw new Error(`triplet template not found: ${tripletTemplateName}`);
  const ownerParam = input.owner_id || void 0;
  const owner = ownerParam ?? null;
  await noteRecordWrite(db, "portal_library", owner, null, { name: library });
  const summaries = await aggregateTripletSummaries(db, tripletTpl.id, owner, {
    library,
    sourcePrefix: input.source_prefix
  });
  const s = summaries.get(library);
  const entryCount = (await aggregateEntryCounts(db, owner, library)).get(library) ?? 0;
  const values = {
    triplet_count: String(s?.count ?? 0),
    top_entities: JSON.stringify(s?.entities ?? []),
    relation_profile: JSON.stringify(s?.relations ?? []),
    entry_count: String(entryCount)
  };
  if (input.narrative?.trim()) values.narrative = input.narrative.trim();
  if (input.commit_hash) values.commit_hash = input.commit_hash;
  const mapId = await putStoredMap(db, owner, library, values);
  await recomputeCardTally(db, owner, library);
  const deprecatedStaleMaps = await deprecateStaleMapBlocks(db, library, mapId, ownerParam);
  const map = await getLibraryMapDetail(db, library, ownerParam);
  if (!map) throw new Error("recompute wrote the map but it is not readable back");
  return {
    map: ownerParam ? map : { ...map, record_id: mapId },
    superseded: [],
    deprecated_stale_maps: deprecatedStaleMaps,
    triplet_template: tripletTemplateName,
    triplet_library_slot_added: librarySlotAdded
  };
}
async function tripletCountsByLibrary(db, owner_id, tripletTemplateName = DEFAULT_TRIPLET_TEMPLATE) {
  const tpl = await getTemplate(db, tripletTemplateName);
  if (!tpl) return /* @__PURE__ */ new Map();
  const params = owner_id ? [tpl.id, owner_id] : [tpl.id];
  const res = await db.all(
    `SELECT ${libraryOf("tr.library")} AS library, COUNT(*) AS n
       FROM (
         SELECT b.src_id AS rid,
              MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_status' THEN v.content END) AS status,
              MAX(CASE WHEN r.rel_id = 'fld_' || b.dst_id || '_library' THEN v.content END) AS library
         FROM entries b
         LEFT JOIN entries r ON r.src_id = b.src_id
               AND r.rel_id IN ('fld_' || b.dst_id || '_status', 'fld_' || b.dst_id || '_library')
         LEFT JOIN entries v ON v.id = r.dst_id
         WHERE b.rel_id = 'sys_belongs' AND b.dst_id = ?${owner_id ? " AND +b.owner_id = ?" : ""}
         GROUP BY b.src_id
       ) AS tr
       WHERE COALESCE(tr.status, 'active') = 'active'
       GROUP BY ${libraryOf("tr.library")}`,
    [...params]
  );
  const m = /* @__PURE__ */ new Map();
  for (const r of res.results ?? []) m.set(r.library, r.n);
  return m;
}
async function setLibraryNarrative(db, library, narrative, owner_id) {
  const lib = library.trim();
  if (!lib) throw new Error("library required");
  const text = narrative.trim();
  if (!text) throw new Error("narrative required");
  await putNarrative(db, owner_id || null, lib, text);
  const after = await getLibraryMapDetail(db, lib, owner_id);
  if (!after) throw new Error("narrative written but map not readable back");
  if (!owner_id) {
    return { ...after, record_id: (await mapIdentity(null, lib)).id };
  }
  return after;
}
function questionTokens(question) {
  const t = question.normalize("NFKC").toLowerCase();
  const out = /* @__PURE__ */ new Set();
  for (const w of t.match(/[a-z0-9]{2,}/g) ?? []) out.add(w);
  for (const seg of t.replace(/[^一-鿿]/g, " ").split(/\s+/)) {
    for (let i = 0; i + 1 < seg.length; i++) out.add(seg.slice(i, i + 2));
  }
  return out;
}
async function selectLibrariesForQuestion(db, question, opts = {}) {
  const q = question.trim();
  if (!q) throw new Error("question required");
  const owner = opts.owner_id || void 0;
  const maxLibs = Math.min(Math.max(Math.floor(opts.limit ?? 3), 1), 10);
  const qNorm = q.normalize("NFKC").toLowerCase();
  const qLen = [...qNorm].length;
  const maps = await readStoredMaps(db, owner);
  const allMaps = maps.map(toRow).sort((a, b) => a.library.localeCompare(b.library));
  const considered = allMaps.length;
  const hits2 = /* @__PURE__ */ new Map();
  for (const m of maps) {
    for (const e of m.entities) {
      if ([...e.name].length < 2) continue;
      const n2 = e.name.normalize("NFKC").toLowerCase();
      if (!(qNorm.includes(n2) || qLen >= 2 && n2.includes(qNorm))) continue;
      const cur = hits2.get(m.library) ?? { entities: /* @__PURE__ */ new Set(), score: 0 };
      cur.entities.add(e.name);
      cur.score += 1 + Math.log(1 + e.degree);
      hits2.set(m.library, cur);
    }
  }
  let libraries = [...hits2.entries()].map(([library, v]) => ({
    library,
    score: Math.round(v.score * 100) / 100,
    matched_entities: [...v.entities].slice(0, 8),
    via: "graph"
  })).sort((a, b) => b.score - a.score || a.library.localeCompare(b.library)).slice(0, maxLibs);
  let route = libraries.length ? "graph" : "all";
  if (!libraries.length && considered) {
    const qToks = questionTokens(q);
    const scored = allMaps.map((m) => {
      const matched = [];
      let score = 0;
      for (const name of [m.library, ...m.top_entities]) {
        const n2 = name.normalize("NFKC").toLowerCase();
        if (n2.length >= 2 && qNorm.includes(n2)) {
          matched.push(name);
          score += 2;
        }
      }
      if (m.narrative) {
        const nToks = questionTokens(m.narrative);
        let overlap = 0;
        for (const t of qToks) if (nToks.has(t)) overlap += 1;
        score += Math.min(overlap, 6) * 0.25;
      }
      return { library: m.library, score: Math.round(score * 100) / 100, matched_entities: matched, via: "index" };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.library.localeCompare(b.library)).slice(0, maxLibs);
    if (scored.length) {
      libraries = scored;
      route = "index";
    }
  }
  const selected = new Set(libraries.map((l) => l.library));
  return {
    route,
    vector_used: false,
    libraries_considered: considered,
    libraries,
    indexes: allMaps.map((m) => ({ ...m, selected: selected.has(m.library) }))
  };
}

// kbdb/src/actions/library-backfill.ts
async function rowsForLibraryMap(db, ids) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await db.all(`SELECT id, owner_id, content, src_id, metadata_json FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, [...chunk]);
    const names = await templateNamesOf(db, (res.results ?? []).map((r) => r.id));
    for (const r of res.results ?? []) out.set(r.id, { ...r, templates: names.get(r.id) ?? [] });
  }
  return out;
}
var MAX_PAGE_NAMES = 300;
var HARD_LIMIT_CAP = 500;
function criteriaPredicate(c) {
  const conds = ["src_id IS NULL", ENTRY_UNLABELLED, NOT_LIBRARY_MAP_ROW];
  const params = [];
  if (c.owner_id) {
    conds.push("owner_id = ?");
    params.push(c.owner_id);
  }
  if (c.template) {
    conds.push(belongsToNamedSql());
    params.push(c.template);
  }
  if (c.page_names && c.page_names.length > 0) {
    const names = c.page_names.slice(0, MAX_PAGE_NAMES);
    conds.push(`page_name IN (${names.map(() => "?").join(",")})`);
    params.push(...names);
  }
  if (c.source_prefix) {
    conds.push("json_extract(metadata_json, '$.source') LIKE ? || '%'");
    params.push(c.source_prefix);
  }
  if (c.page_name_prefix) {
    conds.push("page_name LIKE ? || '%'");
    params.push(c.page_name_prefix);
  }
  if (typeof c.since === "number") {
    conds.push("created_at >= ?");
    params.push(c.since);
  }
  if (typeof c.until === "number") {
    conds.push("created_at < ?");
    params.push(c.until);
  }
  return { conds, params };
}
async function backfillEntryLibraryTags(db, env, opts) {
  const library = (opts.library ?? "").trim();
  if (!library) throw new Error("library required");
  const ownerId = (opts.owner_id ?? "").trim();
  if (!ownerId) throw new Error("owner_id required\uFF08\u6A19\u5EAB\u662F\u8DE8\u5927\u91CF\u65E2\u6709\u8CC7\u6599\u7684\u6279\u6B21\u5BEB\u5165\uFF0C\u4E0D\u51C6\u7121\u79DF\u6236\u7BC4\u570D\u5730\u6383\u5168\u5EAB\u2014\u20142026-08-11 leo \u76F4\u4EE4\uFF09");
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), HARD_LIMIT_CAP);
  const sel = criteriaPredicate({ ...opts, owner_id: ownerId });
  const where = sel.conds.join(" AND ");
  const params = sel.params;
  const res = await db.all(`SELECT id FROM entries WHERE ${where} ORDER BY created_at ASC LIMIT ?`, [...params, limit]);
  const scannedIds = (res.results ?? []).map((r) => r.id);
  const scanned = scannedIds.length;
  const budget = await maintenanceBudgetToday(env, db);
  const ids = scannedIds.slice(0, budget.remaining);
  const quotaExceeded = scanned > ids.length;
  let tagged = 0;
  if (ids.length > 0) {
    const ph = ids.map(() => "?").join(",");
    const beforeRows = await rowsForLibraryMap(db, ids);
    await db.run(`UPDATE entries SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.library', ?), updated_at = unixepoch() WHERE id IN (${ph})`, [library, ...ids]);
    tagged = ids.length;
    const afterRows = await rowsForLibraryMap(db, ids);
    await noteEntriesChanged(db, ids.map((id) => ({ before: beforeRows.get(id) ?? null, after: afterRows.get(id) ?? null })));
  }
  try {
    await addMaintenanceUsage(db, tagged);
  } catch {
  }
  const remRow = await db.first(`SELECT COUNT(*) as c FROM entries WHERE ${where}`, [...params]);
  return {
    library,
    scanned,
    tagged,
    remaining: remRow?.c ?? 0,
    quota_limit: budget.limit,
    quota_used_today: budget.used + tagged,
    quota_exceeded: quotaExceeded
  };
}
async function libraryBackfillStatus(db, opts = {}) {
  const sel = criteriaPredicate(opts);
  const where = sel.conds.join(" AND ");
  const row = await db.first(`SELECT COUNT(*) as c FROM entries WHERE ${where}`, [...sel.params]);
  return { pending: row?.c ?? 0 };
}
function tripletCriteriaSql(templateId, c) {
  const conds = [
    "r.rel_id = ?",
    "r.owner_id = ?",
    "v.content LIKE ? || '%'",
    `NOT EXISTS (SELECT 1 FROM entries lr WHERE lr.src_id = r.src_id AND lr.rel_id = ?)`
  ];
  const params = [fieldEntryId(templateId, "source_uri"), c.owner_id, c.source_prefix ?? "", fieldEntryId(templateId, "library")];
  return { where: conds.join(" AND "), params };
}
async function backfillTripletLibraryTags(db, env, opts) {
  const library = (opts.library ?? "").trim();
  if (!library) throw new Error("library required");
  const ownerId = (opts.owner_id ?? "").trim();
  if (!ownerId) throw new Error("owner_id required\uFF08\u6A19\u5EAB\u662F\u8DE8\u5927\u91CF\u65E2\u6709\u8CC7\u6599\u7684\u6279\u6B21\u5BEB\u5165\uFF0C\u4E0D\u51C6\u7121\u79DF\u6236\u7BC4\u570D\u5730\u6383\u5168\u5EAB\u2014\u20142026-08-11 leo \u76F4\u4EE4\uFF09");
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), HARD_LIMIT_CAP);
  const tripletTemplateName = opts.triplet_template ?? DEFAULT_TRIPLET_TEMPLATE;
  await ensureTripletLibrarySlot(db, tripletTemplateName);
  const tpl = await db.first(`SELECT id FROM templates WHERE name = ?`, [tripletTemplateName]);
  if (!tpl) throw new Error(`triplet template not found: ${tripletTemplateName}`);
  const sel = tripletCriteriaSql(tpl.id, { ...opts, owner_id: ownerId });
  const res = await db.all(
    `SELECT r.src_id AS id FROM entries r JOIN entries v ON r.dst_id = v.id
       WHERE ${sel.where} ORDER BY r.src_id ASC LIMIT ?`,
    [...sel.params, limit]
  );
  const scannedIds = (res.results ?? []).map((r) => r.id);
  const scanned = scannedIds.length;
  const budget = await maintenanceBudgetToday(env, db);
  const ids = scannedIds.slice(0, budget.remaining);
  const quotaExceeded = scanned > ids.length;
  let tagged = 0;
  for (const id of ids) {
    const updated = await updateRecord(db, id, { library });
    if (updated) tagged += 1;
  }
  try {
    await addMaintenanceUsage(db, tagged);
  } catch {
  }
  const remRow = await db.first(`SELECT COUNT(*) as c FROM entries r JOIN entries v ON r.dst_id = v.id WHERE ${sel.where}`, [...sel.params]);
  return {
    library,
    scanned,
    tagged,
    remaining: remRow?.c ?? 0,
    quota_limit: budget.limit,
    quota_used_today: budget.used + tagged,
    quota_exceeded: quotaExceeded
  };
}
async function tripletLibraryBackfillStatus(db, opts) {
  const tripletTemplateName = opts.triplet_template ?? DEFAULT_TRIPLET_TEMPLATE;
  const tpl = await db.first(`SELECT id FROM templates WHERE name = ?`, [tripletTemplateName]);
  if (!tpl) return { pending: 0 };
  const sel = tripletCriteriaSql(tpl.id, opts);
  const row = await db.first(`SELECT COUNT(*) as c FROM entries r JOIN entries v ON r.dst_id = v.id WHERE ${sel.where}`, [...sel.params]);
  return { pending: row?.c ?? 0 };
}

// kbdb/src/actions/fts-backfill.ts
init_maintenance_quota();
init_entry_crud();
var HARD_LIMIT_CAP2 = 1e4;
var DEFAULT_LIMIT = 500;
function classifyD1WriteError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /exceeded/i.test(msg) && /daily/i.test(msg) && /limit/i.test(msg) ? "platform_quota_exceeded" : "other";
}
async function backfillEntriesFts(db, env, opts = {}) {
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), HARD_LIMIT_CAP2);
  const explicitCursor = opts.cursor !== void 0;
  const state = explicitCursor ? null : await readFtsMigrationState(db);
  if (state && state.cutoffRowid === 0) {
    const budget2 = await ftsBuildBudgetToday(env, db);
    return {
      scanned: 0,
      indexed: 0,
      next_cursor: null,
      quota_limit: budget2.limit,
      quota_used_today: budget2.used,
      quota_exceeded: false,
      write_error: null,
      done: true
    };
  }
  const cursor = explicitCursor ? Math.max(opts.cursor ?? 0, 0) : Math.max(state?.backfillCursor ?? 0, 0);
  const budget = await ftsBuildBudgetToday(env, db);
  if (budget.remaining <= 0) {
    return {
      scanned: 0,
      indexed: 0,
      next_cursor: cursor,
      quota_limit: budget.limit,
      quota_used_today: budget.used,
      quota_exceeded: true,
      write_error: null,
      done: false
    };
  }
  const candidates = await db.all(`SELECT rowid as rid FROM entries WHERE rowid > ? AND content IS NOT NULL ORDER BY rowid ASC LIMIT ?`, [cursor, limit]);
  const rows = candidates.results ?? [];
  const scanned = rows.length;
  const toIndex = rows.slice(0, budget.remaining).map((r) => r.rid);
  const quotaExceeded = scanned > toIndex.length;
  let indexed = 0;
  let writeError = null;
  if (toIndex.length > 0) {
    const rangeStart = cursor;
    const rangeEnd = toIndex[toIndex.length - 1];
    try {
      await db.run(`INSERT OR IGNORE INTO entries_fts(rowid, content) SELECT rowid, content FROM entries WHERE rowid > ? AND rowid <= ? AND content IS NOT NULL AND instr(id, '~v~') = 0`, [rangeStart, rangeEnd]);
      indexed = toIndex.length;
    } catch (err) {
      writeError = classifyD1WriteError(err);
    }
  }
  try {
    await addMaintenanceUsage(db, indexed);
  } catch {
  }
  const lastIndexed = toIndex.length > 0 && !writeError ? toIndex[toIndex.length - 1] : null;
  const nextCursor = writeError ? cursor : rows.length === 0 ? null : toIndex.length === rows.length ? scanned < limit ? null : rows[rows.length - 1].rid : lastIndexed ?? cursor;
  if (nextCursor === null) {
    try {
      await db.run(`UPDATE entries SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.cutoff_rowid', 0) WHERE id = ?`, [FTS_MIGRATION_CUTOFF_ID]);
    } catch {
    }
  } else if (!explicitCursor) {
    try {
      await db.run(`UPDATE entries SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.backfill_cursor', ?) WHERE id = ?`, [nextCursor, FTS_MIGRATION_CUTOFF_ID]);
    } catch {
    }
  }
  return {
    scanned,
    indexed,
    next_cursor: nextCursor,
    quota_limit: budget.limit,
    quota_used_today: budget.used + indexed,
    quota_exceeded: quotaExceeded,
    write_error: writeError,
    done: nextCursor === null
  };
}
async function ftsBackfillStatus(db, cursor) {
  const explicitCursor = cursor !== void 0;
  const state = explicitCursor ? null : await readFtsMigrationState(db);
  const done = state?.cutoffRowid === 0;
  const effectiveCursor = explicitCursor ? Math.max(cursor ?? 0, 0) : Math.max(state?.backfillCursor ?? 0, 0);
  if (done) {
    return { pending: 0, cursor: effectiveCursor, done: true };
  }
  const row = await db.first(`SELECT COUNT(*) as c FROM entries WHERE rowid > ? AND content IS NOT NULL`, [effectiveCursor]);
  return { pending: row?.c ?? 0, cursor: effectiveCursor, done: false };
}

// kbdb/src/actions/card-passage-backfill.ts
init_entry_crud();
init_embed();
init_select();

// kbdb/src/lib/card-passages.ts
var LAYERS = ["\u539F\u6587\u8868\u683C", "\u539F\u6587\u689D\u5217", "\u539F\u6587\u6BB5\u843D", "\u8B80\u5716\u539F\u6587"];
var SECTION_H2 = /* @__PURE__ */ new Set([...LAYERS, "\u6458\u8981", "\u91CD\u9EDE", "\u5BE6\u9AD4", "\u95DC\u806F", "\u8B80\u4E0D\u5230\u7684\u5167\u5BB9", "\u4E00\u53E5\u8A71\u5B9A\u7FA9"]);
var UNIT_RE = /^###\s+(.+?)\s*第\s*(\d+)\s*頁(?:・印刷頁\s*[^的\s]+)?的(表格|條列|段落|圖片辨識文字)(?:（第\s*\d+\s*[段塊]）)?(?:：(.*))?\s*$/;
var H2_RE = /^##\s+(.+?)\s*$/;
var TARGET_RUNES = 350;
var MAX_RUNES = 600;
var MIN_RUNES = 80;
var NOISE_RUNES = 24;
var CARD_CHUNKER_REV = 103;
var runes = (s) => Array.from(s).length;
function extractUnits(cardMd) {
  const lines = String(cardMd || "").replace(/\r\n?/g, "\n").split("\n");
  const units = [];
  let layer = null;
  let cur = null;
  const close = () => {
    if (cur) {
      cur.text = (cur.lines ?? []).join("\n").trim();
      delete cur.lines;
      if (cur.text) units.push(cur);
    }
    cur = null;
  };
  for (const ln of lines) {
    const h2 = ln.match(H2_RE);
    if (h2 && SECTION_H2.has(h2[1])) {
      close();
      layer = LAYERS.includes(h2[1]) ? h2[1] : null;
      continue;
    }
    if (!layer) continue;
    const u = ln.match(UNIT_RE);
    if (!u && layer !== "\u8B80\u5716\u539F\u6587" && /^###\s/.test(ln)) {
      close();
      continue;
    }
    if (u) {
      close();
      cur = { layer, srcKind: u[1].trim(), page: Number(u[2]), kind: u[3], title: (u[4] || "").trim(), text: "", lines: [] };
      continue;
    }
    if (cur) cur.lines.push(ln);
  }
  close();
  return units;
}
function cleanRows(text) {
  return text.split("\n").map((l) => l.replace(/^第\s*\d+\s*(?:項|段|列)｜/, "").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function splitLong(s, max) {
  const rs = Array.from(s);
  if (rs.length <= max) return [s];
  const out = [];
  let buf = "";
  let n2 = 0;
  for (let i = 0; i < rs.length; i++) {
    buf += rs[i];
    n2++;
    const c = rs[i];
    const boundary = "\u3002\uFF01\uFF1F\uFF1B\n".includes(c) || ".!?".includes(c) && (i + 1 >= rs.length || rs[i + 1] === " " || rs[i + 1] === "\n");
    if (boundary && n2 >= max * 2 / 3 || n2 >= max) {
      out.push(buf.trim());
      buf = "";
      n2 = 0;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}
function buildPassages(pageName, cardMd) {
  const units = extractUnits(cardMd);
  const groups = /* @__PURE__ */ new Map();
  for (const u of units) {
    const k = `${u.layer}\0${u.srcKind}\0${u.page}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(u);
  }
  const out = [];
  for (const us of groups.values()) {
    const first = us[0];
    const where = `${first.srcKind} \u7B2C ${first.page} \u9801`;
    let buf = [];
    let bufRunes = 0;
    let bufTitle = "";
    const emit = () => {
      if (!buf.length) return;
      const body = buf.join("\n\n");
      buf = [];
      bufRunes = 0;
      const title = bufTitle;
      bufTitle = "";
      if (runes(body) < NOISE_RUNES) return;
      const heading = [pageName, first.layer, where + (title ? `\uFF1A${title}` : "")].join(" \u203A ");
      out.push({ idx: 0, layer: first.layer, page: first.page, heading, text: body, content: `${heading}
${body}` });
    };
    for (const u of us) {
      const body = cleanRows(u.text);
      if (!body) continue;
      for (const piece of splitLong(body, MAX_RUNES)) {
        const n2 = runes(piece);
        if (buf.length && (bufRunes + n2 > TARGET_RUNES || u.title !== bufTitle && bufRunes >= MIN_RUNES)) emit();
        if (!buf.length) bufTitle = u.title;
        buf.push(piece);
        bufRunes += n2;
      }
    }
    emit();
  }
  out.forEach((p, i) => {
    p.idx = i;
  });
  return out;
}
async function sha1Hex(s) {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function passageIdPrefix(machine, library, pageName) {
  const h = await sha1Hex(`card\0${machine}\0${library}\0${pageName}`);
  return `psg-${h.slice(0, 16)}`;
}
async function withIds(passages, machine, library, pageName) {
  const pre = await passageIdPrefix(machine, library, pageName);
  return passages.map((p) => ({ ...p, id: `${pre}-${p.idx}` }));
}
async function layerHash(passages) {
  let s = "";
  for (const p of passages) s += p.content + "\0";
  return (await sha1Hex(s)).slice(0, 24);
}

// kbdb/src/actions/card-passage-backfill.ts
var BLOCKED_LIBRARIES = /* @__PURE__ */ new Set(["error_codes"]);
var MAX_PASSAGES = 120;
function metaOf2(e) {
  try {
    return JSON.parse(e.metadata_json || "{}");
  } catch {
    return {};
  }
}
function isIndexCard(name) {
  return name === "00-INDEX" || /^資料夾總覽[：:]/.test(name) || /^00-INDEX@/.test(name);
}
async function deleteStale(env, db, owner, pageName, prefix, keep) {
  const ex = await listEntries(db, { template: "source_passage", owner_id: owner, page_name: pageName, view: "identity", limit: 500 });
  const stale = ex.entries.map((e) => e.id).filter((id) => id.startsWith(prefix + "-") && Number(id.split("-").pop()) >= keep).slice(0, 80);
  for (const id of stale) {
    if (embedEnabled(env)) {
      try {
        await vectorsOf(env).deleteByIds([id]);
      } catch {
      }
    }
    await deleteEntry(db, id);
  }
  return stale.length;
}
async function fillCardPassages(env, db, input) {
  const res = { status: "skipped", passages_total: 0, passages_written: 0, passages_up_to_date: 0, passages_deleted: 0, embed_failed: 0, vectors_supplied: 0 };
  const owner = (input.owner_id ?? "").trim();
  const library = (input.library ?? "").trim() || "kb";
  const pageName = (input.page_name ?? "").trim();
  if (!owner) {
    res.reason = "no_owner";
    return res;
  }
  if (!pageName || !input.card_content) {
    res.reason = "missing_fields";
    return res;
  }
  if (BLOCKED_LIBRARIES.has(library)) {
    res.reason = "blocked_library";
    return res;
  }
  if (isIndexCard(pageName)) {
    res.reason = "index_card";
    return res;
  }
  if (!embedEnabled(env)) {
    res.reason = "no_embed";
    return res;
  }
  const machine = input.machine ?? "";
  const ps = await withIds(buildPassages(pageName, input.card_content), machine, library, pageName);
  const prefix = await passageIdPrefix(machine, library, pageName);
  res.passages_total = ps.length;
  if (!ps.length) {
    res.passages_deleted = await deleteStale(env, db, owner, pageName, prefix, 0);
    res.status = "no_layer";
    return res;
  }
  const sourceHash = `card:${input.card_hash ?? ""}:${await layerHash(ps)}`;
  const sourcePath = input.source_path || pageName;
  const order = [...ps.slice(1), ps[0]];
  let written = 0;
  for (const p of order) {
    const id = p.id;
    const cur = await getEntry(db, id);
    if (cur) {
      const m = metaOf2(cur);
      if (Number(m.chunker_rev) === CARD_CHUNKER_REV && String(m.source_hash ?? "") === sourceHash) {
        res.passages_up_to_date++;
        continue;
      }
    }
    if (written >= MAX_PASSAGES) {
      res.status = "partial";
      return res;
    }
    const e = await upsertEntry(db, id, {
      template: "source_passage",
      owner_id: owner,
      page_name: pageName,
      content: p.content,
      metadata_json: JSON.stringify({
        embed: true,
        source: `kb://${sourcePath}#p${p.idx}`,
        source_path: sourcePath,
        source_hash: sourceHash,
        library,
        machine,
        machine_label: input.machine_label || machine,
        chunk_idx: p.idx,
        chunk_total: ps.length,
        heading: p.heading,
        chunker_rev: CARD_CHUNKER_REV
      })
    });
    try {
      const vec = await suppliedVectorFor(env, p.content, input.vectors);
      await embedOnWrite(env, e, vec ? { vec } : {});
      if (vec) res.vectors_supplied++;
    } catch {
      res.embed_failed++;
    }
    written++;
    res.passages_written++;
  }
  res.passages_deleted = await deleteStale(env, db, owner, pageName, prefix, ps.length);
  res.status = written > 0 ? "filled" : "up_to_date";
  return res;
}

// kbdb/src/routes/entries.ts
init_maintenance_quota();
init_d1();
init_tree();
init_tree();

// kbdb/src/actions/tree-actions.ts
init_kind();
init_tree();
var READY_STATUS = "ready_for_visa";
var OPEN_STATUS = "open";
var isLeafDone = (s) => s === "closed" || s === "done";
var isDoneish = (s) => isLeafDone(s) || s === READY_STATUS;
var rr = (m) => m?.rows_read ?? 0;
async function rootOf(db, id, opts = {}) {
  const cols = (src) => `${src}.id, ${src}.parent_id, ${src}.sort_key, ${src}.task_status, ${src}.origin, ${src}.created_by, ${src}.perm_class, ${src}.owner_id, ${src}.page_name, ${src}.created_at, ${src}.updated_at`;
  const r = await db.all(
    `WITH RECURSIVE anc AS (
       SELECT ${cols("b")}, 0 AS depth FROM entries b WHERE b.id = ?1 AND b.src_id IS NULL AND (?3 IS NULL OR b.owner_id = ?3)
       UNION ALL
       SELECT ${cols("e")}, anc.depth + 1 FROM entries e JOIN anc ON e.id = anc.parent_id WHERE anc.depth < ?2
     )
     SELECT * FROM anc`,
    [id, ANCESTORS_MAX_DEPTH, opts.owner ?? null]
  );
  const rows = [...r.results ?? []].sort((a, b) => Number(a.depth) - Number(b.depth));
  if (rows.length === 0 || Number(rows[0].depth) !== 0) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  const top = rows[rows.length - 1];
  const [root] = await decorate(db, [top], false);
  return { rows_read: r.meta?.rows_read ?? null, data: { root, depth: rows.length - 1, path: rows.map((x) => String(x.id)).reverse() } };
}
var MANY_MAX_IDS = 90;
var MANY_DEFAULT_LIMIT = 1e3;
async function childrenOfMany(db, ids, opts = {}) {
  const uniq2 = [...new Set(ids.filter((x) => typeof x === "string" && x))];
  if (uniq2.length === 0) throw new TreeError("bad_request", "ids \u5FC5\u586B\uFF08\u81F3\u5C11\u4E00\u500B id\uFF09");
  if (uniq2.length > MANY_MAX_IDS) throw new TreeError("too_many_ids", `\u4E00\u6B21\u6700\u591A ${MANY_MAX_IDS} \u500B id\uFF08D1 \u55AE\u53E5\u53C3\u6578\u4E0A\u9650\uFF09\uFF1B\u8ACB\u5206\u6279`);
  const maxDepth = Math.min(Math.max(Math.floor(opts.maxDepth ?? 1), 1), SUBTREE_MAX_DEPTH);
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? MANY_DEFAULT_LIMIT), 1), SUBTREE_MAX_LIMIT);
  const cols = (src) => `${src}.id, ${src}.parent_id, ${src}.sort_key, ${src}.task_status, ${src}.origin, ${src}.created_by, ${src}.perm_class, ${src}.owner_id, ${src}.page_name, ${src}.created_at, ${src}.updated_at, ${src}.rowid AS rid${opts.content ? `, ${src}.content` : ""}${opts.meta ? `, ${src}.metadata_json` : ""}`;
  const ph = uniq2.map((_, i) => `?${i + 4}`).join(",");
  const r = await db.all(
    `WITH RECURSIVE sub AS (
       SELECT ${cols("b")}, 0 AS depth, b.id AS top FROM entries b WHERE b.id IN (${ph}) AND b.src_id IS NULL AND (?3 IS NULL OR b.owner_id = ?3)
       UNION ALL
       SELECT ${cols("e")}, sub.depth + 1, sub.top FROM entries e JOIN sub ON e.parent_id = sub.id WHERE sub.depth < ?1
     )
     SELECT * FROM sub ORDER BY depth, sort_key IS NULL, sort_key, created_at, rid LIMIT ?2`,
    [maxDepth, limit + uniq2.length + 1, opts.owner ?? null, ...uniq2]
  );
  const rows = r.results ?? [];
  const truncated0 = rows.length > limit + uniq2.length;
  const kept = truncated0 ? rows.slice(0, limit + uniq2.length) : rows;
  const kidRows = kept.filter((x) => Number(x.depth) > 0);
  const named = await decorate(db, kidRows, !!opts.content, opts.template !== false, !!opts.meta);
  const groups = /* @__PURE__ */ new Map();
  const missing = [];
  for (const x of kept) if (Number(x.depth) === 0) groups.set(String(x.id), { id: String(x.id), task_status: x.task_status ?? null, children: [] });
  const decorated = named.map((n2, i) => ({ ...n2, depth: Number(kidRows[i].depth), top: String(kidRows[i].top) }));
  for (const n2 of decorated) {
    const g = groups.get(n2.top);
    if (g) {
      const { top: _t, ...node } = n2;
      g.children.push(node);
    }
  }
  for (const id of uniq2) if (!groups.has(id)) missing.push(id);
  let deeper = truncated0;
  let readExtra = 0;
  if (!deeper && maxDepth < SUBTREE_MAX_DEPTH) {
    const edge = decorated.filter((n2) => n2.depth === maxDepth && groups.has(n2.top)).map((n2) => n2.id);
    let extra = 0;
    for (let i = 0; i < edge.length && !deeper; i += MANY_MAX_IDS) {
      const chunk = edge.slice(i, i + MANY_MAX_IDS);
      const more = await db.all(`SELECT 1 AS x FROM entries WHERE parent_id IN (${chunk.map(() => "?").join(",")}) LIMIT 1`, chunk);
      extra += rr(more.meta);
      deeper = (more.results ?? []).length > 0;
    }
    readExtra = extra;
  }
  return { rows_read: (r.meta?.rows_read ?? 0) + readExtra, data: { groups: uniq2.filter((id) => groups.has(id)).map((id) => groups.get(id)), missing, truncated: deeper, max_depth: maxDepth } };
}
function progressOf(closed, total, rootDone) {
  return { open: total - closed, closed, total, percent: total ? Math.round(closed * 100 / total) : rootDone ? 100 : 0 };
}
async function rollupOf(db, id, opts = {}) {
  if (!await nodeExists(db, id, opts.owner)) throw new TreeError("not_found", `\u7BC0\u9EDE ${id} \u4E0D\u5B58\u5728`, 404);
  const maxDepth = Math.min(Math.max(Math.floor(opts.maxDepth ?? SUBTREE_MAX_DEPTH), 0), SUBTREE_MAX_DEPTH);
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? SUBTREE_MAX_LIMIT), 1), SUBTREE_MAX_LIMIT);
  const r = await db.all(
    `WITH RECURSIVE sub(id, parent_id, task_status, page_name, depth) AS (
       SELECT b.id, b.parent_id, b.task_status, b.page_name, 0 FROM entries b WHERE b.id = ?1
       UNION ALL
       SELECT e.id, e.parent_id, e.task_status, e.page_name, sub.depth + 1 FROM entries e JOIN sub ON e.parent_id = sub.id WHERE sub.depth < ?2
     )
     SELECT id, parent_id, task_status, page_name, depth FROM sub ORDER BY depth LIMIT ?3`,
    [id, maxDepth, limit + 1]
  );
  let read = rr(r.meta);
  let rows = r.results ?? [];
  let truncated = rows.length > limit;
  if (truncated) rows = rows.slice(0, limit);
  const kids = /* @__PURE__ */ new Map();
  for (const n2 of rows) if (n2.id !== id && n2.parent_id) {
    const l = kids.get(n2.parent_id) ?? [];
    l.push(n2);
    kids.set(n2.parent_id, l);
  }
  if (!truncated && maxDepth < SUBTREE_MAX_DEPTH) {
    const edge = rows.filter((n2) => n2.depth === maxDepth).map((n2) => n2.id);
    if (edge.length > 0) {
      const more = await db.all(`SELECT 1 AS x FROM entries WHERE parent_id IN (${edge.map(() => "?").join(",")}) LIMIT 1`, edge);
      read += rr(more.meta);
      truncated = (more.results ?? []).length > 0;
    }
  }
  const memo = /* @__PURE__ */ new Map();
  const tally = (nid) => {
    const hit = memo.get(nid);
    if (hit) return hit;
    const out = { closed: 0, total: 0, untracked: 0, by: {} };
    for (const k of kids.get(nid) ?? []) {
      if ((kids.get(k.id) ?? []).length > 0) {
        const s = tally(k.id);
        out.closed += s.closed;
        out.total += s.total;
        out.untracked += s.untracked;
        for (const [st, n2] of Object.entries(s.by)) out.by[st] = (out.by[st] ?? 0) + n2;
      } else if (k.task_status === null) {
        out.untracked++;
      } else {
        out.total++;
        if (isLeafDone(k.task_status)) out.closed++;
        out.by[k.task_status] = (out.by[k.task_status] ?? 0) + 1;
      }
    }
    memo.set(nid, out);
    return out;
  };
  const self = rows.find((n2) => n2.id === id);
  const t = tally(id);
  const rootDone = isLeafDone(self.task_status);
  const prog = progressOf(t.closed, t.total, rootDone);
  const children = (kids.get(id) ?? []).map((k) => {
    const isLeaf = (kids.get(k.id) ?? []).length === 0;
    const s = isLeaf ? { closed: isLeafDone(k.task_status) ? 1 : 0, total: k.task_status === null ? 0 : 1 } : tally(k.id);
    return { id: k.id, task_status: k.task_status, page_name: k.page_name, ...progressOf(s.closed, s.total, isLeafDone(k.task_status)) };
  });
  return {
    rows_read: read,
    data: { id, task_status: self.task_status, ...prog, ready_for_visa: t.total > 0 && prog.open === 0, untracked: t.untracked, by_status: t.by, children, truncated }
  };
}
async function settleUp(db, startId) {
  const changed = [];
  let read = 0;
  let cur = startId ?? null;
  for (let guard2 = 0; cur && guard2 < ANCESTORS_MAX_DEPTH; guard2++) {
    const me = await db.all(
      "SELECT id, parent_id, task_status FROM entries WHERE id = ? AND src_id IS NULL",
      [cur]
    );
    read += rr(me.meta);
    const row = (me.results ?? [])[0];
    if (!row) break;
    const kids = await db.all("SELECT task_status FROM entries WHERE parent_id = ? AND task_status IS NOT NULL", [cur]);
    read += rr(kids.meta);
    const st = (kids.results ?? []).map((k) => k.task_status);
    let next = null;
    let reason = "all_children_done";
    if (st.length === 0) {
      if (row.task_status === READY_STATUS) {
        next = OPEN_STATUS;
        reason = "no_children";
      }
    } else if (st.every(isDoneish)) {
      if (!isDoneish(row.task_status)) next = READY_STATUS;
    } else if (isDoneish(row.task_status)) {
      next = OPEN_STATUS;
      reason = "child_not_done";
    }
    if (next === null) break;
    await db.run("UPDATE entries SET task_status = ?, updated_at = unixepoch() WHERE id = ?", [next, cur]);
    changed.push({ id: cur, from: row.task_status, to: next, reason });
    cur = row.parent_id;
  }
  return { changed, rows_read: read };
}
async function moveAndSettle(db, id, input) {
  const before = await db.all("SELECT parent_id FROM entries WHERE id = ? AND src_id IS NULL", [id]);
  const oldParent = (before.results ?? [])[0]?.parent_id ?? null;
  const moved = await moveNode(db, id, input);
  if (input.settle === false) return { ...moved, settled: [] };
  let read = (moved.rows_read ?? 0) + rr(before.meta);
  const settled = [];
  for (const p of /* @__PURE__ */ new Set([oldParent, input.parent_id])) {
    if (!p) continue;
    const s = await settleUp(db, p);
    read += s.rows_read;
    settled.push(...s.changed);
  }
  return { ...moved, rows_read: read, settled };
}
async function readNodeBefore(db, id) {
  const r = await db.first("SELECT parent_id, task_status FROM entries WHERE id = ? AND src_id IS NULL", [id]);
  return r ?? null;
}
async function settleAfterWrite(db, id, before) {
  const now = await readNodeBefore(db, id);
  if (!now) return { changed: [], rows_read: 0 };
  const parents = /* @__PURE__ */ new Set();
  if (before === null) {
    if (now.parent_id && now.task_status !== null) parents.add(now.parent_id);
  } else {
    const statusChanged = before.task_status !== now.task_status;
    const parentChanged = before.parent_id !== now.parent_id;
    if (now.parent_id && (statusChanged || parentChanged)) parents.add(now.parent_id);
    if (before.parent_id && parentChanged) parents.add(before.parent_id);
  }
  const out = { changed: [], rows_read: 0 };
  for (const p of parents) {
    const s = await settleUp(db, p);
    out.changed.push(...s.changed);
    out.rows_read += s.rows_read;
  }
  return out;
}
function titleAndText(n2) {
  const content = (n2.content ?? "").replace(/\r\n/g, "\n").trim();
  if (n2.page_name && n2.page_name.trim()) return { title: n2.page_name.trim(), text: content };
  const nl = content.indexOf("\n");
  const first = (nl < 0 ? content : content.slice(0, nl)).replace(/^#+\s*/, "").trim();
  if (!first) return { title: n2.id, text: "" };
  return { title: first.length > 100 ? first.slice(0, 100) + "\u2026" : first, text: nl < 0 ? "" : content.slice(nl + 1).trim() };
}
async function flattenOf(db, id, opts = {}) {
  const sub = await subtreeOf(db, id, { owner: opts.owner, content: true, maxDepth: opts.maxDepth, limit: opts.limit });
  const out = [];
  const walk = (n2) => {
    const { title, text } = titleAndText(n2);
    out.push({ id: n2.id, depth: n2.depth, title, text, task_status: n2.task_status, template: n2.template, parent_id: n2.parent_id });
    for (const c of n2.children ?? []) walk(c);
  };
  walk(sub.data.root);
  const md = [];
  for (const b of out) {
    md.push(`${"#".repeat(Math.min(b.depth + 1, 6))} ${b.title}${opts.ids ? ` <!-- id:${b.id} -->` : ""}`);
    if (b.text) md.push("", b.text);
    md.push("");
  }
  return { rows_read: sub.rows_read, data: { blocks: out, markdown: md.join("\n").trimEnd() + "\n", count: out.length, truncated: sub.data.truncated } };
}
var QUERY_SORTS = ["created_at", "updated_at", "page_name", "sort_key", "depth"];
var QUERY_MAX_LIMIT = 200;
var QUERY_SCAN_CAP = 3e3;
var QUERY_MAX_WINDOW_DAYS = 31;
var likeEsc = (s) => s.replace(/[\\%_]/g, (m) => `\\${m}`);
async function queryNodes(db, q) {
  const limit = Math.min(Math.max(Math.floor(q.limit ?? 50), 1), QUERY_MAX_LIMIT);
  const offset = Math.min(Math.max(Math.floor(q.offset ?? 0), 0), 5e3);
  const sort = q.sort ?? "created_at";
  if (!QUERY_SORTS.includes(sort)) throw new TreeError("bad_sort", `sort \u53EA\u80FD\u662F ${QUERY_SORTS.join("\uFF0F")}`);
  const dir = q.order === "asc" ? "ASC" : "DESC";
  const needContent = !!q.content || !!(q.q && q.q.trim());
  const scope = q.under ? "subtree" : q.template ? "template" : "window";
  const conds = [];
  const params = [];
  let tplId;
  if (q.template) {
    tplId = await templateIdByName(db, q.template);
    if (!tplId) return { rows_read: 0, data: { nodes: [], total_matched: 0, scan_capped: false, scope } };
  }
  if (q.status && q.status.length > 0) {
    conds.push(`task_status IN (${q.status.map(() => "?").join(",")})`);
    params.push(...q.status);
  }
  if (q.created_by) {
    conds.push("created_by = ?");
    params.push(q.created_by);
  }
  if (q.perm_class) {
    conds.push("perm_class = ?");
    params.push(q.perm_class);
  }
  if (q.parent_id) {
    conds.push("parent_id = ?");
    params.push(q.parent_id);
  }
  if (q.origin) {
    if (q.origin.endsWith("*")) {
      conds.push("origin LIKE ? ESCAPE '\\'");
      params.push(likeEsc(q.origin.slice(0, -1)) + "%");
    } else {
      conds.push("origin = ?");
      params.push(q.origin);
    }
  }
  if (q.created_from !== void 0) {
    conds.push("created_at >= ?");
    params.push(q.created_from);
  }
  if (q.created_to !== void 0) {
    conds.push("created_at < ?");
    params.push(q.created_to);
  }
  if (q.updated_from !== void 0) {
    conds.push("updated_at >= ?");
    params.push(q.updated_from);
  }
  if (q.updated_to !== void 0) {
    conds.push("updated_at < ?");
    params.push(q.updated_to);
  }
  if (q.q && q.q.trim()) {
    const pat = `%${likeEsc(q.q.trim().slice(0, 40))}%`;
    conds.push("(page_name LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')");
    params.push(pat, pat);
  }
  const colList = ["id", "parent_id", "sort_key", "task_status", "origin", "created_by", "perm_class", "owner_id", "page_name", "created_at", "updated_at", ...needContent ? ["content"] : []];
  const orderBy = () => {
    switch (sort) {
      case "sort_key":
        return `sort_key IS NULL, sort_key ${dir}, created_at, id`;
      case "depth":
        return `depth ${dir}, sort_key IS NULL, sort_key, created_at, id`;
      case "page_name":
        return `page_name IS NULL, page_name ${dir}, id`;
      default:
        return `${sort} ${dir}, id`;
    }
  };
  if (q.under) {
    if (!await nodeExists(db, q.under, q.owner)) throw new TreeError("not_found", `\u7BC0\u9EDE ${q.under} \u4E0D\u5B58\u5728`, 404);
    const maxDepth = Math.min(Math.max(Math.floor(q.max_depth ?? SUBTREE_MAX_DEPTH), 0), SUBTREE_MAX_DEPTH);
    const pre = (src) => colList.map((x) => `${src}.${x}`).join(", ");
    const where2 = [...q.include_self ? [] : ["id <> ?1"], ...conds];
    if (tplId) {
      where2.push(belongsToSql("id"));
      params.push(tplId);
    }
    const cte = `WITH RECURSIVE sub AS (
         SELECT ${pre("b")}, 0 AS depth FROM entries b WHERE b.id = ?1
         UNION ALL
         SELECT ${pre("e")}, sub.depth + 1 FROM entries e JOIN sub ON e.parent_id = sub.id WHERE sub.depth < ?2
         LIMIT ?3
       )`;
    const head = [q.under, maxDepth, QUERY_SCAN_CAP + 1];
    const r2 = await db.all(
      `${cte}
       SELECT *, COUNT(*) OVER () AS total_matched, (SELECT COUNT(*) FROM sub) AS scanned FROM sub${where2.length ? ` WHERE ${where2.join(" AND ")}` : ""}
       ORDER BY ${orderBy()} LIMIT ? OFFSET ?`,
      [...head, ...params, limit, offset]
    );
    let read = r2.meta?.rows_read ?? 0;
    const rows2 = r2.results ?? [];
    let scanned = rows2.length ? Number(rows2[0].scanned) : -1;
    if (scanned < 0) {
      const c = await db.first(`${cte} SELECT COUNT(*) AS n FROM sub`, head);
      scanned = c?.n ?? 0;
      read += 0;
    }
    const nodes2 = (await decorate(db, rows2, !!q.content)).map((n2, i) => ({ ...n2, depth: Number(rows2[i].depth) }));
    return { rows_read: read, data: { nodes: nodes2, total_matched: rows2.length ? Number(rows2[0].total_matched) : 0, scan_capped: scanned > QUERY_SCAN_CAP, scope } };
  }
  if (!q.owner) throw new TreeError("unscoped_query", "\u8981\u67E5\u8A62\u8ACB\u7D66\u7BC4\u570D\uFF1Aunder\uFF08\u67D0\u7BC0\u9EDE\u7684\u5B50\u6A39\uFF09\u3001\u6216 owner_id \u52A0 template\u3001\u6216 owner_id \u52A0\u6709\u754C\u7684\u65E5\u671F\u8996\u7A97\uFF08created_from\uFF0Bcreated_to\uFF09");
  if (sort === "depth") throw new TreeError("bad_sort", "sort=depth \u53EA\u5728 under \u7BC4\u570D\u53EF\u7528");
  const windowOk = q.created_from !== void 0 && q.created_to !== void 0 && q.created_to > q.created_from && q.created_to - q.created_from <= QUERY_MAX_WINDOW_DAYS * 86400;
  if (!tplId && !windowOk) throw new TreeError("unscoped_query", `\u6C92\u7D66 under\uFF0Ftemplate \u6642\uFF0C\u65E5\u671F\u8996\u7A97\u8981\u6709\u4E0A\u4E0B\u754C\u4E14\u4E0D\u8D85\u904E ${QUERY_MAX_WINDOW_DAYS} \u5929\uFF08created_from\uFF0Bcreated_to\uFF0Cepoch \u79D2\uFF09\u2014\u2014\u4E0D\u9ED8\u9ED8\u6383\u6574\u500B\u79DF\u6236`);
  let from = "entries";
  const fromParams = [];
  const where = [...conds];
  if (tplId) {
    const m = membersOf(tplId, q.owner);
    from = m.from;
    fromParams.push(...m.params);
    where.push("owner_id = ?");
    params.push(q.owner);
  } else {
    where.push("owner_id = ?", "src_id IS NULL", notStructureSql());
    params.push(q.owner);
  }
  const r = await db.all(
    `SELECT ${colList.join(", ")}, COUNT(*) OVER () AS total_matched FROM ${from} WHERE ${where.join(" AND ")} ORDER BY ${orderBy()} LIMIT ? OFFSET ?`,
    [...fromParams, ...params, limit, offset]
  );
  const rows = r.results ?? [];
  const nodes = await decorate(db, rows, !!q.content);
  return { rows_read: r.meta?.rows_read ?? null, data: { nodes, total_matched: rows.length ? Number(rows[0].total_matched) : 0, scan_capped: false, scope } };
}

// kbdb/src/actions/same-thing.ts
init_kind();
init_entry_crud();

// kbdb/src/actions/entity-resolve.ts
init_entity_canon();
init_library_predicate();
init_record_crud();
init_kind();
init_embed();
init_select();
var TPL_ENTITY_ID = "tpl-entity";
var TPL_ENTITY_NAME = "entity";
var TPL_ALIAS_ID = "tpl-alias";
var TPL_ALIAS_NAME = "alias";
var ENTITY_SLOTS_DEF = ["name", "description", "alias"];
var DEFAULT_NORMALIZE_MIN_SCORE = 0.8;
var DEFAULT_JUDGE_MIN_SCORE = 0.55;
var MAX_JUDGE_CANDIDATES = 2;
var DEFAULT_RECENT_WINDOW_SEC = 600;
var MAX_RECENT_CANDIDATES = 20;
var entityLibraryExpr = (alias) => ENTRY_LIBRARY.replace(/metadata_json/g, `${alias}.metadata_json`);
function normLibrary(raw2) {
  if (typeof raw2 !== "string") return void 0;
  const v = raw2.trim();
  return v === "" ? void 0 : v;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const n2 = Math.min(a.length, b.length);
  for (let i = 0; i < n2; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
async function recentNeighbors(env, db, tplId, owner, vec, seen, library) {
  const n2 = Number(env.ENTITY_RECENT_WINDOW_SEC);
  const windowSec = Number.isFinite(n2) && n2 >= 0 ? n2 : DEFAULT_RECENT_WINDOW_SEC;
  if (windowSec === 0) return [];
  const since = Math.floor(Date.now() / 1e3) - windowSec;
  const rows = await db.all(
    `SELECT e.id AS id, e.content AS name, d.content AS description
       FROM entries b JOIN entries e ON e.id = b.src_id JOIN entries d ON d.id = e.id || '~v~description'
      WHERE b.dst_id = ? AND b.rel_id = '${SYS_BELONGS}' AND b.created_at >= ? AND +b.owner_id = ?
        AND COALESCE(json_extract(e.metadata_json, '$.status'), '') != 'deprecated'${library ? `
        AND ${entityLibraryExpr("e")} = ?` : ""}
      ORDER BY b.created_at DESC LIMIT ?`,
    [tplId, since, owner, ...library ? [library] : [], MAX_RECENT_CANDIDATES + seen.size]
  );
  const cands = (rows.results ?? []).filter((r) => !seen.has(r.id)).slice(0, MAX_RECENT_CANDIDATES);
  if (cands.length === 0) return [];
  const vecs = await embedManyForEntity(env, cands.map((r) => `${r.name}\uFF1A${r.description}`));
  if (!vecs || vecs.length !== cands.length) return [];
  return cands.map((r, i) => ({ id: r.id, score: cosine(vec, vecs[i]) })).sort((a, b) => b.score - a.score);
}
var EntityError = class extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
  status;
};
async function digest(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
var entityIdOf = async (owner, canonical) => `ent_${await digest(`${owner}\0${canonical}`)}`;
var aliasIdOf = async (owner, alias) => `als_${await digest(`${owner}\0${alias}`)}`;
function minScore(env) {
  const n2 = Number(env.ENTITY_NORMALIZE_MIN_SCORE);
  return Number.isFinite(n2) && n2 > 0 && n2 <= 1 ? n2 : DEFAULT_NORMALIZE_MIN_SCORE;
}
function judgeMinScore(env, threshold) {
  const n2 = Number(env.ENTITY_JUDGE_MIN_SCORE);
  const v = Number.isFinite(n2) && n2 > 0 && n2 < 1 ? n2 : DEFAULT_JUDGE_MIN_SCORE;
  return Math.min(v, threshold);
}
var JUDGE_SYSTEM = "\u4F60\u5224\u65B7\u5169\u500B\u540D\u5B57\u662F\u4E0D\u662F\u5728\u6307\u300C\u540C\u4E00\u500B\u771F\u5BE6\u4E16\u754C\u7684\u6771\u897F\u300D\uFF08\u540C\u4E00\u500B\u4EBA\u3001\u540C\u4E00\u9593\u516C\u53F8\u3001\u540C\u4E00\u500B\u7522\u54C1\u2026\u2026\uFF09\u3002\u53EA\u770B\u63CF\u8FF0\u5BEB\u7684\u4E8B\u5BE6\uFF0C\u4E0D\u770B\u540D\u5B57\u50CF\u4E0D\u50CF\u3002\u540C\u4E00\u500B\u6771\u897F\u7684\u4E0D\u540C\u7A31\u547C\u3001\u66B1\u7A31\u3001\u5916\u865F\u3001\u8B6F\u540D \u21D2 same\uFF1B\u76F8\u95DC\u4F46\u4E0D\u662F\u540C\u4E00\u500B\uFF08\u4F8B\u5982\u5275\u8FA6\u4EBA\u8207\u4ED6\u7684\u516C\u53F8\u3001\u7522\u54C1\u8207\u88FD\u9020\u5546\u3001\u4E0A\u4E0B\u4F4D\u6982\u5FF5\uFF09\u21D2 different\uFF1B\u62FF\u4E0D\u6E96 \u21D2 different\u3002\u53EA\u56DE\u4E00\u500B\u5B57\uFF1Asame \u6216 different\u3002";
async function judgeSame(env, name, description, cand) {
  const judge = judgeProviderOf(env);
  if (!judge) return "unavailable";
  const user = `\u7532\uFF1A${name}
\u7532\u7684\u63CF\u8FF0\uFF1A${description}
\u4E59\uFF1A${cand.name}
\u4E59\u7684\u63CF\u8FF0\uFF1A${cand.description ?? "\uFF08\u6C92\u6709\u63CF\u8FF0\uFF09"}
\u7532\u548C\u4E59\u662F\u540C\u4E00\u500B\u55CE\uFF1F`;
  try {
    const out = (await judge.complete((env.ENTITY_JUDGE_MODEL ?? "").trim() || judge.defaultModel, JUDGE_SYSTEM, user)).trim().toLowerCase();
    return /^same\b/.test(out) ? "same" : "different";
  } catch {
    return "failed";
  }
}
async function ensureEntityTemplate(db) {
  let tpl = await getTemplate(db, TPL_ENTITY_NAME);
  if (!tpl) {
    try {
      tpl = await createTemplate(db, {
        id: TPL_ENTITY_ID,
        name: TPL_ENTITY_NAME,
        description: "\u6B63\u5F0F entity\uFF1A\u540D\u5B57\u3001\u4E00\u53E5\u63CF\u8FF0\u3001\u5225\u540D\u3002\u6BCF\u500B\u5E33\u865F\u6BCF\u500B\u540D\u5B57\u53EA\u6709\u4E00\u7B46\u3002",
        slots: [...ENTITY_SLOTS_DEF]
      }, { skipShapeGate: true });
    } catch {
      tpl = await getTemplate(db, TPL_ENTITY_NAME);
    }
    if (!tpl) throw new Error("entity template \u5EFA\u7ACB\u5931\u6557");
    return tpl.id;
  }
  let have = [];
  try {
    have = JSON.parse(tpl.slots_json);
  } catch {
    have = [];
  }
  const missing = ENTITY_SLOTS_DEF.filter((s) => !have.includes(s));
  if (missing.length > 0) await updateTemplate(db, tpl.id, { slots: [...have, ...missing] });
  return tpl.id;
}
async function ensureAliasTemplate(db) {
  const tpl = await getTemplate(db, TPL_ALIAS_NAME);
  if (tpl) return tpl.id;
  try {
    return (await createTemplate(db, { id: TPL_ALIAS_ID, name: TPL_ALIAS_NAME, description: "\u6B63\u5F0F entity \u7684\u5225\u540D\uFF08\u53EA\u6709\u4E00\u689D\u6B78\u5C6C\u8207\u4E00\u689D\u6307\u56DE\u6B63\u5F0F entity \u7684\u95DC\u4FC2\uFF0C\u81EA\u5DF1\u6C92\u6709\u5411\u91CF\uFF09\u3002", slots: ["name"] }, { skipShapeGate: true })).id;
  } catch {
    const again = await getTemplate(db, TPL_ALIAS_NAME);
    if (!again) throw new Error("alias template \u5EFA\u7ACB\u5931\u6557");
    return again.id;
  }
}
var isEntityExpr = (idExpr) => `EXISTS (SELECT 1 FROM entries b WHERE b.id = 'relb_' || ${idExpr} || '_' || ?)`;
async function findEntity(db, owner, rawName) {
  const canon = canonicalEntity(rawName);
  const id = await entityIdOf(owner, canon);
  const tpl = await getTemplate(db, TPL_ENTITY_NAME);
  if (!tpl) return null;
  const hit = await db.first(`SELECT e.id AS id, e.content AS content, ${entityLibraryExpr("e")} AS lib FROM entries e WHERE e.id = ? AND ${isEntityExpr("e.id")}`, [id, tpl.id]);
  if (hit) return { id: hit.id, name: hit.content, matched_by: "canonical", library: libraryOfValue(hit.lib) };
  const aid = await aliasIdOf(owner, canon);
  const holder = await db.first(
    `SELECT e.id AS id, e.content AS content, ${entityLibraryExpr("e")} AS lib FROM entries r JOIN entries e ON e.id = r.src_id
      WHERE r.dst_id = ? AND r.rel_id = ? AND ${isEntityExpr("e.id")} LIMIT 1`,
    [aid, fieldEntryId(tpl.id, "alias"), tpl.id]
  );
  return holder ? { id: holder.id, name: holder.content, matched_by: "alias", library: libraryOfValue(holder.lib) } : null;
}
async function attachAlias(db, tplId, owner, entityId, aliasName, library) {
  const aid = await aliasIdOf(owner, aliasName);
  const same2 = await db.first(`SELECT e.id AS id FROM entries e WHERE e.id = ? AND ${isEntityExpr("e.id")}`, [await entityIdOf(owner, aliasName), tplId]);
  if (same2) return same2.id === entityId;
  const aliasTpl = await ensureAliasTemplate(db);
  await insertEntryRow(db, { id: aid, content: aliasName, owner_id: owner, ...library ? { metadata_json: JSON.stringify({ library }) } : {} }, { ignore: true });
  await insertBelongs(db, aid, aliasTpl, owner);
  await insertEntryRow(db, { id: fieldEntryId(tplId, "alias"), content: "alias" }, { ignore: true });
  await insertEntryRow(db, { id: `rela_${entityId}~${aid}`, owner_id: owner, src_id: entityId, rel_id: fieldEntryId(tplId, "alias"), dst_id: aid }, { ignore: true });
  return true;
}
async function resolveEntity(env, db, input) {
  const owner = (input.owner_id ?? "").trim();
  if (!owner) throw new EntityError("owner_id \u5FC5\u586B");
  if (typeof input.name !== "string" || !input.name.trim()) throw new EntityError("name \u5FC5\u586B\uFF08\u975E\u7A7A\u5B57\u4E32\uFF09");
  const canon = canonicalEntity(input.name);
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const library = normLibrary(input.library);
  const tplId = await ensureEntityTemplate(db);
  const mismatch = (entityLib) => library && libraryOfValue(entityLib) !== library ? { library_mismatch: true } : {};
  const known = await findEntity(db, owner, canon);
  if (known) {
    if (description && await fillDescriptionIfEmpty(db, tplId, known.id, owner, description, known.library === "general" ? void 0 : known.library)) {
      const row2 = await db.first("SELECT * FROM entries WHERE id = ?", [known.id]);
      if (row2) await embedOnWrite(env, row2).catch(() => false);
    }
    return { entity_id: known.id, name: known.name, matched_by: known.matched_by, created: false, library: known.library, ...mismatch(known.library), alias_added: false, vector: "skipped" };
  }
  let vec = null;
  let vectorState = "no_description";
  let judgeState = "not_needed";
  let judgeCalls = 0;
  if (description) {
    if (!embedEnabled(env)) {
      vectorState = "unavailable";
    } else {
      try {
        vec = await embedForEntity(env, `${canon}\uFF1A${description}`);
        vectorState = vec ? "compared" : "failed";
      } catch {
        vectorState = "failed";
      }
    }
  }
  if (vec) {
    const threshold = minScore(env);
    let neighbors = [];
    try {
      neighbors = await nearestEntities(env, vec, owner, 3);
    } catch {
      vectorState = "failed";
    }
    const recentIds = /* @__PURE__ */ new Set();
    if (vectorState !== "failed" && !neighbors.some((n2) => n2.score >= threshold)) {
      try {
        const extra = await recentNeighbors(env, db, tplId, owner, vec, new Set(neighbors.map((n2) => n2.id)), library);
        for (const x of extra) recentIds.add(x.id);
        if (extra.length) neighbors = [...neighbors, ...extra].sort((a, b) => b.score - a.score);
      } catch {
      }
    }
    for (const n2 of neighbors) {
      if (recentIds.has(n2.id)) continue;
      if (n2.score < threshold) break;
      const target = await db.first(
        `SELECT e.id AS id, e.content AS content FROM entries e WHERE e.id = ? AND e.owner_id = ? AND ${isEntityExpr("e.id")}
            AND COALESCE(json_extract(e.metadata_json, '$.status'), '') != 'deprecated'${library ? ` AND ${entityLibraryExpr("e")} = ?` : ""}`,
        [n2.id, owner, tplId, ...library ? [library] : []]
      );
      if (!target) continue;
      if (!await attachAlias(db, tplId, owner, target.id, canon, library)) continue;
      return { entity_id: target.id, name: target.content, matched_by: "vector", created: false, library: library ?? "general", alias_added: true, score: n2.score, vector: "compared", judge: "not_needed", judge_calls: 0 };
    }
    const gray = neighbors.filter((n2) => n2.score >= judgeMinScore(env, threshold) && (n2.score < threshold || recentIds.has(n2.id))).slice(0, MAX_JUDGE_CANDIDATES);
    judgeState = gray.length ? "different" : "not_needed";
    for (const n2 of gray) {
      const cand = await db.first(
        `SELECT e.id AS id, e.content AS content, d.content AS description FROM entries e LEFT JOIN entries d ON d.id = e.id || '~v~description'
          WHERE e.id = ? AND e.owner_id = ? AND ${isEntityExpr("e.id")} AND COALESCE(json_extract(e.metadata_json, '$.status'), '') != 'deprecated'${library ? ` AND ${entityLibraryExpr("e")} = ?` : ""}`,
        [n2.id, owner, tplId, ...library ? [library] : []]
      );
      if (!cand) continue;
      judgeCalls++;
      const verdict = await judgeSame(env, canon, description, { name: cand.content, description: cand.description });
      judgeState = verdict;
      if (verdict === "unavailable" || verdict === "failed") break;
      if (verdict !== "same") continue;
      if (!await attachAlias(db, tplId, owner, cand.id, canon, library)) continue;
      return { entity_id: cand.id, name: cand.content, matched_by: "ai", created: false, library: library ?? "general", alias_added: true, score: n2.score, vector: "compared", judge: "same", judge_calls: judgeCalls };
    }
  }
  const id = await entityIdOf(owner, canon);
  await insertEntryRow(db, { id, content: canon, owner_id: owner, metadata_json: JSON.stringify(library ? { embed: true, library } : { embed: true }) }, { ignore: true });
  await createRecord(db, {
    template: tplId,
    record_id: id,
    owner_id: owner,
    values: description ? { name: canon, description } : { name: canon },
    derived_cell_ids: true
  });
  if (library) {
    await db.run(
      `UPDATE entries SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.library', ?) WHERE id IN (?, ?)`,
      [library, derivedCellIds(id, "name").value, derivedCellIds(id, "description").value]
    );
  }
  const row = await db.first("SELECT * FROM entries WHERE id = ?", [id]);
  if (row) await embedOnWrite(env, row, vec ? { vec } : {}).catch(() => false);
  return { entity_id: id, name: canon, matched_by: "new", created: true, library: library ?? "general", alias_added: false, vector: vectorState, judge: judgeState, judge_calls: judgeCalls };
}
async function fillDescriptionIfEmpty(db, tplId, entityId, owner, description, library) {
  const ids = derivedCellIds(entityId, "description");
  const exists = await db.first("SELECT id FROM entries WHERE id = ?", [ids.value]);
  if (exists) return false;
  await insertEntryRow(db, { id: ids.value, content: description, owner_id: owner, ...library ? { metadata_json: JSON.stringify({ library }) } : {} }, { ignore: true });
  await insertEntryRow(db, { id: ids.relation, owner_id: owner, src_id: entityId, rel_id: fieldEntryId(tplId, "description"), dst_id: ids.value }, { ignore: true });
  await insertEntryRow(db, { id: fieldEntryId(tplId, "description"), content: "description" }, { ignore: true });
  await db.run(`UPDATE entries SET is_embedded = 0 WHERE id = ?`, [entityId]);
  return true;
}
async function entityCatalog(db, owner, limit = 200, offset = 0, libraries) {
  const n2 = Math.min(Math.max(Math.trunc(limit) || 200, 1), 500);
  const o = Math.max(Math.trunc(offset) || 0, 0);
  const libs = libraries && libraries.length > 0 ? libraries : void 0;
  const tpl = await getTemplate(db, TPL_ENTITY_NAME);
  if (!tpl) return [];
  const res = await db.all(
    `SELECT e.id AS id, e.content AS name, d.content AS description
       FROM entries b JOIN entries e ON e.id = b.src_id LEFT JOIN entries d ON d.id = e.id || '~v~description'
      WHERE b.dst_id = ? AND b.rel_id = '${SYS_BELONGS}' AND +b.owner_id = ?
        AND COALESCE(json_extract(e.metadata_json, '$.status'), '') != 'deprecated'${libs ? `
        AND ${entityLibraryExpr("e")} IN (${libs.map(() => "?").join(",")})` : ""}
      ORDER BY b.created_at DESC, e.id LIMIT ? OFFSET ?`,
    [tpl.id, owner, ...libs ?? [], n2, o]
  );
  return res.results ?? [];
}

// kbdb/src/actions/same-thing.ts
var SAME_MAX = 6;
var SAME_MIN_SCORE = 0.1;
var SAME_REL = 0.15;
var SAME_COMMON = 0.2;
var SAME_SHARED = 8;
var SAME_SHARED_FRAC = 0.5;
var SAME_SHARED_MIN = 4;
var SAME_STRONG_SCORE = 0.3;
var SAME_STRONG_SHARED = 6;
var SAME_NOVEL_W = 0.1;
var SAME_BODY_W = 0.6;
var SAME_QBODY_W = 0.25;
var SAME_DOC_HEAD = 800;
var SAME_Q_HEAD = 1200;
var SAME_QTOK = 400;
var SAME_LAYER_LIMIT = 30;
var SAME_POOL_FLOOR = 50;
var STOP = /* @__PURE__ */ new Set(["the", "and", "for", "with", "that", "this", "not", "you", "are", "was", "but", "can", "has", "have", "will", "from", "into", "http", "https", "com", "www"]);
function clean(s) {
  let t = String(s ?? "").toLowerCase();
  t = t.replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ");
  t = t.replace(/【身份】[^\n]*/g, " ");
  t = t.replace(/身為|我才不會|我才不用|我才能|我才可以|我才|我要/g, " ");
  return t;
}
function sameTokens(s) {
  const out = /* @__PURE__ */ new Set();
  const c = clean(s);
  for (const run of c.match(/[㐀-鿿]+/g) ?? []) for (let j = 0; j + 1 < run.length; j++) out.add(run.slice(j, j + 2));
  for (const w of c.match(/[a-z][a-z0-9_]{2,}/g) ?? []) if (!STOP.has(w)) out.add(w);
  return out;
}
function titleOf(d) {
  if (d.page_name && d.page_name.trim()) return d.page_name.trim();
  const first = d.head.replace(/\r\n/g, "\n").split("\n").find((l) => l.trim()) ?? "";
  return first.replace(/^#+\s*/, "").trim().slice(0, 100) || d.id;
}
function summaryOf(head) {
  const s = head.replace(/```[\s\S]*?```/g, " ").replace(/【身份】[^\n]*/g, " ").replace(/[#>*`\-]+/g, " ").replace(/\s+/g, " ").trim();
  return s.length > 90 ? s.slice(0, 90) + "\u2026" : s;
}
function rankSame(docs, title, body, exclude) {
  const tt = sameTokens(title);
  const bt = sameTokens(body.slice(0, SAME_Q_HEAD));
  const toks = [];
  const w = /* @__PURE__ */ new Map();
  for (const k of tt) {
    toks.push(k);
    w.set(k, 1);
  }
  for (const k of bt) if (!w.has(k)) {
    toks.push(k);
    w.set(k, SAME_QBODY_W);
  }
  if (toks.length > SAME_QTOK) toks.length = SAME_QTOK;
  const N = Math.max(docs.length, SAME_POOL_FLOOR);
  const maxDf = Math.max(2, Math.floor(N * SAME_COMMON));
  const need = Math.max(SAME_SHARED_MIN, Math.min(SAME_SHARED, Math.ceil(toks.length * SAME_SHARED_FRAC)));
  const docTitleTok = docs.map((d) => sameTokens(titleOf(d)));
  const docAllTok = docs.map((d, i) => {
    const s = sameTokens(d.head.slice(0, SAME_DOC_HEAD));
    for (const t of docTitleTok[i]) s.add(t);
    return s;
  });
  const score = docs.map(() => 0);
  const shared = docs.map(() => 0);
  let denom = 0;
  for (const t of toks) {
    const hit = [];
    docs.forEach((_, i) => {
      if (docAllTok[i].has(t)) hit.push(i);
    });
    const df = hit.length;
    if (df > maxDf) continue;
    const wt = (w.get(t) ?? 0) * Math.log((N + 1) / (df + 0.5));
    if (df === 0) {
      denom += wt * SAME_NOVEL_W;
      continue;
    }
    denom += wt;
    for (const i of hit) {
      shared[i]++;
      score[i] += wt * (docTitleTok[i].has(t) ? 1 : SAME_BODY_W);
    }
  }
  if (denom <= 0) return [];
  const all = [];
  docs.forEach((d, i) => {
    if (score[i] <= 0 || exclude.has(d.id)) return;
    const sc = score[i] / denom;
    if (shared[i] < need && !(shared[i] >= SAME_STRONG_SHARED && sc >= SAME_STRONG_SCORE)) return;
    all.push({ doc: d, score: sc });
  });
  all.sort((a, b) => b.score - a.score || (a.doc.id < b.doc.id ? -1 : 1));
  const best = all.length ? all[0].score : 0;
  const out = [];
  for (const c of all) {
    if (out.length >= SAME_MAX) break;
    if (c.score < SAME_MIN_SCORE || c.score < best * SAME_REL) break;
    out.push(c);
  }
  return out;
}
var round2 = (n2) => Math.round(n2 * 100) / 100;
async function findSame(db, input) {
  const owner = input.owner_id.trim();
  const title = input.title.trim();
  const body = (input.body ?? "").slice(0, SAME_Q_HEAD * 2);
  const limit = Math.min(Math.max(Math.floor(input.limit ?? SAME_MAX), 1), SAME_MAX);
  const exclude = new Set(input.exclude ?? []);
  let read = 0;
  const found = /* @__PURE__ */ new Map();
  let tplId;
  if (input.template) {
    const t = await db.first("SELECT id FROM templates WHERE name = ?", [input.template]);
    if (!t) return { candidates: [], rows_read: 0, mode: "none", text_pool: 0 };
    tplId = t.id;
  }
  const fil = (alias, params) => {
    let sql = "";
    if (input.parent_id) {
      sql += ` AND ${alias}.parent_id = ?`;
      params.push(input.parent_id);
    }
    if (tplId) {
      sql += ` AND ${belongsToSql(`${alias}.id`)}`;
      params.push(tplId);
    }
    return sql;
  };
  {
    const params = [title, owner];
    const r = await db.all(
      `SELECT e.id, e.page_name, substr(e.content, 1, ${SAME_DOC_HEAD}) AS head, e.task_status, e.parent_id FROM entries e WHERE e.page_name = ? AND e.owner_id = ? AND e.src_id IS NULL${fil("e", params)} LIMIT 5`,
      params
    );
    read += r.meta?.rows_read ?? 0;
    for (const d of r.results ?? []) {
      if (exclude.has(d.id)) continue;
      found.set(d.id, { id: d.id, title: titleOf({ ...d, head: d.head ?? "" }), summary: summaryOf(d.head ?? ""), task_status: d.task_status ?? null, parent_id: d.parent_id ?? null, score: 1, matched_by: "page_name" });
    }
  }
  if (!input.template || input.template === "entity") {
    const ent = await findEntity(db, owner, title).catch(() => null);
    if (ent && !exclude.has(ent.id) && !found.has(ent.id)) {
      found.set(ent.id, { id: ent.id, title: ent.name, summary: "", task_status: null, parent_id: null, score: 1, matched_by: "entity", entity_match: ent.matched_by });
    }
  }
  let pool = 0;
  const layers = buildFtsCandidateLayers(title);
  if (layers.length > 0) {
    const ids = /* @__PURE__ */ new Set();
    const docs = [];
    for (const layer of layers) {
      const params = [layer, owner];
      const r = await db.all(
        `SELECT e.id, e.page_name, substr(e.content, 1, ${SAME_DOC_HEAD}) AS head, e.task_status, e.parent_id
           FROM entries_fts JOIN entries e ON e.rowid = entries_fts.rowid
          WHERE entries_fts MATCH ? AND e.owner_id = ? AND e.src_id IS NULL${fil("e", params)} LIMIT ${SAME_LAYER_LIMIT}`,
        params
      );
      read += r.meta?.rows_read ?? 0;
      for (const d of r.results ?? []) if (!ids.has(d.id)) {
        ids.add(d.id);
        docs.push({ ...d, head: d.head ?? "" });
      }
    }
    pool = docs.length;
    for (const { doc, score } of rankSame(docs, title, body, exclude)) {
      if (found.has(doc.id)) continue;
      found.set(doc.id, { id: doc.id, title: titleOf(doc), summary: summaryOf(doc.head), task_status: doc.task_status ?? null, parent_id: doc.parent_id ?? null, score: round2(score), matched_by: "text" });
    }
  }
  const candidates = [...found.values()].sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, limit);
  const mode = candidates.length === 0 ? "none" : candidates[0].matched_by === "page_name" ? "exact" : candidates[0].matched_by === "entity" ? "entity" : "text";
  return { candidates, rows_read: read, mode, text_pool: pool };
}

// kbdb/src/actions/kb-tree-backfill.ts
init_kind();
init_library_predicate();
init_maintenance_quota();
init_kb_tree();
var DEFAULT_LIMIT2 = 100;
var HARD_LIMIT_CAP3 = 500;
async function backfillKbTree(db, env, opts) {
  const library = (opts.library ?? "").trim();
  const owner = (opts.owner_id ?? "").trim();
  if (!library) throw new Error("library required");
  if (!owner) throw new Error("owner_id required\uFF08\u88DC\u7238\u7238\u662F\u5C0D\u5927\u91CF\u65E2\u6709\u8CC7\u6599\u7684\u6279\u6B21\u5BEB\u5165\uFF0C\u4E0D\u51C6\u7121\u79DF\u6236\u7BC4\u570D\u5730\u6383\uFF09");
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? DEFAULT_LIMIT2), 1), HARD_LIMIT_CAP3);
  const m = /^(\d+):(\d+)$/.exec(opts.cursor ?? "");
  const cc = m ? Number(m[1]) : -1;
  const cr = m ? Number(m[2]) : -1;
  const budget = await maintenanceBudgetToday(env, db);
  const blockTpl = await templateIdByName(db, "block");
  const base = { quota_limit: budget.limit, quota_used_today: budget.used, quota_exceeded: false };
  if (!blockTpl) return { scanned: 0, placed: 0, next_cursor: null, done: true, ...base };
  const members = membersOf(blockTpl, owner);
  const res = await db.all(
    `SELECT id, owner_id, page_name, metadata_json, k_created AS cur_created, k_rowid AS cur_rowid
       FROM ${members.from}
      WHERE (k_created > ? OR (k_created = ? AND k_rowid > ?))
        AND parent_id IS NULL AND page_name IS NOT NULL AND page_name != ''
        AND ${ENTRY_LIBRARY} = ?
      ORDER BY k_created, k_rowid
      LIMIT ?`,
    [...members.params, cc, cc, cr, library, limit]
  );
  const rows = res.results ?? [];
  const take = rows.slice(0, Math.max(budget.remaining, 0));
  const quotaExceeded = take.length < rows.length;
  const stmts = [];
  let placed = 0;
  for (const r of take) {
    const p = cardPlacementOf({ template: "block", page_name: r.page_name, metadata_json: r.metadata_json });
    if (!p) continue;
    const parent = await ensureFolderChain(db, r.owner_id, p.library, p.folder);
    stmts.push({
      sql: "UPDATE entries SET parent_id = ?1, origin = COALESCE(origin, ?2) WHERE id = ?3 AND parent_id IS NULL",
      params: [parent, p.sourcePath, r.id]
    });
    placed++;
  }
  if (stmts.length > 0) await db.batch(stmts);
  try {
    await addMaintenanceUsage(db, placed);
  } catch {
  }
  const last = take[take.length - 1];
  const done = rows.length < limit && !quotaExceeded;
  return {
    scanned: take.length,
    placed,
    next_cursor: done ? null : last ? `${last.cur_created}:${last.cur_rowid}` : opts.cursor ?? null,
    done,
    quota_limit: budget.limit,
    quota_used_today: budget.used + placed,
    quota_exceeded: quotaExceeded
  };
}

// kbdb/src/routes/entries.ts
init_kb_tree();
init_transient_error();

// kbdb/src/lib/entry-echo.ts
function slimEntryEcho(entry) {
  const e = entry && typeof entry === "object" ? entry : {};
  const out = {};
  for (const k of ["id", "owner_id", "page_name", "template", "created_at", "updated_at"]) {
    if (k in e) out[k] = e[k];
  }
  return out;
}

// kbdb/src/routes/entries.ts
var entryRoutes = new Hono2();
var PAGE_EXPANSION_MAX_PAGES = 5;
var PAGE_EXPANSION_PER_PAGE = 4;
function fireAndForget(c, p) {
  let ctx;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = void 0;
  }
  if (ctx) ctx.waitUntil(p.catch(() => {
  }));
  else void p.catch(() => {
  });
}
function retiredKindParam(source, isBody = false) {
  const used = isBody ? !!source && typeof source === "object" && source[RETIRED_KIND_PARAM] !== void 0 : !!source && typeof source.query === "function" && source.query(RETIRED_KIND_PARAM) !== void 0;
  if (!used) return null;
  return new Response(JSON.stringify({
    success: false,
    error: `${RETIRED_KIND_PARAM} \u5DF2\u9000\u5834\uFF1A\u4E00\u7B46\u8CC7\u6599\u7684\u7A2E\u985E\u53EA\u7531\u5B83\u5C6C\u65BC\u54EA\u500B template \u6C7A\u5B9A\uFF0C\u8ACB\u628A ${RETIRED_KIND_PARAM} \u6539\u6210 template\uFF08\u503C\u7167\u820A\uFF0C\u4F8B\u5982 template=block\uFF09\u3002`
  }), { status: 400, headers: { "Content-Type": "application/json" } });
}
async function templateNameGate(c, body) {
  try {
    await assertKindTemplateWritable(dbOf(c.env), String(body.template ?? ""), body.create_template === true);
    return null;
  } catch (e) {
    if (e instanceof TemplateNameError) {
      return c.json({ success: false, error: e.message, error_code: e.code, did_you_mean: e.didYouMean }, 422);
    }
    throw e;
  }
}
var parseLibraryParam = parseLibraryList;
entryRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const retiredPost = retiredKindParam(body, true);
  if (retiredPost) return retiredPost;
  if (!body || typeof body.template !== "string" || !body.template.trim()) return c.json({ success: false, error: "template required\uFF08\u9019\u7B46\u8CC7\u6599\u5C6C\u65BC\u54EA\u500B template\uFF1B\u7A2E\u985E\u7531\u5B83\u6C7A\u5B9A\uFF09" }, 400);
  const nameBad = await templateNameGate(c, body);
  if (nameBad) return nameBad;
  const nodeBad = nodeFieldsGate(c, body);
  if (nodeBad) return nodeBad;
  const budget = await entryWriteBudgetToday(c.env, dbOf(c.env), judgePlan().plan === "paid");
  if (budget.remaining <= 0) {
    return c.json(writeBudgetExhaustedBody(budget), 429);
  }
  const tally = { rowsWritten: 0 };
  const entry = await createEntry(withWriteTally(dbOf(c.env), tally), body);
  try {
    await addEntryWriteUsage(dbOf(c.env), tally.rowsWritten);
  } catch {
  }
  if (embedEnabled(c.env)) c.executionCtx.waitUntil(embedOnWrite(c.env, entry).catch(() => {
  }));
  const settledPost = body.parent_id && body.task_status != null && body.settle !== false ? await settleAfterWrite(dbOf(c.env), entry.id, null) : null;
  return c.json({ success: true, entry: c.req.query("view") === "identity" ? slimEntryEcho(entry) : entry, ...settledPost && settledPost.changed.length ? { settled: settledPost.changed } : {} });
});
async function blockScopeOf(db, owner) {
  const tplId = await templateIdByName(db, "block");
  return tplId ? membersOf(tplId, owner || void 0) : null;
}
entryRoutes.get("/libraries", async (c) => {
  const ownerParam = c.req.query("owner_id") || "";
  if (ownerParam) {
    const tallies = await readCardTallies(dbOf(c.env), ownerParam);
    const libraries2 = [...tallies.keys()].sort();
    return c.json({ success: true, libraries: libraries2, count: libraries2.length });
  }
  const blockScope = await blockScopeOf(dbOf(c.env), "");
  if (!blockScope) return c.json({ success: true, libraries: [], count: 0 });
  const rows = await dbOf(c.env).all(
    `SELECT DISTINCT ${ENTRY_LIBRARY} AS library
       FROM ${blockScope.from}
      WHERE page_name IS NOT NULL
        AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'`,
    blockScope.params
  );
  const libraries = (rows.results ?? []).map((r) => r.library).filter(Boolean).sort();
  return c.json({ success: true, libraries, count: libraries.length });
});
entryRoutes.get("/kb-node", async (c) => {
  const library = (c.req.query("library") || "").trim();
  if (!library) return c.json({ success: false, error: "library required" }, 400);
  const owner = c.req.query("owner_id") || null;
  const folder = folderSegments(`${c.req.query("path") || ""}/x`);
  const id = await kbNodeId(owner, library, folder);
  const node = await nodeExists(dbOf(c.env), id, owner ?? void 0);
  if (!node) return c.json({ success: false, error: `\u6A39\u4E0A\u6C92\u6709\u9019\u500B\u7BC0\u9EDE\uFF08${kbNodeOrigin(library, folder)}\uFF09\uFF1A\u9019\u500B\u5EAB\u9084\u6C92\u4E0A\u50B3\u904E\uFF0C\u6216\u88DC\u5B58\u91CF\uFF08POST /entries/kb-tree-backfill\uFF09\u9084\u6C92\u8DD1`, code: "not_found", id }, 404);
  return c.json({ success: true, id, parent_id: node.parent_id, origin: kbNodeOrigin(library, folder) });
});
var NOTES_TREE_LIBRARY = "_notes";
function noteFolderSegs(raw2) {
  if (!Array.isArray(raw2) || raw2.length === 0 || raw2.length > 8) return null;
  const segs = [];
  for (const s of raw2) {
    if (typeof s !== "string") return null;
    const t = s.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!t || t.length > 40 || /[\/\\]/.test(t) || t === "." || t === "..") return null;
    segs.push(t);
  }
  return segs.join("/").length > 80 ? null : segs;
}
entryRoutes.post("/kb-folder", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const owner = typeof body.owner_id === "string" && body.owner_id ? body.owner_id : null;
  const folder = noteFolderSegs(body.folder);
  if (!folder) return c.json({ success: false, error: "folder \u8981\u662F 1\uFF5E8 \u5C64\u7684\u540D\u5B57\u9663\u5217\uFF0C\u6BCF\u6BB5 1\uFF5E40 \u5B57\u3001\u4E0D\u542B / \u6216 \\\uFF0C\u6574\u4E32 \u2264 80 \u5B57" }, 400);
  try {
    const id = await ensureFolderChain(dbOf(c.env), owner, NOTES_TREE_LIBRARY, folder);
    return c.json({ success: true, id, path: folder.join("/") });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
entryRoutes.get("/kb-folders", async (c) => {
  const owner = c.req.query("owner_id") || null;
  const root = await kbNodeId(owner, NOTES_TREE_LIBRARY, []);
  try {
    const r = await subtreeOf(dbOf(c.env), root, { owner: owner ?? void 0, maxDepth: 8, limit: 2e3, template: false });
    const prefix = kbNodeOrigin(NOTES_TREE_LIBRARY, []) + "/";
    const folders = r.data.nodes.filter((n2) => n2.id !== root && typeof n2.origin === "string" && n2.origin.startsWith(prefix)).map((n2) => String(n2.origin).slice(prefix.length));
    return c.json({ success: true, folders, truncated: r.data.truncated, rows_read: r.rows_read });
  } catch (err) {
    if (err instanceof TreeError && err.status === 404) return c.json({ success: true, folders: [], truncated: false, rows_read: 0 });
    throw err;
  }
});
entryRoutes.post("/kb-tree-backfill", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const library = String(body.library ?? "").trim();
  const ownerId = String(body.owner_id ?? "").trim();
  if (!library || !ownerId) return c.json({ success: false, error: "library \u8207 owner_id \u5FC5\u586B" }, 400);
  try {
    const result = await backfillKbTree(dbOf(c.env), c.env, {
      library,
      owner_id: ownerId,
      cursor: body.cursor || null,
      limit: body.limit !== void 0 ? Number(body.limit) : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
entryRoutes.get("/library-cards", async (c) => {
  const librariesRaw = c.req.query("libraries");
  if (librariesRaw !== void 0) {
    const owner = c.req.query("owner_id") || "";
    const since = Number(c.req.query("since"));
    if (!owner) return c.json({ success: false, error: "owner_id required" }, 400);
    if (!Number.isFinite(since) || since <= 0) return c.json({ success: false, error: "since required\uFF08unix \u79D2\uFF1B\u6700\u8FD1\u65B0\u9032\u7684\u5361\u4E00\u5B9A\u8981\u6709\u6642\u9593\u7BC4\u570D\uFF09" }, 400);
    const cursorQ = c.req.query("cursor");
    if (cursorQ !== void 0) {
      const lq = c.req.query("limit");
      try {
        const page = await listRecentCardsPage(dbOf(c.env), {
          owner_id: owner,
          libraries: librariesRaw.split(","),
          since,
          until: c.req.query("until") ? Number(c.req.query("until")) : void 0,
          limit: lq === void 0 || lq === "" ? void 0 : Number(lq),
          cursor: cursorQ || null
        });
        return c.json({ success: true, ...page, count: page.items.length });
      } catch (e) {
        if (e instanceof CursorError) return c.json({ success: false, error: "bad_cursor", message: "\u6E38\u6A19\u683C\u5F0F\u4E0D\u5C0D\u6216\u5DF2\u5931\u6548\uFF0C\u8ACB\u5F9E\u7B2C\u4E00\u6279\u91CD\u8B80" }, 400);
        if (e instanceof RangeError) return c.json({ success: false, error: e.message }, 400);
        throw e;
      }
    }
    const lr = Number(c.req.query("limit"));
    const r = await listRecentCards(dbOf(c.env), {
      owner_id: owner,
      libraries: librariesRaw.split(","),
      since,
      limit: Number.isFinite(lr) && lr > 0 ? Math.floor(lr) : void 0
    });
    return c.json({ success: true, ...r, count: r.cards.length, total: r.cards.length });
  }
  const library = c.req.query("library") || "";
  if (!library.trim()) return c.json({ success: false, error: "library required" }, 400);
  const cursorRaw = c.req.query("cursor");
  if (cursorRaw !== void 0) {
    const lraw = c.req.query("limit");
    try {
      const page = await listLibraryCardsPage(dbOf(c.env), {
        library,
        owner_id: c.req.query("owner_id") || void 0,
        limit: lraw === void 0 || lraw === "" ? void 0 : Number(lraw),
        cursor: cursorRaw || null
      });
      return c.json({ success: true, ...page, count: page.items.length });
    } catch (e) {
      if (e instanceof CursorError) return c.json({ success: false, error: "bad_cursor", message: "\u6E38\u6A19\u683C\u5F0F\u4E0D\u5C0D\u6216\u5DF2\u5931\u6548\uFF0C\u8ACB\u5F9E\u7B2C\u4E00\u6279\u91CD\u8B80" }, 400);
      if (e instanceof RangeError) return c.json({ success: false, error: e.message }, 400);
      throw e;
    }
  }
  const limitRaw = Number(c.req.query("limit"));
  const result = await listLibraryCards(dbOf(c.env), {
    library,
    owner_id: c.req.query("owner_id") || void 0,
    // 壞值當沒帶（回預設），不 clamp 成 1——clamp 會回一筆長得像「這個庫只有一張卡」
    // 的結果（#100 教訓：把「讀不到」演成「你沒有」）。
    limit: Number.isFinite(limitRaw) && limitRaw > 0 ? Math.floor(limitRaw) : void 0
  });
  return c.json({ success: true, ...result, count: result.cards.length });
});
entryRoutes.get("/library-stats", async (c) => {
  const ownerParam = c.req.query("owner_id") || "";
  if (ownerParam) {
    const tallies = await readCardTallies(dbOf(c.env), ownerParam);
    const stats2 = [...tallies.entries()].map(([library, card_count]) => ({ library, card_count })).sort((a, b) => a.library < b.library ? -1 : a.library > b.library ? 1 : 0);
    return c.json({ success: true, stats: stats2 });
  }
  const blockScope = await blockScopeOf(dbOf(c.env), "");
  if (!blockScope) return c.json({ success: true, stats: [] });
  const rows = await dbOf(c.env).all(
    `SELECT library, COUNT(*) AS card_count FROM (
       SELECT DISTINCT ${ENTRY_LIBRARY} AS library, page_name
         FROM ${blockScope.from}
        WHERE page_name IS NOT NULL
          AND COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'
     ) GROUP BY library`,
    blockScope.params
  );
  const stats = (rows.results ?? []).map((r) => ({ library: r.library, card_count: r.card_count })).sort((a, b) => a.library < b.library ? -1 : a.library > b.library ? 1 : 0);
  return c.json({ success: true, stats });
});
entryRoutes.get("/", async (c) => {
  const retiredList = retiredKindParam(c.req);
  if (retiredList) return retiredList;
  const template = c.req.query("template") || void 0;
  const ownerId = c.req.query("owner_id") || void 0;
  if (template === "credential" && ownerId) {
    await migrateLegacyCredentialsForOwner(dbOf(c.env), ownerId).catch(() => {
    });
  }
  if (template && !await templateIdByName(dbOf(c.env), template)) {
    const info = await templateMissingInfo(dbOf(c.env), template);
    if (c.req.query("strict") === "1" || c.req.query("strict") === "true") return c.json({ success: false, error: info.hint, ...info }, 404);
    return c.json({ success: true, entries: [], count: 0, total: 0, ...info });
  }
  let listed;
  try {
    listed = await listEntries(dbOf(c.env), {
      template,
      owner_id: ownerId,
      parent_id: c.req.query("parent_id") || void 0,
      page_name: c.req.query("page_name") || void 0,
      source: c.req.query("source") || void 0,
      library: parseLibraryParam(c.req.query("library")),
      q: c.req.query("q") || c.req.query("search") || void 0,
      // e.g. 只要使用者的原文、不要地圖自己產的摘要: ?exclude_kind=library_map（Arcrun#44）
      // 與軟刪（metadata.status=deprecated）互補、不重疊：軟刪只標「非現役」的舊地圖，
      // 而且 listEntries 這條路**根本沒有 deprecated 謂詞**（只有 searchEntries 有）
      // ⇒ 對本端點軟刪救不到。這個 filter 連現役那顆一起排除——對「找原文」的呼叫端來說，
      // 地圖摘要不管新舊都不是使用者寫的內容。
      exclude_kind: parseLibraryParam(c.req.query("exclude_kind")),
      limit: c.req.query("limit") ? Number(c.req.query("limit")) : void 0,
      offset: c.req.query("offset") ? Number(c.req.query("offset")) : void 0,
      view: c.req.query("view") === "identity" ? "identity" : void 0,
      origin_path: c.req.query("origin_path") || void 0
    });
  } catch (err) {
    if (err instanceof UnscopedListError) return c.json({ success: false, error: err.message, code: err.code, filters: err.filters }, 422);
    throw err;
  }
  const { entries, total } = listed;
  return c.json({ success: true, entries, count: entries.length, total });
});
entryRoutes.get("/search", async (c) => {
  const retiredSearch = retiredKindParam(c.req);
  if (retiredSearch) return retiredSearch;
  const q = c.req.query("q");
  if (!q) return c.json({ success: false, error: "q required" }, 400);
  const owner_id = c.req.query("owner_id") || void 0;
  const source = c.req.query("source") || void 0;
  const template = c.req.query("template") || void 0;
  const library = parseLibraryParam(c.req.query("library"));
  const mode = c.req.query("mode") === "semantic" ? "semantic" : "keyword";
  const include_deprecated = c.req.query("include_deprecated") === "true";
  const topKNum = Number(c.req.query("top_k"));
  const top_k = Number.isFinite(topKNum) && topKNum > 0 ? Math.floor(topKNum) : void 0;
  const minScoreNum = Number(c.req.query("min_score"));
  const min_score = Number.isFinite(minScoreNum) && minScoreNum > 0 ? minScoreNum : void 0;
  if (mode === "semantic") {
    const requestedTopK = top_k ?? 20;
    const fetchTopK = include_deprecated && !template ? requestedTopK : Math.min(requestedTopK * 3, 100);
    let hits2;
    try {
      hits2 = await semanticSearch(c.env, q, {
        owner_id,
        source,
        library,
        topK: fetchTopK,
        min_score
      });
    } catch (e) {
      if (e instanceof EmbedQueryFailedError) {
        const entries3 = await searchEntries(dbOf(c.env), q, owner_id, template, void 0, library, source, include_deprecated);
        if (isAiDailyQuotaError(e.message)) {
          const pending2 = await countPendingEmbeddings(c.env, owner_id);
          return c.json({
            success: true,
            entries: entries3,
            count: entries3.length,
            mode: "keyword",
            requested_mode: "semantic",
            degraded_reason: "embed_query_failed",
            degraded_cause: "ai_daily_quota",
            known_phenomenon: true,
            embed_pending: pending2,
            capability_hint: "\u8A9E\u610F\u641C\u5C0B\u4ECA\u5929\u7684 AI \u984D\u5EA6\u7528\u5B8C\u4E86\uFF0C\u5148\u7528\u95DC\u9375\u5B57\u5E6B\u4F60\u627E\u4E86\u4E0B\u9762\u7684\u7D50\u679C\u3002\u9019\u662F\u6211\u5011\u7CFB\u7D71\u7684\u554F\u984C\uFF08\u6BCF\u65E5\u984D\u5EA6\u9650\u5236\uFF09\uFF0C\u4E0D\u662F\u58DE\u6389\uFF0C\u4E5F\u4E0D\u662F\u4F60\u7684\u64CD\u4F5C\u554F\u984C\uFF1A\u984D\u5EA6\u6BCF\u5929\u53F0\u5317\u6642\u9593\u65E9\u4E0A 8 \u9EDE\u91CD\u7F6E\uFF0C\u91CD\u7F6E\u5F8C\u8A9E\u610F\u641C\u5C0B\u6703\u81EA\u5DF1\u6062\u5FA9\uFF0C\u4F60\u4E0D\u9700\u8981\u505A\u4EFB\u4F55\u4E8B\u3002",
            admin_hint: `${e.message}\u3002\u9019\u662F\u5DF2\u77E5\u73FE\u8C61\uFF08Workers AI \u6BCF\u65E5\u514D\u8CBB\u984D\u5EA6\uFF1B\u67E5\u8A62\u5411\u91CF\u5316\u8207\u80CC\u666F\u88DC\u5D4C\u5171\u7528\u540C\u4E00\u4EFD\uFF09\uFF0C\u4E0D\u662F\u6545\u969C\uFF1A\u4E0D\u8981\u53BB\u4FEE\u3001\u4E5F\u4E0D\u5FC5\u5347\u7D1A\u4ED8\u8CBB\u65B9\u6848\u3002\u984D\u5EA6\u65BC UTC \u5348\u591C\uFF08\u53F0\u5317 08:00\uFF09\u91CD\u7F6E\u3002\u5F85\u88DC\u5411\u91CF ${pending2 === null ? "\uFF08\u9019\u6B21\u6C92\u6578\u5230\uFF09" : `${pending2} \u7B46`}\u3002\u8CC7\u6599\u8207\u7D22\u5F15\u7686\u672A\u53D7\u5F71\u97FF\uFF0C\u672C\u6B21\u5DF2\u964D\u7D1A\u95DC\u9375\u5B57\u641C\u5C0B\u3002`
          });
        }
        return c.json({
          success: true,
          entries: entries3,
          count: entries3.length,
          mode: "keyword",
          requested_mode: "semantic",
          degraded_reason: "embed_query_failed",
          degraded_cause: "ai_error",
          capability_hint: "\u8A9E\u610F\u641C\u5C0B\u66AB\u6642\u6545\u969C\uFF0C\u5148\u7528\u95DC\u9375\u5B57\u5E6B\u4F60\u627E\u4E86\u4E0B\u9762\u7684\u7D50\u679C\u3002\u9019\u662F\u6211\u5011\u7CFB\u7D71\u7684\u554F\u984C\uFF0C\u4E0D\u662F\u4F60\u7684\u64CD\u4F5C\u554F\u984C\uFF0C\u4F60\u4E0D\u9700\u8981\u505A\u4EFB\u4F55\u4E8B\uFF0C\u7A0D\u5F8C\u5B83\u6703\u81EA\u52D5\u6062\u5FA9\u3002",
          admin_hint: `${e.message}\u3002\u53EF\u80FD\u539F\u56E0\uFF1AWorkers AI \u670D\u52D9\u66AB\u6642\u7570\u5E38\uFF1B\u672C\u6B21\u5DF2\u964D\u7D1A\u95DC\u9375\u5B57\u641C\u5C0B\uFF0C\u8CC7\u6599\u8207\u7D22\u5F15\u7686\u672A\u53D7\u5F71\u97FF\u3002`
        });
      }
      throw e;
    }
    if (hits2 === null) {
      const entries3 = await searchEntries(dbOf(c.env), q, owner_id, template, void 0, library, source, include_deprecated);
      return c.json({
        success: true,
        entries: entries3,
        count: entries3.length,
        mode: "keyword",
        requested_mode: "semantic",
        degraded_reason: "module_off",
        capability_hint: "\u8A9E\u610F\u641C\u5C0B\u76EE\u524D\u6545\u969C\uFF0C\u5148\u7528\u95DC\u9375\u5B57\u5E6B\u4F60\u627E\u4E86\u4E0B\u9762\u7684\u7D50\u679C\u3002\u9019\u662F\u6211\u5011\u7CFB\u7D71\u7684\u554F\u984C\uFF0C\u4E0D\u662F\u4F60\u7684\u64CD\u4F5C\u554F\u984C\uFF0C\u4F60\u4E0D\u9700\u8981\u505A\u4EFB\u4F55\u4E8B\uFF0C\u6211\u5011\u6703\u4FEE\u597D\u5B83\u3002",
        admin_hint: `\u6545\u969C\uFF1Akbdb worker \u7684\u5D4C\u5165\u4F9B\u61C9\u8005\uFF0F\u5411\u91CF\u5E95\u5EA7\u6C92\u8A2D\u597D\uFF08embedEnabled=false${embedConfigProblem(c.env) ? `\uFF1B\u539F\u56E0\uFF1A${embedConfigProblem(c.env)}` : ""}\uFF09\u3002\u8A9E\u610F\u641C\u5C0B\u662F\u5B89\u88DD\u5373\u63D0\u4F9B\u7684\u529F\u80FD\uFF0C\u7F3A binding\uFF0F\u8A2D\u5B9A\uFF1D\u90E8\u7F72\u5C64\u4E8B\u6545\uFF08\u5E38\u898B\uFF1Aredeploy \u6C92\u5E36 kbdb_embed \u6CE8\u5165\u3001\u6216\u5B89\u88DD\u6642 Vectorize index \u5EFA\u7ACB\u5931\u6557\u88AB\u653E\u884C\uFF1B\u4F01\u696D\u79C1\u6709\u96F2\u5247\u662F EMBED_PROVIDER\uFF0FVECTOR_BACKEND \u76F8\u95DC\u8A2D\u5B9A\u7F3A\u6F0F\uFF09\u3002\u4FEE\u6CD5\uFF1A\u78BA\u8A8D Vectorize index \u5B58\u5728\u5F8C\u4EE5 kbdb_embed:true \u91CD\u90E8 kbdb\uFF08CF \u96F2\uFF09\uFF0C\u6216\u88DC\u9F4A\u4E0A\u8FF0\u8A2D\u5B9A\uFF08\u4F01\u696D\u79C1\u6709\u96F2\uFF09\u3002\u672C\u6B21\u5DF2\u964D\u7D1A\u95DC\u9375\u5B57\u641C\u5C0B\u3002`
      });
    }
    const orphanIds = [];
    const deprecatedIds = [];
    const hitEntries = await getEntries(dbOf(c.env), hits2.map((h) => h.id));
    let entries2 = [];
    for (const h of hits2) {
      const e = hitEntries.get(h.id);
      if (!e) {
        orphanIds.push(h.id);
        continue;
      }
      entries2.push({ ...e, score: h.score });
    }
    const beforeTemplateFilter = entries2.length;
    if (template) entries2 = entries2.filter((e) => e.templates.includes(template));
    const templateFiltered = beforeTemplateFilter - entries2.length;
    if (!include_deprecated) {
      entries2 = entries2.filter((e) => {
        const dep = isDeprecatedEntry(e);
        if (dep) deprecatedIds.push(e.id);
        return !dep;
      });
    }
    const staleIds = [...orphanIds, ...deprecatedIds];
    const vectorStore = vectorsOf(c.env);
    if (staleIds.length > 0 && vectorStore) {
      fireAndForget(c, (async () => {
        await vectorStore.deleteByIds(staleIds);
        await markUnembedded(dbOf(c.env), deprecatedIds);
      })());
    }
    if (min_score === void 0 && entries2.length > 1) {
      const cut = relativeMinScore(entries2[0].score);
      entries2 = entries2.filter((e) => e.score >= cut);
    }
    if (!include_deprecated && entries2.length > 0) {
      const pages = topPages(entries2, PAGE_EXPANSION_MAX_PAGES);
      if (pages.length > 0) {
        const seen = new Set(entries2.map((e) => e.id));
        const scoreOf = new Map(pages.map((p) => [`${p.owner_id ?? ""} ${p.page_name}`, p]));
        const added = /* @__PURE__ */ new Map();
        for (const b of await blocksOfPages(dbOf(c.env), pages, PAGE_EXPANSION_PER_PAGE)) {
          if (seen.has(b.id)) continue;
          if (classifyBlock(b.content) !== 0 /* Fact */) continue;
          const key = `${b.owner_id ?? ""} ${(b.page_name ?? "").trim()}`;
          const hit = scoreOf.get(key);
          if (!hit) continue;
          const n2 = added.get(key) ?? 0;
          if (n2 >= PAGE_EXPANSION_PER_PAGE) continue;
          added.set(key, n2 + 1);
          entries2.push({
            ...b,
            score: hit.score,
            retrieved_via: "page_expansion",
            matched_block_id: hit.matched_block_id
          });
        }
      }
    }
    entries2 = rankByTier(entries2);
    entries2 = entries2.slice(0, requestedTopK);
    if (entries2.length === 0) {
      let empty_reason;
      let capability_hint;
      let admin_hint;
      if (hits2.length === 0) {
        const status = await backfillStatus(c.env, { owner_id });
        if (status.embedded === 0 && status.pending > 0) {
          empty_reason = "no_index";
          capability_hint = "\u8A9E\u610F\u641C\u5C0B\u7684\u7D22\u5F15\u51FA\u4E86\u72C0\u6CC1\uFF0C\u6240\u4EE5\u66AB\u6642\u641C\u4E0D\u5230\u2014\u2014\u9019\u662F\u6211\u5011\u7CFB\u7D71\u7684\u554F\u984C\uFF0C\u4E0D\u662F\u4F60\u6253\u7684\u5B57\u6709\u554F\u984C\u3002\u7CFB\u7D71\u6B63\u5728\u81EA\u52D5\u91CD\u5EFA\uFF0C\u7A0D\u5F8C\u518D\u641C\u4E00\u6B21\u770B\u770B\u3002";
          admin_hint = `owner_id=${owner_id ?? "(all)"} \u7BC4\u570D embedded=0 \u4F46 pending=${status.pending}\uFF1A\u8CC7\u6599\u5728\u3001\u7D22\u5F15\u5F9E\u6C92\u5EFA\u6210\uFF1D\u5BEB\u5165\u7AEF\u5D4C\u5165\u5F9E\u672A\u6210\u529F\uFF08\u6545\u969C\uFF09\u3002\u672C\u6B21\u5DF2\u80CC\u666F\u89F8\u767C backfill \u81EA\u7652\uFF08\u6BCF\u6279 100\uFF0C\u51AA\u7B49\uFF09\u3002`;
          fireAndForget(c, backfillEmbeddings(c.env, { owner_id, limit: 100 }));
        } else if (status.embedded === 0) {
          empty_reason = "no_index";
          capability_hint = "\u9019\u500B\u77E5\u8B58\u5EAB\u9084\u6C92\u6709\u6574\u7406\u597D\u7684\u5167\u5BB9\u53EF\u4EE5\u641C\u5C0B\u2014\u2014\u901A\u5E38\u662F\u525B\u88DD\u597D\u3001\u8CC7\u6599\u9084\u6C92\u540C\u6B65\u9032\u4F86\u3002\u7B49\u540C\u6B65\u5C0F\u5E6B\u624B\u8DD1\u5B8C\u518D\u4F86\u641C\u5C31\u6709\u4E86\u3002";
          admin_hint = `owner_id=${owner_id ?? "(all)"} \u7BC4\u570D embedded=0 \u4E14 pending=0\uFF1A\u6C92\u6709\u4EFB\u4F55\u6A19\u8A18 embed:true \u7684 entry\u2014\u2014\u591A\u534A\u662F ingest \u9084\u6C92\u8DD1\uFF08\u6B63\u5E38\u7684\u7A7A\uFF09\uFF0C\u5C11\u6578\u60C5\u6CC1\u662F ingest \u7BA1\u7DDA\u6C92\u6A19 embed \u65D7\u6A19\uFF08\u8981\u67E5\u7BA1\u7DDA\uFF09\u3002`;
        } else {
          empty_reason = "no_match";
          capability_hint = "\u6C92\u6709\u627E\u5230\u7B26\u5408\u7684\u5167\u5BB9\uFF0C\u63DB\u500B\u8AAA\u6CD5\u6216\u66F4\u5177\u9AD4\u7684\u95DC\u9375\u5B57\u518D\u8A66\u8A66\u770B\u3002";
          admin_hint = `owner_id=${owner_id ?? "(all)"} \u5DF2\u6709 ${status.embedded} \u7B46\u5D4C\u5165\u8CC7\u6599\uFF0C\u4F46\u672C\u6B21\u67E5\u8A62\u5728 Vectorize \u7AEF\u96F6\u547D\u4E2D\uFF08\u542B embed.ts \u7D55\u5C0D\u9580\u6ABB\u904E\u6FFE\uFF09\u3002`;
          if (status.pending > 0) fireAndForget(c, backfillEmbeddings(c.env, { owner_id, limit: 100 }));
        }
      } else if (templateFiltered > 0 && orphanIds.length === 0 && deprecatedIds.length === 0) {
        empty_reason = "no_match";
        capability_hint = "\u6C92\u6709\u627E\u5230\u7B26\u5408\u7684\u5167\u5BB9\uFF0C\u63DB\u500B\u8AAA\u6CD5\u6216\u66F4\u5177\u9AD4\u7684\u95DC\u9375\u5B57\u518D\u8A66\u8A66\u770B\u3002";
        admin_hint = `Vectorize \u547D\u4E2D ${hits2.length} \u7B46\uFF0C\u4F46 template=${template} \u6FFE\u6389 ${templateFiltered} \u7B46\u5F8C\u70BA 0\uFF1B\u975E stale_index\uFF08\u7121\u5B64\u5152/\u4E0B\u67B6\uFF09\u3002workflow \u641C\u5C0B\u61C9\u5408\u4F75 keyword\uFF08Arcrun#839\uFF09\u3002`;
      } else {
        empty_reason = "stale_index";
        capability_hint = "\u9019\u6B21\u6BD4\u5C0D\u5230\u7684\u5167\u5BB9\u6E90\u982D\u5DF2\u7D93\u88AB\u79FB\u9664\u6216\u4E0B\u67B6\u4E86\uFF0C\u6240\u4EE5\u6C92\u6709\u53EF\u986F\u793A\u7684\u7D50\u679C\u3002\u7CFB\u7D71\u5DF2\u81EA\u52D5\u6E05\u7406\u904E\u671F\u7D22\u5F15\uFF08\u6211\u5011\u7684\u554F\u984C\uFF0C\u4F60\u4E0D\u7528\u505A\u4EFB\u4F55\u4E8B\uFF09\uFF0C\u63DB\u500B\u95DC\u9375\u5B57\u5C31\u80FD\u6B63\u5E38\u641C\u3002";
        admin_hint = `Vectorize \u547D\u4E2D ${hits2.length} \u7B46\uFF0C\u4F46 hydrate \u5F8C\u5168\u90E8\u662F\u5DF2\u4E0B\u67B6\u6216\u627E\u4E0D\u5230\u5C0D\u61C9\u8CC7\u6599\uFF08\u5B64\u5152\u5411\u91CF\uFF09\uFF0C\u975E\u5206\u6578\u9580\u6ABB\u9020\u6210\u2014\u2014\u76F8\u5C0D\u9580\u6ABB\u6578\u5B78\u4E0A\u4E0D\u53EF\u80FD\u780D\u5149\u975E\u7A7A\u7D50\u679C\uFF08cut<=top\uFF09\u3002\u672C\u6B21\u5DF2\u80CC\u666F\u89F8\u767C\u5411\u91CF\u6E05\u7406\uFF08deleteByIds\uFF09\u3002`;
      }
      return c.json({
        success: true,
        entries: entries2,
        count: entries2.length,
        mode: "semantic",
        empty_reason,
        capability_hint,
        admin_hint
      });
    }
    return c.json({ success: true, entries: entries2, count: entries2.length, mode: "semantic" });
  }
  const entries = await searchEntries(dbOf(c.env), q, owner_id, template, void 0, library, source, include_deprecated);
  if (!buildFtsCandidateMatch(q)) {
    return c.json({
      success: true,
      entries,
      count: entries.length,
      mode: "keyword",
      index_coverage: "partial",
      capability_hint: "\u4F60\u8F38\u5165\u7684\u95DC\u9375\u5B57\u592A\u77ED\uFF08\u9023\u7E8C\u4E0D\u5230 3 \u500B\u5B57\uFF09\uFF0C\u7CFB\u7D71\u53EA\u641C\u4E86\u6700\u8FD1\u5BEB\u5165\u7684\u4E00\u5C0F\u6BB5\uFF0C\u6C92\u6709\u641C\u5168\u5EAB\u3002\u627E\u4E0D\u5230\u7684\u8A71\uFF0C\u8ACB\u6539\u7528 3 \u500B\u5B57\u4EE5\u4E0A\u7684\u8A5E\uFF0C\u6216\u76F4\u63A5\u554F\u5B8C\u6574\u7684\u554F\u984C\u3002",
      admin_hint: `\u77ED\u67E5\u8A62\uFF08\u7121 trigram \u5019\u9078\u7A97\uFF09\u53EA\u6383\u6700\u65B0 ${SHORT_QUERY_SCAN_CAP} \u5217\uFF0C\u898B entry-crud.ts searchEntries\u3002`
    });
  }
  const { cutoffRowid, backfillCursor } = await readFtsMigrationState(dbOf(c.env));
  const complete = isSearchCoverageComplete(q, backfillCursor, cutoffRowid);
  if (!complete) {
    return c.json({
      success: true,
      entries,
      count: entries.length,
      mode: "keyword",
      index_coverage: "partial",
      capability_hint: "\u9019\u6B21\u641C\u5C0B\u7684\u7D50\u679C\u53EF\u80FD\u4E0D\u5B8C\u6574\uFF1A\u90E8\u5206\u8F03\u820A\u7684\u8CC7\u6599\u9084\u5728\u5EFA\u7D22\u5F15\u4E2D\uFF0C\u9019\u4E00\u8F2A\u525B\u597D\u6C92\u88AB\u641C\u5230\u3002\u5982\u679C\u627E\u7684\u6771\u897F\u6C92\u51FA\u73FE\uFF0C\u904E\u4E00\u6703\u5152\u518D\u641C\u4E00\u6B21\u901A\u5E38\u5C31\u6703\u627E\u5230\uFF08\u7D22\u5F15\u6703\u81EA\u5DF1\u88DC\u5B8C\uFF0C\u4E0D\u9700\u8981\u4F60\u505A\u4EFB\u4F55\u4E8B\uFF09\u3002",
      admin_hint: `\u6B98\u9918\u7A97\u8F2A\u8F49\u5C1A\u672A\u8986\u84CB\u9019\u6B21\u7684\u5B8C\u6574 backlog\uFF08\u898B entry-crud.ts planResidualWindow\uFF09\uFF1BbackfillCursor=${backfillCursor}, cutoffRowid=${cutoffRowid}\u3002\u9019\u4E0D\u662F\u300C\u9019\u6B21\u7B54\u6848\u662F\u5047\u7684\u300D\uFF0C\u662F\u300C\u9019\u6B21\u7B54\u6848\u4E0D\u4FDD\u8B49\u662F\u5168\u90E8\u300D\u3002`
    });
  }
  return c.json({ success: true, entries, count: entries.length, mode: "keyword" });
});
entryRoutes.get("/source-summary", async (c) => {
  const ownerId = String(c.req.query("owner_id") ?? "").trim();
  const source = String(c.req.query("source") ?? "").trim();
  if (!ownerId || !source) return c.json({ success: false, error: "owner_id \u8207 source \u5FC5\u586B" }, 400);
  const summary = await summarizeLiveEntriesBySource(dbOf(c.env), ownerId, source);
  return c.json({ success: true, source, ...summary });
});
function treeErrorResponse(c, err) {
  return c.json({ success: false, error: err.message, code: err.code }, err.status);
}
function nodeFieldsGate(c, body) {
  if (!body || typeof body !== "object") return null;
  try {
    assertNodeFields(body);
    return null;
  } catch (err) {
    if (err instanceof TreeError) return c.json({ success: false, error: err.message, code: err.code }, 400);
    throw err;
  }
}
function treeNum(v) {
  if (v === void 0 || v === "") return void 0;
  const n2 = Number(v);
  return Number.isFinite(n2) ? n2 : void 0;
}
function treeActionError(c, err) {
  if (err instanceof TreeError) return treeErrorResponse(c, err);
  throw err;
}
function epochParam(v) {
  if (v === void 0 || v === "") return void 0;
  if (/^-?\d+$/.test(v)) return Number(v);
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.floor(t / 1e3) : void 0;
}
entryRoutes.get("/query", async (c) => {
  const g = (k) => c.req.query(k) || void 0;
  let createdFrom = epochParam(g("created_from"));
  let createdTo = epochParam(g("created_to"));
  let updatedFrom = epochParam(g("updated_from"));
  let updatedTo = epochParam(g("updated_to"));
  const day = g("day");
  if (day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return c.json({ success: false, error: "day \u8981\u662F YYYY-MM-DD", code: "bad_request" }, 400);
    const tz = Number(g("tz_offset_min") ?? 0);
    const start = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1e3) - (Number.isFinite(tz) ? tz : 0) * 60;
    if (g("date_field") === "updated") {
      updatedFrom = start;
      updatedTo = start + 86400;
    } else {
      createdFrom = start;
      createdTo = start + 86400;
    }
  }
  const sort = g("sort") ?? "created_at";
  if (!QUERY_SORTS.includes(sort)) return c.json({ success: false, error: `sort \u53EA\u80FD\u662F ${QUERY_SORTS.join("\uFF0F")}`, code: "bad_sort" }, 400);
  try {
    const r = await queryNodes(dbOf(c.env), {
      owner: g("owner_id"),
      under: g("under"),
      include_self: g("include_self") === "1",
      max_depth: treeNum(g("max_depth")),
      template: g("template"),
      status: g("status")?.split(",").map((x) => x.trim()).filter(Boolean),
      created_by: g("created_by"),
      perm_class: g("perm_class"),
      origin: g("origin"),
      parent_id: g("parent_id"),
      q: g("q"),
      created_from: createdFrom,
      created_to: createdTo,
      updated_from: updatedFrom,
      updated_to: updatedTo,
      sort,
      order: g("order") === "asc" ? "asc" : "desc",
      limit: treeNum(g("limit")),
      offset: treeNum(g("offset")),
      content: g("content") === "1"
    });
    return c.json({ success: true, nodes: r.data.nodes, count: r.data.nodes.length, total_matched: r.data.total_matched, scan_capped: r.data.scan_capped, scope: r.data.scope, rows_read: r.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.post("/find-same", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.owner_id !== "string" || !body.owner_id.trim() || typeof body.title !== "string" || !body.title.trim()) {
    return c.json({ success: false, error: "owner_id \u8207 title \u5FC5\u586B\uFF08\u975E\u7A7A\u5B57\u4E32\uFF09", code: "bad_request" }, 400);
  }
  const r = await findSame(dbOf(c.env), {
    owner_id: body.owner_id,
    title: body.title,
    body: typeof body.body === "string" ? body.body : void 0,
    template: typeof body.template === "string" ? body.template : void 0,
    parent_id: typeof body.parent_id === "string" ? body.parent_id : void 0,
    exclude: Array.isArray(body.exclude) ? body.exclude.filter((x) => typeof x === "string").slice(0, 50) : void 0,
    limit: typeof body.limit === "number" ? body.limit : void 0
  });
  return c.json({ success: true, ...r });
});
entryRoutes.post("/children-many", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !Array.isArray(body.ids)) return c.json({ success: false, error: "ids \u5FC5\u586B\uFF08id \u9663\u5217\uFF09", code: "bad_request" }, 400);
  try {
    const r = await childrenOfMany(dbOf(c.env), body.ids.filter((x) => typeof x === "string"), {
      owner: typeof body.owner_id === "string" && body.owner_id ? body.owner_id : void 0,
      maxDepth: typeof body.max_depth === "number" ? body.max_depth : void 0,
      limit: typeof body.limit === "number" ? body.limit : void 0,
      content: body.content === true || body.content === 1,
      template: body.template === false || body.template === 0 ? false : void 0
    });
    return c.json({ success: true, ...r.data, rows_read: r.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.get("/:id/root", async (c) => {
  try {
    const r = await rootOf(dbOf(c.env), c.req.param("id"), { owner: c.req.query("owner_id") || void 0 });
    return c.json({ success: true, ...r.data, rows_read: r.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.get("/:id/rollup", async (c) => {
  try {
    const r = await rollupOf(dbOf(c.env), c.req.param("id"), { owner: c.req.query("owner_id") || void 0, maxDepth: treeNum(c.req.query("max_depth")), limit: treeNum(c.req.query("limit")) });
    return c.json({ success: true, ...r.data, rows_read: r.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.post("/:id/settle", async (c) => {
  try {
    const id = c.req.param("id");
    const bodyOwner = (await c.req.json().catch(() => null))?.owner_id;
    const owner = c.req.query("owner_id") || (typeof bodyOwner === "string" && bodyOwner ? bodyOwner : void 0);
    const roll = await rollupOf(dbOf(c.env), id, { owner });
    const s = await settleUp(dbOf(c.env), id);
    return c.json({ success: true, settled: s.changed, rollup: roll.data, rows_read: (roll.rows_read ?? 0) + s.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.get("/:id/flatten", async (c) => {
  try {
    const r = await flattenOf(dbOf(c.env), c.req.param("id"), { owner: c.req.query("owner_id") || void 0, maxDepth: treeNum(c.req.query("max_depth")), limit: treeNum(c.req.query("limit")), ids: c.req.query("ids") === "1" });
    if (c.req.query("format") === "json") return c.json({ success: true, blocks: r.data.blocks, count: r.data.count, truncated: r.data.truncated, rows_read: r.rows_read });
    return c.json({ success: true, markdown: r.data.markdown, count: r.data.count, truncated: r.data.truncated, rows_read: r.rows_read });
  } catch (err) {
    return treeActionError(c, err);
  }
});
entryRoutes.get("/:id/children", async (c) => {
  try {
    const r = await childrenOf(dbOf(c.env), c.req.param("id"), { owner: c.req.query("owner_id") || void 0, content: c.req.query("content") === "1", limit: treeNum(c.req.query("limit")) });
    return c.json({ success: true, children: r.data, count: r.data.length, rows_read: r.rows_read });
  } catch (err) {
    if (err instanceof TreeError) return treeErrorResponse(c, err);
    throw err;
  }
});
entryRoutes.get("/:id/subtree", async (c) => {
  try {
    const r = await subtreeOf(dbOf(c.env), c.req.param("id"), {
      owner: c.req.query("owner_id") || void 0,
      content: c.req.query("content") === "1",
      maxDepth: treeNum(c.req.query("max_depth")),
      limit: treeNum(c.req.query("limit")),
      template: c.req.query("template") === "0" ? false : void 0
    });
    return c.json({ success: true, root: r.data.root, nodes: r.data.nodes, count: r.data.nodes.length, truncated: r.data.truncated, max_depth: r.data.max_depth, rows_read: r.rows_read });
  } catch (err) {
    if (err instanceof TreeError) return treeErrorResponse(c, err);
    throw err;
  }
});
entryRoutes.get("/:id/ancestors", async (c) => {
  try {
    const r = await ancestorsOf(dbOf(c.env), c.req.param("id"), { owner: c.req.query("owner_id") || void 0, content: c.req.query("content") === "1", template: c.req.query("template") === "0" ? false : void 0 });
    return c.json({ success: true, ancestors: r.data, count: r.data.length, rows_read: r.rows_read });
  } catch (err) {
    if (err instanceof TreeError) return treeErrorResponse(c, err);
    throw err;
  }
});
entryRoutes.post("/:id/move", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !("parent_id" in body) || body.parent_id !== null && typeof body.parent_id !== "string") {
    return c.json({ success: false, error: "parent_id required\uFF08\u65B0\u7684\u7238\u7238\u7684 id\uFF1B\u642C\u5230\u6700\u4E0A\u5C64\u7D66 null\uFF09", code: "bad_request" }, 400);
  }
  let position;
  const p = body.position;
  if (p !== void 0) {
    if (p && p.first === true) position = { first: true };
    else if (p && p.last === true) position = { last: true };
    else if (p && typeof p.before === "string") position = { before: p.before };
    else if (p && typeof p.after === "string") position = { after: p.after };
    else return c.json({ success: false, error: 'position \u53EA\u80FD\u662F {"first":true}\uFF0F{"last":true}\uFF0F{"before":"<\u5144\u5F1Fid>"}\uFF0F{"after":"<\u5144\u5F1Fid>"}', code: "bad_position" }, 400);
  }
  try {
    const r = await moveAndSettle(dbOf(c.env), c.req.param("id"), { parent_id: body.parent_id, position, owner: typeof body.owner_id === "string" ? body.owner_id : void 0, settle: body.settle === false ? false : void 0 });
    return c.json({ success: true, ...r });
  } catch (err) {
    if (err instanceof TreeError) return treeErrorResponse(c, err);
    throw err;
  }
});
entryRoutes.get("/:id", async (c) => {
  const entry = await getEntry(dbOf(c.env), c.req.param("id"));
  const expectedOwner = c.req.query("owner_id") || void 0;
  if (!entry || expectedOwner !== void 0 && entry.owner_id !== expectedOwner) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true, entry });
});
entryRoutes.patch("/deprecate-by-library", async (c) => {
  const body = await c.req.json().catch(() => null);
  const ownerId = String(body?.owner_id ?? "").trim();
  const library = String(body?.library ?? "").trim();
  if (!ownerId || !library) return c.json({ success: false, error: "owner_id \u8207 library \u5FC5\u586B" }, 400);
  const ids = embedEnabled(c.env) ? await embeddedIdsByLibrary(dbOf(c.env), ownerId, library) : [];
  const count = await deprecateEntriesByLibrary(dbOf(c.env), ownerId, library);
  if (count > 0) await noteLibraryDeprecated(dbOf(c.env), ownerId, library);
  let vectors_deleted = 0;
  if (ids.length > 0) {
    try {
      await vectorsOf(c.env).deleteByIds(ids);
      await markUnembedded(dbOf(c.env), ids);
      vectors_deleted = ids.length;
    } catch {
    }
  }
  return c.json({ success: true, deprecated_count: count, vectors_deleted });
});
entryRoutes.patch("/deprecate-by-source", async (c) => {
  const body = await c.req.json().catch(() => null);
  const ownerId = String(body?.owner_id ?? "").trim();
  const source = String(body?.source ?? "").trim();
  if (!ownerId || !source) return c.json({ success: false, error: "owner_id \u8207 source \u5FC5\u586B" }, 400);
  const ids = embedEnabled(c.env) ? await embeddedIdsBySource(dbOf(c.env), ownerId, source) : [];
  const summary = await summarizeLiveEntriesBySource(dbOf(c.env), ownerId, source);
  const affectedPages = await livePageNamesBySource(dbOf(c.env), ownerId, source);
  const cardsBefore = await cardLibrariesOfPages(dbOf(c.env), ownerId, affectedPages);
  const count = await deprecateEntriesBySource(dbOf(c.env), ownerId, source);
  if (count > 0) await noteCardLibrariesDiff(dbOf(c.env), ownerId, cardsBefore, await cardLibrariesOfPages(dbOf(c.env), ownerId, affectedPages));
  let vectors_deleted = 0;
  if (ids.length > 0) {
    try {
      await vectorsOf(c.env).deleteByIds(ids);
      await markUnembedded(dbOf(c.env), ids);
      vectors_deleted = ids.length;
    } catch {
    }
  }
  return c.json({ success: true, source, deprecated_count: count, cards: summary.cards, page_names: summary.page_names, vectors_deleted });
});
entryRoutes.post("/backfill-library", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const library = String(body.library ?? "").trim();
  const ownerId = String(body.owner_id ?? "").trim();
  if (!library || !ownerId) return c.json({ success: false, error: "library \u8207 owner_id \u5FC5\u586B" }, 400);
  try {
    const result = await backfillEntryLibraryTags(dbOf(c.env), c.env, {
      library,
      owner_id: ownerId,
      template: body.template || void 0,
      page_names: Array.isArray(body.page_names) && body.page_names.length > 0 ? body.page_names : void 0,
      source_prefix: body.source_prefix || void 0,
      page_name_prefix: body.page_name_prefix || void 0,
      since: body.since !== void 0 ? Number(body.since) : void 0,
      until: body.until !== void 0 ? Number(body.until) : void 0,
      limit: body.limit !== void 0 ? Number(body.limit) : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
entryRoutes.get("/backfill-library/status", async (c) => {
  const status = await libraryBackfillStatus(dbOf(c.env), {
    owner_id: c.req.query("owner_id") || void 0,
    template: c.req.query("template") || void 0,
    source_prefix: c.req.query("source_prefix") || void 0,
    page_name_prefix: c.req.query("page_name_prefix") || void 0,
    since: c.req.query("since") ? Number(c.req.query("since")) : void 0,
    until: c.req.query("until") ? Number(c.req.query("until")) : void 0
  });
  return c.json({ success: true, ...status });
});
entryRoutes.post("/fts-backfill", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const result = await backfillEntriesFts(dbOf(c.env), c.env, {
    cursor: body.cursor !== void 0 ? Number(body.cursor) : void 0,
    limit: body.limit !== void 0 ? Number(body.limit) : void 0
  });
  return c.json({ success: true, ...result });
});
entryRoutes.post("/card-passages", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const result = await fillCardPassages(c.env, dbOf(c.env), {
    owner_id: String(body.owner_id ?? ""),
    library: String(body.library ?? ""),
    machine: String(body.machine ?? ""),
    machine_label: String(body.machine_label ?? ""),
    page_name: String(body.page_name ?? ""),
    source_path: String(body.source_path ?? ""),
    card_hash: String(body.card_hash ?? ""),
    card_content: String(body.card_content ?? ""),
    ...body.vectors && typeof body.vectors === "object" ? { vectors: body.vectors } : {}
  });
  return c.json({ success: true, ...result });
});
entryRoutes.get("/fts-backfill/status", async (c) => {
  const cursorParam = c.req.query("cursor");
  const cursor = cursorParam !== void 0 ? Number(cursorParam) : void 0;
  const status = await ftsBackfillStatus(dbOf(c.env), cursor);
  return c.json({ success: true, ...status });
});
entryRoutes.put("/:id", async (c) => {
  const body = await c.req.json().catch(() => null);
  const retiredPut = retiredKindParam(body, true);
  if (retiredPut) return retiredPut;
  if (!body || typeof body.template !== "string" || !body.template.trim()) return c.json({ success: false, error: "template required\uFF08\u9019\u7B46\u8CC7\u6599\u5C6C\u65BC\u54EA\u500B template\uFF1B\u7A2E\u985E\u7531\u5B83\u6C7A\u5B9A\uFF09" }, 400);
  const nameBadPut = await templateNameGate(c, body);
  if (nameBadPut) return nameBadPut;
  const nodeBadPut = nodeFieldsGate(c, body);
  if (nodeBadPut) return nodeBadPut;
  const settlePut = body.settle !== false && (!!body.parent_id || body.task_status != null);
  const beforePut = settlePut ? await readNodeBefore(dbOf(c.env), c.req.param("id")) : null;
  const entry = await upsertEntry(dbOf(c.env), c.req.param("id"), body);
  const settledPut = settlePut ? await settleAfterWrite(dbOf(c.env), entry.id, beforePut) : null;
  if (embedEnabled(c.env)) c.executionCtx.waitUntil(embedOnWrite(c.env, entry).catch(() => {
  }));
  return c.json({ success: true, entry, ...settledPut && settledPut.changed.length ? { settled: settledPut.changed } : {} });
});
entryRoutes.patch("/:id", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const patchOwner = c.req.query("owner_id");
  if (patchOwner && await hiddenFromOwner(dbOf(c.env), c.req.param("id"), patchOwner) === true) return c.json({ success: false, error: "not found" }, 404);
  const nodeBadPatch = nodeFieldsGate(c, body);
  if (nodeBadPatch) return nodeBadPatch;
  let entry;
  const settleOn = ("task_status" in body || "parent_id" in body) && body.settle !== false;
  const beforeNode = settleOn ? await readNodeBefore(dbOf(c.env), c.req.param("id")) : null;
  try {
    entry = await updateEntry(dbOf(c.env), c.req.param("id"), body);
  } catch (err) {
    if (err instanceof TreeError) return treeErrorResponse(c, err);
    throw err;
  }
  if (!entry) return c.json({ success: false, error: "not found" }, 404);
  if (embedEnabled(c.env) && body.content !== void 0) {
    c.executionCtx.waitUntil(embedOnWrite(c.env, entry).catch(() => {
    }));
  }
  const settledPatch = settleOn && beforeNode ? await settleAfterWrite(dbOf(c.env), entry.id, beforeNode) : null;
  return c.json({ success: true, entry, ...settledPatch && settledPatch.changed.length ? { settled: settledPatch.changed } : {} });
});
entryRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  let vector_deleted = null;
  if (embedEnabled(c.env)) {
    try {
      await vectorsOf(c.env).deleteByIds([id]);
      vector_deleted = true;
    } catch {
      vector_deleted = false;
    }
  }
  await deleteEntry(dbOf(c.env), id);
  return c.json({ success: true, vector_deleted });
});

// kbdb/src/routes/templates.ts
init_record_crud();
init_d1();
init_template_shape();
function readFields(body) {
  if (!body) return void 0;
  const raw2 = Array.isArray(body.slots) ? body.slots : Array.isArray(body.fields) ? body.fields : void 0;
  return raw2;
}
var templateRoutes = new Hono2();
templateRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const fields = readFields(body);
  if (!body || !body.name || !Array.isArray(fields)) {
    return c.json({ success: false, error: "name and slots[] (alias: fields[]) required" }, 400);
  }
  const compared = Array.isArray(body.compared) ? body.compared.map(String) : [];
  try {
    const tpl = await createTemplate(
      dbOf(c.env),
      { name: body.name, description: body.description, created_by: body.created_by, id: body.id, slots: fields },
      { skipShapeGate: body.check_shape !== true, compared }
    );
    return c.json({ success: true, template: tpl });
  } catch (e) {
    if (e instanceof DuplicateTemplateShapeError) {
      return c.json({
        success: false,
        error_code: e.code,
        error: e.message,
        candidates: e.candidates,
        hint: "\u5148\u770B\u5019\u9078\u80FD\u4E0D\u80FD\u76F4\u63A5\u7528\uFF08kbdb_create_record \u586B\u5B83\u7684\u6B04\u4F4D\uFF09\uFF1B\u771F\u8981\u53E6\u5EFA\uFF0C\u8ACB\u6C42\u52A0 compared:[\u5019\u9078\u7684 name]\u3002"
      }, 409);
    }
    throw e;
  }
});
templateRoutes.get("/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (!q) return c.json({ success: false, error: "q required" }, 400);
  const results = await searchTemplates(dbOf(c.env), q);
  return c.json({ success: true, query: q, results, count: results.length });
});
templateRoutes.get("/", async (c) => {
  const templates = await listTemplates(dbOf(c.env));
  return c.json({ success: true, templates, count: templates.length });
});
templateRoutes.get("/:idOrName", async (c) => {
  const tpl = await getTemplate(dbOf(c.env), c.req.param("idOrName"));
  if (!tpl) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true, template: tpl });
});
templateRoutes.patch("/:id", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const fields = readFields(body);
  const tpl = await updateTemplate(dbOf(c.env), c.req.param("id"), {
    ...body,
    ...fields === void 0 ? {} : { slots: fields }
  });
  if (!tpl) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true, template: tpl });
});
templateRoutes.delete("/:idOrName", async (c) => {
  const r = await deleteTemplate(dbOf(c.env), c.req.param("idOrName"));
  if (r.ok) return c.json({ success: true, deleted: r.template.name });
  if (r.reason === "not_found") return c.json({ success: false, error: "not found" }, 404);
  if (r.reason === "has_records") return c.json({ success: false, error: "has_records", message: "\u9019\u5F35\u865B\u64EC\u8868\u5E95\u4E0B\u9084\u6709\u8CC7\u6599\uFF0C\u5148\u522A\u5B8C record \u624D\u80FD\u522A\u5B9A\u7FA9" }, 409);
  return c.json({ success: false, error: "protected", message: "\u5E73\u53F0\u81EA\u5DF1\u5EFA\u7684\u865B\u64EC\u8868\u4E0D\u80FD\u522A" }, 409);
});

// kbdb/src/routes/records.ts
init_record_crud();
init_library_index();
init_template_guard();
init_graph_query();
init_field_index();

// kbdb/src/actions/record-batch.ts
init_transient_error();
init_record_crud();

// kbdb/src/actions/node-op.ts
init_kind();
init_tree();
var NODE_META_MAX = 6e3;
var ID_RE = /^[A-Za-z0-9_.~-]{1,128}$/;
var STATUS_RE = /^[A-Za-z0-9_.-]{1,32}$/;
function validateNodeOp(o) {
  if (typeof o.id !== "string" || !ID_RE.test(o.id)) return "node \u9700\u8981 id\uFF08\u82F1\u6578\u5B57\u8207 _.~-\uFF0C\u6700\u9577 128\uFF09";
  if (o.parent_id !== void 0 && o.parent_id !== null && (typeof o.parent_id !== "string" || !ID_RE.test(o.parent_id))) return "parent_id \u8981\u662F\u7BC0\u9EDE id \u6216 null";
  if (o.parent_id === o.id) return "\u7BC0\u9EDE\u4E0D\u80FD\u662F\u81EA\u5DF1\u7684\u7238\u7238";
  if (o.task_status !== void 0 && o.task_status !== null && (typeof o.task_status !== "string" || !STATUS_RE.test(o.task_status))) return "task_status \u8981\u662F\u77ED\u5B57\u4E32\u6216 null";
  for (const k of ["origin", "created_by"]) {
    if (o[k] !== void 0 && o[k] !== null && (typeof o[k] !== "string" || o[k].length > 300)) return `${k} \u8981\u662F\u5B57\u4E32\uFF08\u6700\u9577 300\uFF09\u6216 null`;
  }
  if (o.meta !== void 0 && o.meta !== null) {
    if (typeof o.meta !== "object" || Array.isArray(o.meta)) return "meta \u8981\u662F\u7269\u4EF6\u6216 null";
    for (const [k, v] of Object.entries(o.meta)) {
      if (!/^[A-Za-z0-9_]{1,40}$/.test(k) || typeof v !== "string") return "meta \u7684\u6BCF\u4E00\u683C\u8981\u662F \u540D\u5B57(\u82F1\u6578\u5E95\u7DDA)\u2192\u5B57\u4E32";
    }
    if (JSON.stringify({ node_meta: o.meta }).length > NODE_META_MAX) return `meta \u592A\u5927\uFF08\u6700\u9577 ${NODE_META_MAX} \u5B57\u5143\uFF09`;
  }
  return null;
}
async function planNodeOp(db, o, ownerId) {
  const row = await db.first(
    "SELECT id, owner_id, parent_id, task_status, origin, created_by, content, metadata_json, page_name, tpl_id FROM entries WHERE id = ? AND src_id IS NULL",
    [o.id]
  );
  if (row) {
    const rel = row.tpl_id === null ? await db.first("SELECT 1 AS x FROM entries WHERE src_id = ? LIMIT 1", [o.id]) : { x: 1 };
    const metaOnly = row.metadata_json === null || nodeMetaOf(row.metadata_json) !== null && Object.keys(JSON.parse(row.metadata_json)).length === 1;
    if (rel || row.content !== null || !metaOnly || row.page_name !== null) throw new Error(`${o.id} \u4E0D\u662F\u6A39\u7BC0\u9EDE\uFF08\u5B83\u6709\u5167\u6587\uFF0Fmetadata\uFF0F\u9801\u540D\uFF09\uFF1Anode \u53EA\u80FD\u52D5\u88F8\u8EAB\u5206\u7684\u7BC0\u9EDE\uFF0C\u4E0D\u80FD\u6539\u77E5\u8B58\u5361\u6216 record \u7684\u7238\u7238`);
    if ((row.owner_id ?? null) !== (ownerId ?? null)) throw new Error(`${o.id} \u5C6C\u65BC\u5225\u7684\u79DF\u6236\uFF08owner_mismatch\uFF09`);
  }
  if (o.parent_id) {
    const par = await db.first("SELECT owner_id FROM entries WHERE id = ? AND src_id IS NULL", [o.parent_id]);
    if (par && (par.owner_id ?? null) !== (ownerId ?? null)) throw new Error(`\u65B0\u7684\u7238\u7238 ${o.parent_id} \u5C6C\u65BC\u5225\u7684\u79DF\u6236\uFF08owner_mismatch\uFF09`);
    if (row && row.parent_id !== o.parent_id) {
      try {
        await assertNoCycle(db, o.id, o.parent_id);
      } catch (e) {
        if (e instanceof TreeError) throw new Error(e.message);
        throw e;
      }
    }
  }
  const has = (k) => o[k] !== void 0;
  const stmts = [];
  let result;
  if (!row) {
    const base = { id: o.id, owner_id: ownerId, parent_id: o.parent_id ?? null, task_status: o.task_status ?? null, origin: o.origin ?? void 0, created_by: o.created_by ?? void 0, metadata_json: o.meta ? JSON.stringify({ node_meta: o.meta }) : void 0 };
    stmts.push(entryRowStatement(base, { ignore: true }));
    result = { id: o.id, parent_id: base.parent_id, task_status: base.task_status, created: true, changed: true };
  } else {
    const sets = [];
    const params = [];
    const next = { parent_id: row.parent_id, task_status: row.task_status };
    if (has("parent_id") && (o.parent_id ?? null) !== row.parent_id) {
      sets.push("parent_id = ?");
      params.push(o.parent_id ?? null);
      next.parent_id = o.parent_id ?? null;
    }
    if (has("task_status") && (o.task_status ?? null) !== row.task_status) {
      sets.push("task_status = ?");
      params.push(o.task_status ?? null);
      next.task_status = o.task_status ?? null;
    }
    if (has("origin") && (o.origin ?? null) !== row.origin) {
      sets.push("origin = ?");
      params.push(o.origin ?? null);
    }
    if (has("created_by") && (o.created_by ?? null) !== row.created_by) {
      sets.push("created_by = ?");
      params.push(o.created_by ?? null);
    }
    if (has("meta")) {
      const nextJson = o.meta ? JSON.stringify({ node_meta: o.meta }) : null;
      if (nextJson !== row.metadata_json) {
        sets.push("metadata_json = ?");
        params.push(nextJson);
      }
    }
    if (sets.length) stmts.push({ sql: `UPDATE entries SET ${sets.join(", ")}, updated_at = unixepoch() WHERE id = ? AND src_id IS NULL`, params: [...params, o.id] });
    result = { id: o.id, parent_id: next.parent_id, task_status: next.task_status, created: false, changed: sets.length > 0 };
  }
  return { stmts, finish: async () => result };
}
var TREE_READ_OPS = ["ancestors", "children", "rollup", "root", "children_many", "subtree", "nodes_many"];
function isTreeReadPath(p) {
  return p === "/_tree" || p.startsWith("/_tree?");
}
function checkTreeRead(p) {
  const q = new URL(`http://kbdb.local${p}`).searchParams;
  const op = q.get("op");
  const id = q.get("id");
  if (!op || !TREE_READ_OPS.includes(op)) return `op \u53EA\u80FD\u662F ${TREE_READ_OPS.join("\uFF0F")}`;
  if (op === "children_many" || op === "nodes_many") {
    const ids = (q.get("ids") ?? "").split(",").filter(Boolean);
    if (ids.length === 0) return "ids \u5FC5\u586B\uFF08\u7BC0\u9EDE id\uFF0C\u9017\u865F\u5206\u9694\uFF09";
    if (ids.length > MANY_MAX_IDS) return `ids \u4E00\u683C\u6700\u591A ${MANY_MAX_IDS} \u500B`;
    if (!ids.every((x) => ID_RE.test(x))) return "ids \u88E1\u6709\u4E0D\u5408\u6CD5\u7684\u7BC0\u9EDE id";
  } else if (!id || !ID_RE.test(id)) return "id \u5FC5\u586B\uFF08\u7BC0\u9EDE id\uFF09";
  for (const k of ["limit", "max_depth"]) {
    const v = q.get(k);
    if (v !== null && !/^[0-9]{1,5}$/.test(v)) return `${k} \u8981\u662F\u6574\u6578`;
  }
  return null;
}
async function runTreeRead(db, p, owner) {
  const q = new URL(`http://kbdb.local${p}`).searchParams;
  const op = q.get("op");
  const id = q.get("id");
  const template = q.get("template") === "0" ? false : void 0;
  const meta = q.get("meta") === "1";
  const num2 = (k) => {
    const v = q.get(k);
    return v === null ? void 0 : Number(v);
  };
  try {
    if (op === "ancestors") {
      const r2 = await ancestorsOf(db, id, { owner, meta, template });
      return { success: true, op, id, nodes: r2.data, rows_read: r2.rows_read };
    }
    if (op === "children") {
      const r2 = await childrenOf(db, id, { owner, limit: num2("limit"), meta });
      return { success: true, op, id, nodes: r2.data, rows_read: r2.rows_read };
    }
    if (op === "children_many") {
      const r2 = await childrenOfMany(db, (q.get("ids") ?? "").split(",").filter(Boolean), { owner, maxDepth: num2("max_depth"), limit: num2("limit"), template, meta });
      return { success: true, op, ...r2.data, rows_read: r2.rows_read };
    }
    if (op === "subtree") {
      const r2 = await subtreeOf(db, id, { owner, maxDepth: num2("max_depth"), limit: num2("limit"), template, meta });
      return { success: true, op, id, ...r2.data, rows_read: r2.rows_read };
    }
    if (op === "nodes_many") {
      const r2 = await nodesOf(db, (q.get("ids") ?? "").split(",").filter(Boolean), { owner, template, meta });
      return { success: true, op, ...r2.data, rows_read: r2.rows_read };
    }
    if (op === "root") {
      const r2 = await rootOf(db, id, { owner });
      return { success: true, op, id, ...r2.data, rows_read: r2.rows_read };
    }
    const r = await rollupOf(db, id, { owner, maxDepth: num2("max_depth"), limit: num2("limit") });
    return { success: true, op, ...r.data, rows_read: r.rows_read };
  } catch (e) {
    if (e instanceof TreeError && e.code === "not_found") return { success: true, op, id, found: false, nodes: [], groups: [], missing: [], open: 0, closed: 0, total: 0, by_status: {}, children: [], rows_read: null };
    if (e instanceof TreeError) return { success: false, status: e.status, code: e.code, error: e.message };
    throw e;
  }
}

// kbdb/src/actions/record-batch.ts
var RECORD_BATCH_MAX = 20;
function validateBatchOps(ops) {
  if (!Array.isArray(ops) || ops.length === 0) return "ops[] \u5FC5\u586B\u4E14\u4E0D\u53EF\u70BA\u7A7A";
  if (ops.length > RECORD_BATCH_MAX) return `ops \u4E00\u6B21\u6700\u591A ${RECORD_BATCH_MAX} \u7B46`;
  const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    const bad = (m) => `ops[${i}]\uFF1A${m}`;
    if (!o || typeof o !== "object") return bad("\u5FC5\u9808\u662F\u7269\u4EF6");
    if (o.op === "post") {
      if (!o.template || typeof o.template !== "string") return bad("post \u9700\u8981 template");
      if (o.values === void 0 && o.entry_ids === void 0) return bad("post \u9700\u8981 values\uFF08\u6216 entry_ids\uFF09");
      if (o.values !== void 0 && !isMap(o.values)) return bad("values \u5FC5\u9808\u662F {slot: \u5B57\u4E32}");
      if (o.entry_ids !== void 0 && !isMap(o.entry_ids)) return bad("entry_ids \u5FC5\u9808\u662F {slot: entry_id}");
      if (o.record_id !== void 0 && (typeof o.record_id !== "string" || !o.record_id)) return bad("record_id \u5FC5\u9808\u662F\u975E\u7A7A\u5B57\u4E32");
      if (o.parent_id !== void 0 && o.parent_id !== null && o.parent_id !== "" && (typeof o.parent_id !== "string" || o.parent_id.length > 256)) return bad("parent_id \u5FC5\u9808\u662F\u5B57\u4E32\uFF08\u81F3\u591A 256 \u5B57\uFF09\uFF1B\u7A7A\u5B57\u4E32\uFF1D\u4E0D\u639B\u6A39");
    } else if (o.op === "patch") {
      if (!o.id || typeof o.id !== "string") return bad("patch \u9700\u8981 id");
      if (!o.values || typeof o.values !== "object" || Array.isArray(o.values)) return bad("patch \u9700\u8981 values");
    } else if (o.op === "relation") {
      if (!o.id || typeof o.id !== "string") return bad("relation \u9700\u8981 id");
      if (!o.slot || typeof o.slot !== "string") return bad("relation \u9700\u8981 slot");
      const okList = (x) => x === void 0 || Array.isArray(x) && x.every((y) => typeof y === "string");
      if (!okList(o.add) || !okList(o.remove)) return bad("relation \u7684 add\uFF0Fremove \u8981\u662F\u5B57\u4E32\u9663\u5217");
      if (!(Array.isArray(o.add) && o.add.length) && !(Array.isArray(o.remove) && o.remove.length)) return bad("relation \u8981\u6709 add \u6216 remove");
    } else if (o.op === "node") {
      const why = validateNodeOp(o);
      if (why) return bad(why);
    } else {
      return bad("op \u53EA\u80FD\u662F 'post'\u3001'patch'\u3001'relation' \u6216 'node'");
    }
  }
  return null;
}
function labelOf(o) {
  return o.op === "post" ? `post ${o.template}` : `${o.op} ${o.id}`;
}
async function applyRecordBatch(db, ops, opts = {}) {
  const ownerId = opts.ownerId ?? null;
  const settled = await Promise.allSettled(
    ops.map(async (o) => {
      if (o.op === "post") {
        const recordId = o.record_id ?? `rec_${crypto.randomUUID()}`;
        o.record_id = recordId;
        opts.onOwner?.(ownerId);
        return { plan: await planCreateRecord(db, { template: o.template, values: o.values, entry_ids: o.entry_ids, owner_id: ownerId, record_id: recordId, derived_cell_ids: true, parent_id: o.parent_id }) };
      }
      if (o.op === "patch") {
        const p2 = await planUpdateRecord(db, o.id, o.values, { onOwner: opts.onOwner, deterministic: true, expectedOwner: opts.expectedOwner });
        return p2 ? { plan: p2 } : { notFound: true };
      }
      if (o.op === "node") {
        opts.onOwner?.(ownerId);
        return { plan: await planNodeOp(db, o, ownerId) };
      }
      const p = await planEditRelation(db, o.id, o.slot, { add: o.add, remove: o.remove }, { onOwner: opts.onOwner, expectedOwner: opts.expectedOwner });
      return p ? { plan: p } : { notFound: true };
    })
  );
  for (const s of settled) if (s.status === "rejected" && isTransientD1Error(s.reason)) throw s.reason;
  let failedIndex = -1;
  let failStatus = 400;
  let failError = "";
  const planned = [];
  for (let i = 0; i < settled.length; i++) {
    const s = settled[i];
    if (s.status === "rejected") {
      if (failedIndex < 0) {
        failedIndex = i;
        failStatus = 400;
        failError = s.reason instanceof Error ? s.reason.message : String(s.reason);
      }
    } else if ("notFound" in s.value) {
      if (failedIndex < 0) {
        failedIndex = i;
        failStatus = 404;
        failError = "not found";
      }
    } else {
      planned.push(s.value.plan);
    }
  }
  if (failedIndex >= 0) {
    const message = `ops[${failedIndex}]\uFF08${labelOf(ops[failedIndex])}\uFF09\uFF1A${failError}\uFF1B\u6574\u6279 ${ops.length} \u7B46\u5168\u90E8\u6C92\u6709\u5BEB\u5165\uFF08\u539F\u5B50\u6279\u6B21\uFF1A\u6709\u4E00\u7B46\u4E0D\u6210\u7ACB\uFF0C\u6574\u6279\u4E0D\u751F\u6548\uFF09`;
    const results2 = ops.map(
      (_, i) => i === failedIndex ? { status: failStatus, body: { success: false, error: failError } } : { status: 424, body: { success: false, code: "rolled_back", error: `\u672A\u5BEB\u5165\uFF1Aops[${failedIndex}] \u4E0D\u6210\u7ACB\uFF0C\u6574\u6279\u4E0D\u751F\u6548` } }
    );
    return { ok: false, failed_index: failedIndex, status: failStatus, error: message, results: results2 };
  }
  const stmts = [...opts.transactionGuards ?? []];
  for (const p of planned) stmts.push(...p.stmts);
  stmts.push(...opts.transactionTail ?? []);
  if (stmts.length > 0) await db.batch(stmts);
  const results = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    try {
      const out = await planned[i].finish();
      results.push({ status: 200, body: o.op === "relation" ? { success: true, ...out } : o.op === "node" ? { success: true, node: out } : { success: true, record: out } });
    } catch (e) {
      results.push({ status: 200, body: { success: true, written: true, warning: `\u5DF2\u5BEB\u5165\uFF0C\u4F46\u8B80\u56DE\u7D50\u679C\u5931\u6557\uFF1A${e instanceof Error ? e.message : String(e)}`, ...o.op === "post" ? { record: { record_id: o.record_id } } : {} } });
    }
  }
  return { ok: true, results };
}

// kbdb/src/routes/records.ts
init_maintenance_quota();
init_d1();

// kbdb/src/storage/coalesce.ts
init_port();
init_transient_error();
var COALESCE_MAX_STATEMENTS = 200;
function coalescingPort(inner) {
  let queue = [];
  let timer = null;
  let roundTrips = 0;
  let statements = 0;
  let transientFailure = null;
  const settle = async (q) => {
    roundTrips++;
    statements += q.length;
    try {
      const out = await inner.batch(q.map((p) => ({ sql: p.sql, params: p.params })));
      q.forEach((p, i) => p.resolve(out[i]));
    } catch (e) {
      if (isTransientD1Error(e)) {
        transientFailure ??= e;
        q.forEach((p) => p.reject(e));
        return;
      }
      if (q.length === 1) {
        q[0].reject(e);
        return;
      }
      await Promise.all(q.map(async (p) => {
        try {
          roundTrips++;
          p.resolve(await inner.all(p.sql, p.params));
        } catch (err) {
          if (isTransientD1Error(err)) transientFailure ??= err;
          p.reject(err);
        }
      }));
    }
  };
  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const q = queue;
    queue = [];
    if (q.length) void settle(q);
  };
  const enqueue = (sql, params) => new Promise((resolve, reject) => {
    queue.push({ sql, params, resolve, reject });
    if (queue.length >= COALESCE_MAX_STATEMENTS) {
      flush();
      return;
    }
    if (timer === null) timer = setTimeout(flush, 0);
  });
  const info = inner.info ? { ...inner.info } : void 0;
  if (info) delete info.atomic_record_batch;
  const port = {
    [SQL_PORT]: true,
    info,
    get roundTrips() {
      return roundTrips;
    },
    get statements() {
      return statements;
    },
    get transientFailure() {
      return transientFailure;
    },
    async all(sql, params) {
      return await enqueue(sql, params);
    },
    async first(sql, params) {
      const r = await enqueue(sql, params);
      return r.results?.[0] ?? null;
    },
    run: (sql, params) => inner.run(sql, params),
    async batch(stmts) {
      return await Promise.all(stmts.map((s) => enqueue(s.sql, s.params)));
    }
  };
  return port;
}

// kbdb/src/lib/limits.ts
function limitExceeded(o) {
  return {
    success: false,
    error: `${o.what}: limit ${o.limit}, got ${o.got}. ${o.fix}`,
    code: "limit_exceeded",
    what: o.what,
    limit: o.limit,
    got: o.got,
    fix: o.fix
  };
}
var LimitExceededError = class extends Error {
  body;
  constructor(o) {
    const body = limitExceeded(o);
    super(body.error);
    this.name = "LimitExceededError";
    this.body = body;
  }
};
function boundedInt(raw2, o) {
  const n2 = Number(raw2);
  if (raw2 === void 0 || raw2 === "" || !Number.isFinite(n2)) return o.fallback;
  const v = Math.floor(n2);
  if (v < o.min) return o.fallback;
  if (v > o.max) throw new LimitExceededError({ what: o.what, limit: o.max, got: v, fix: o.fix });
  return v;
}

// kbdb/src/lib/full-read-policy.ts
var CURSOR_BATCH_MAX = 100;
var DISTINCT_CAP_MAX = 300;
var CHILDREN_EXPAND_MAX = 3e3;
var CHILDREN_CAP_DEFAULT = 100;
function defaultChildrenCap(pageSize) {
  return Math.max(1, Math.min(CHILDREN_CAP_DEFAULT, Math.floor(CHILDREN_EXPAND_MAX / Math.max(1, pageSize))));
}
var FULL_READ_PEEK = 20;
var AHUB = ["workflow:ahub__"];
var T876 = "inkstone/Arcrun#876";
var FULL_READ_EXCEPTIONS = [
  { template: "ahub_claim", max_limit: 100, disposition: "accepted", owner: T876, calls_per_day: 500, reason: "\u3010\u6383\u63CF\u5668\u8AA4\u5224\uFF0C\u4E0D\u662F\u6574\u5F35\u8B80\u3011cypher-executor/src/lib/stage-claim-lifecycle.ts:20 \u7684\u8B80\u5BE6\u969B\u5E36 field=key&value=<\u7968\u9375>&limit=2\uFF08\u4EE5 URLSearchParams \u7D44\uFF0C\u7DB2\u5740\u5B57\u4E32\u88E1\u770B\u4E0D\u5230 field/value\uFF0C\u6240\u4EE5\u6383\u63CF\u5668\u7576\u6210\u6C92\u5E36\u689D\u4EF6\uFF09\uFF1B\u65B0 main\uFF08#825/#918 \u7DDA\uFF09\u5E36\u9032\u4F86\uFF0C\u767B\u8A18\u662F\u70BA\u4E86\u8B93\u76E4\u9EDE\u9598\u904E\uFF0C\u4E26\u628A\u771F\u76F8\u5BEB\u5728\u9019\u88E1\u3002\u8981\u6839\u6CBB\uFF1D\u628A\u689D\u4EF6\u5BEB\u9032\u7DB2\u5740\u5B57\u4E32\u6216\u8B93\u6383\u63CF\u5668\u8A8D URLSearchParams\uFF0C\u53E6\u4E00\u689D\u7DDA\u7684\u6A94\u6848\uFF0C\u6211\u6C92\u52D5" },
  { template: "push_subscription", callers: ["cypher-push-store"], max_limit: 100, disposition: "accepted", pages: 20, calls_per_day: 50, owner: T876, reason: "\u63A8\u64AD\u5EE3\u64AD\u8981\u767C\u7D66\u6BCF\u4E00\u500B\u88DD\u7F6E\uFF0C\u6240\u4EE5\u5FC5\u9808\u8B80\u5B8C\u5168\u90E8\u8A02\u95B1\uFF1A\u4E00\u9801 100 \u5217\u3001offset \u5206\u9801\u5230\u6C92\u6709\u70BA\u6B62\uFF08push-store.ts listSubscriptions\uFF0C\u6700\u591A 20 \u9801\uFF1D2,000 \u500B\u88DD\u7F6E\uFF09\uFF1B\u8D85\u904E 2,000 \u6216\u4EFB\u4F55\u4E00\u9801\u8B80\u5931\u6557\u90FD\u4E1F\u932F\u3001\u4E0D\u56DE\u7A7A\u9663\u5217\uFF08\u4E0D\u6703\u6084\u6084\u767C\u7D66\u96F6\u4EBA\uFF09\u3002\u70BA\u4EC0\u9EBC\u4E0D\u80FD\u6539\u689D\u4EF6\u8B80\uFF1A\u767C\u9001\u5C0D\u8C61\u5C31\u662F\u5168\u90E8\u88DD\u7F6E\uFF0C\u6C92\u6709\u53EF\u5E36\u7684\u689D\u4EF6\uFF1B\u70BA\u4EC0\u9EBC\u4E0D\u7528\u6E38\u6A19\uFF1Aoffset \u5206\u9801\u8B80\u5B8C\uFF0C\u4E00\u6B21\u5EE3\u64AD\u7684\u5217\u6578\uFF1D\u88DD\u7F6E\u6578\uFF0C\u7531\u7A0B\u5F0F\u7684 20 \u9801\u4E0A\u9650\u5C01\u9802\uFF0C\u4E0D\u96A8\u8CC7\u6599\u6084\u6084\u591A\u8B80\u6216\u5C11\u8B80" },
  // ── 有界、有理由接受的（表小且天然有界，limit 就是上限）──────────────────────────────
  { template: "ahub_step_assign", callers: AHUB, max_limit: 200, disposition: "accepted", reason: "\u6B65\u9A5F\u6307\u6D3E\u7A00\u758F\u8868\uFF08\u53EA\u6709\u88AB\u6307\u6D3E\u7684\u6B65\u9A5F\u6709\u4E00\u5217\uFF09\uFF1B\u5BE6\u6E2C \u226561 \u5217\uFF08\u504F\u79FB 60 \u6709\u5217\uFF09\uFF0C\u5BE6\u6E2C leo21c 2026-12-30 \u6070 100 \u5217\uFF08\u504F\u79FB 100 \u7A7A\uFF09\uFF1B\u770B\u677F\uFF0F\u76EE\u6A19\u5831\u544A\uFF0Fassignments\uFF08\u6C92\u6307\u5B9A project\uFF09\u8B80\uFF0C\u4E0A\u9650 200 \u662F\u5929\u82B1\u677F\u3001\u5728\u5F15\u64CE\u5F37\u5236\uFF08record-crud.ts:1101\u30011116\uFF09", owner: T876, calls_per_day: 500 },
  { template: "ahub_roster", callers: AHUB, max_limit: 200, disposition: "accepted", reason: "\u57F7\u884C\u8005\uFF0F\u63D0\u51FA\u8005\u540D\u518A\uFF1A\u5BE6\u6E2C 41\uFF5E80 \u5217\uFF08\u504F\u79FB 40 \u6709\u5217\u3001\u504F\u79FB 80 \u7A7A\uFF09\uFF1B\u958B\u7968\u8207\u5206\u8A3A\u5171\u7528\u4E00\u8B80", owner: T876, calls_per_day: 1e3 },
  // 一次性維護：補 ahub_setting.kind（scripts/backfill-setting-kind-876.mjs）。找「沒有 kind 的列」沒有索引可走，只能分頁讀整張（約 500 列、一次）。補完＆確認沒有 kind 的列了就刪掉這一列
  { template: "ahub_setting", callers: ["workflow:ahub__setting_kind_backfill"], max_limit: 500, disposition: "accepted", expires: "2027-02-28", remove_when: "\u88DC\u5B8C ahub_setting.kind\u3001\u6A19\u8A18 backfill:setting \u5BEB\u597D\u4E4B\u5F8C\u522A\u9019\u4E00\u5217\u8207\u8173\u672C", reason: "\u4E00\u6B21\u6027\u7DAD\u8B77\u88DC\u6B04\uFF1A\u6574\u5F35 ahub_setting \u5206\u9801\u8B80\u4E00\u904D\uFF08\u5BE6\u6E2C\u7D04 500 \u5217\uFF09\uFF0C\u88DC\u5B8C kind \u5C31\u522A\u9019\u4E00\u5217\uFF1B\u547C\u53EB\u7AEF\u540D\u5B57\u53EA\u6709\u9019\u652F\u8173\u672C\u7528", owner: T876, calls_per_day: 2 },
  // 一次性維護：補 ahub_station.seen_day（scripts/backfill-station-seen-day-876.mjs）。沒有索引可找「沒有 seen_day 的列」，只能分頁讀整張（約 100～200 列、一次）。補完＆標記寫好就刪這一列
  { template: "ahub_station", callers: ["workflow:ahub__station_seen_day_backfill"], max_limit: 500, disposition: "accepted", expires: "2027-02-28", remove_when: "\u88DC\u5B8C seen_day\u3001\u6A19\u8A18 backfill:station \u5BEB\u597D\u4E4B\u5F8C\u522A\u9019\u4E00\u5217\u8207\u8173\u672C", reason: "\u4E00\u6B21\u6027\u7DAD\u8B77\u88DC\u6B04\uFF1A\u6574\u5F35 ahub_station \u5206\u9801\u8B80\u4E00\u904D\uFF08\u5BE6\u6E2C 101\uFF5E200 \u5217\uFF09\uFF0C\u88DC\u5B8C seen_day \u4E26\u5BEB\u6A19\u8A18 backfill:station \u5C31\u522A\u9019\u4E00\u5217\uFF1B\u547C\u53EB\u7AEF\u540D\u5B57\u53EA\u6709\u9019\u652F\u8173\u672C\u7528", owner: T876, calls_per_day: 2 },
  // ── 補欄過渡（工單 I）：新索引欄的補欄標記（ahub_setting key=backfill:<名>）沒到時，讀取處多做「一次」舊讀法，舊資料才不會讀不到；標記到了就一列都不讀 ──
  { template: "ahub_token", callers: ["workflow:ahub__ai_members", "workflow:ahub__ai_member_revoke", "workflow:ahub__token_register"], max_limit: 500, disposition: "accepted", pages: 4, marker: "token", expires: "2027-01-31", remove_when: "\u88DC\u6B04\u8173\u672C\u88DC\u5B8C ahub_token.family\uFF0Fdotted \u4E26\u5BEB backfill:token \u6A19\u8A18\uFF0C\u4E4B\u5F8C\u522A\u4E09\u689D\u8DEF\u7531\u7684 prep2 \u820A\u8B80\u6CD5\u8207\u9019\u4E00\u5217", reason: "\u3010\u88DC\u6B04\u904E\u6E21\u30FB\u7368\u7ACB\u8907\u6838\u9000\u56DE #876 c1798651653095\u3011leo21c \u6709 800+ \u5217 token\u3001\u53EA\u8B80\u6700\u65B0 500 \u5217\uFF0C\u7A97\u5916\u6C92 family \u7684\u820A\u5217\u8B80\u4E0D\u5230\uFF08\u88DC\u6B04\u6C92\u8DD1\u5B8C\u4E0D\u80FD\u4E0A\uFF09\uFF1B\u53EA\u5728\u88DC\u6B04\u6A19\u8A18 backfill:token \u6C92\u5230\u6642\u624D\u8B80\uFF0C\u56DB\u6BB5\u3001\u6BCF\u6BB5 \u2264500\u3001\u7E3D\u91CF\u4E0A\u9650 2000 \u5217\uFF0C\u8D85\u904E\u5831\u932F\u4E0D\u6084\u6084\u5C11\uFF08\u5DE5\u55AE M\uFF1A\u7A97\u5916\u820A\u5217\u64A4\u5F97\u5230\uFF09\uFF08\u540D\u518A\uFF0F\u64A4\u92B7\uFF1D\u7BA1\u7406\u9801\u4EBA\u6309\uFF1B\u767B\u8A18\uFF1D\u6BCF\u628A token \u767B\u8A18\u4E00\u6B21\uFF09\uFF1B\u6C92\u6709 family\uFF0Fdotted \u7684\u820A token \u5217\u624D\u627E\u5F97\u5230\u3002\u6A19\u8A18\u5BEB\u597D\u5F8C\u9019\u4E09\u689D\u4E0D\u518D\u6574\u5F35\u8B80\uFF0C\u9019\u4E00\u5217\u53EF\u522A\uFF08inkstone/Arcrun#876 \u5DE5\u55AE I\uFF09\u3002\u3010\u5DE5\u55AE S \u6536\u6210\u4F8B\u5916\u3011\u8B80\u78BC\u4E0A\u9650\uFF1Aprep2 \u820A\u8B80\u6CD5\u56FA\u5B9A\u56DB\u6BB5\uFF08workflows/ahub/routes/ai_members.js\u3001ai_member_revoke.js\u3001token_register.js \u7684 prep2\uFF0C\u6BCF\u6BB5 limit 500\u3001offset 0\uFF0F500\uFF0F1000\uFF0F1500\uFF09\uFF0ClegacyFull \u6EFF\u4E86\u5C31\u5831\u932F\uFF1B\u6BCF\u65E5\u8B80\u5217\u9810\u7B97 \uFF1D 500\xD74\xD7100\uFF1D200000 \u5217\uFF0C\u53EA\u5728\u6A19\u8A18\u6C92\u5230\u7684\u79DF\u6236\u767C\u751F\uFF0C\u6A19\u8A18\u5230\u4E86\u5C31\u662F 0 \u5217", owner: T876, calls_per_day: 100 },
  { template: "ahub_station", callers: ["workflow:ahub__board"], max_limit: 500, disposition: "accepted", pages: 2, marker: "station", expires: "2027-01-31", remove_when: "\u6A19\u8A18 backfill:station \u5BEB\u597D\u4E4B\u5F8C\u522A\u770B\u677F prep2 \u7684\u820A\u8B80\u6CD5\u8207\u9019\u4E00\u5217", reason: "\u3010\u88DC\u6B04\u904E\u6E21\u3011\u53EA\u5728\u88DC\u6B04\u6A19\u8A18 backfill:station \u6C92\u5230\u6642\u624D\u8B80\uFF08\u770B\u677F\u7B2C\u4E8C\u6BB5\u591A\u8B80\u4E00\u6B21\u820A\u7684\u6574\u5F35\uFF1A\u5169\u6BB5\u3001\u6BCF\u6BB5 \u2264500\u3001\u7E3D\u91CF\u4E0A\u9650 1000 \u5217\uFF0C\u8D85\u904E\u5C31\u5831\u932F\u4E0D\u6084\u6084\u5C11\uFF0C#876 \u5DE5\u55AE M\uFF09\uFF1B\u6A19\u8A18\u5BEB\u597D\u5F8C\u770B\u677F\u53EA\u8B80\u6700\u8FD1 3 \u5929\u7684 seen_day \u7D22\u5F15\uFF0C\u9019\u4E00\u5217\u53EF\u522A\uFF08\u5DE5\u55AE I\uFF09", owner: T876, calls_per_day: 250 },
  { template: "ahub_tmeta", callers: ["workflow:ahub__tree_backfill"], max_limit: 40, disposition: "accepted", expires: "2027-03-31", remove_when: "\u6A39\u88DC\u5B58\u91CF\u9010\u9801\u8DD1\u5B8C\uFF08finished\uFF09\u4E4B\u5F8C\u522A\u9019\u4E00\u5217\u8207 tree_backfill \u8DEF\u7531", reason: "\u6A39\u88DC\u5B58\u91CF\u4E00\u6B21\u53EA\u8B80 40 \u5217\u7684\u4E00\u9801\uFF08tree_backfill \u9010\u9801\u63A8\u9032\uFF09", owner: T876, calls_per_day: 200 },
  // 【工單 I】簽核台帳預設退回舊讀法（整張讀 ahub_setting 100 列）：台帳讀在簽核留言／關票／看板的第一段，那時還不知道補欄做完了沒，按 kind 讀會把舊的 approved: 當成沒簽。
  // 補完 scripts/backfill-setting-kind-876.mjs（標記 backfill:setting）後，把 workflows/ahub/lib/prelude3.js 的 LEDGER_KIND_READY 改 true，這一列就刪（FIX_CEILING 同步減 1）
  { template: "ahub_setting", callers: AHUB, max_limit: 100, disposition: "accepted", expires: "2027-01-31", remove_when: "LEDGER_KIND_READY \u6539 true\uFF08\u88DC\u6B04 backfill:setting \u5B8C\u6210\uFF09\u4E4B\u5F8C\u522A\u9019\u4E00\u5217", reason: "\u3010\u5DE5\u55AE I \u66AB\u9000\u56DE\u3011\u7C3D\u6838\u53F0\u5E33\uFF08approved:\uFF0Fshipdue:\uFF09\u5728\u88DC\u6B04\u78BA\u8A8D\u524D\u6309\u820A\u6CD5\u8B80\uFF1BLEDGER_KIND_READY=true \u5F8C\u6539\u6309 kind \u7D22\u5F15\u8B80\u3001\u9019\u4E00\u5217\u522A\u3002\u8A2D\u5B9A\u8868\u5BE6\u6E2C \u226561 \u5217\u4E14\u6BCF\u7C3D\u4E00\u7248\u591A\u4E00\u5217\uFF0C\u4E0A\u9650 100 \u6709\u88AB\u64E0\u51FA\u98A8\u96AA\uFF08#613\uFF09\u3002\u3010\u5DE5\u55AE S \u6536\u6210\u4F8B\u5916\u3011\u8B80\u78BC\u4E0A\u9650\uFF1ArdSettingLedger\uFF08workflows/ahub/lib/prelude3.js\uFF09\u56FA\u5B9A rd(T.setting, '', '', 100)\uFF0C\u55AE\u6B21\u3001\u4E0D\u5206\u9801\u3001\u4E0D\u8FF4\u5708\uFF1B\u6BCF\u65E5\u8B80\u5217\u9810\u7B97 \uFF1D 100\xD72000\uFF1D200000 \u5217\uFF1B\u5230 2027-01-31 \u524D\u8981\u88DC\u5B8C kind \u4E26\u7FFB LEDGER_KIND_READY\uFF0C\u4E4B\u5F8C\u9019\u4E00\u5217\u522A\uFF08\u820A\u5217\u6C92 kind \u7684\u79DF\u6236\u5728\u7FFB\u958B\u95DC\u524D\u7167\u820A\u8B80\u5F97\u5230\uFF0C\u4E0D\u5F9E\u756B\u9762\u6D88\u5931\uFF09", owner: T876, calls_per_day: 2e3 },
  // ── 動態表名的固定小表（R12 複核補）：盤點掃描器跳過 `expr:` 站點，所以這幾張表的整張讀以前沒有 KBDB 例外列，enforce 會 422，呼叫端還把錯吞成空清單 ──
  // portal 帳號／庫／授權／MCP 設定：cypher-executor/src/routes/portal.ts listKbdbRecordsByTemplate，每頁 100、最多 20 頁，超過就丟錯不悄悄少（#876 第 21 處）
  ...["portal_user", "portal_library", "portal_hq_license", "portal_mcp_redirect_host", "portal_mcp_redirect_policy", "portal_mcp_token_ttl"].map((template) => ({
    template,
    max_limit: 100,
    disposition: "accepted",
    pages: 20,
    calls_per_day: 100,
    owner: T876,
    reason: "\u3010\u6B21\u6578\u662F\u66AB\u5B9A\u4E0A\u9650\u3001\u6C92\u91CF\u904E\uFF0Cstage \u908A\u91CF\u908A\u88DC\u3011\u56FA\u5B9A\u5C0F\u8868\uFF08\u5E33\u865F\uFF0F\u5EAB\uFF0F\u6388\u6B0A\uFF0FMCP \u8A2D\u5B9A\uFF09\uFF0Cportal \u6BCF\u9801 100\u3001\u6700\u591A 20 \u9801\uFF0C\u8D85\u904E\u4E1F\u932F\uFF1B\u52D5\u614B\u8868\u540D\u6240\u4EE5\u6383\u63CF\u5668\u770B\u4E0D\u5230\uFF0C\u5728\u9019\u88E1\u660E\u5217"
  })),
  // 資產庫：cypher-executor/src/lib/kbdb-asset-store.ts listRecords，每頁 500、最多 40 頁（20,000 筆），超過丟錯（#876 第 10 處）；呼叫端只有資產庫
  ...["arcrun_workflow", "arcrun_app_install", "arcrun_app_lean", "arcrun_workflow_sig", "arcrun_webhook", "arcrun_folder_tree", "arcrun_daemon_hint", "arcrun_cron_index", "arcrun_api_recipe", "arcrun_recipe_installed", "arcrun_auth_recipe", "arcrun_prompt_recipe", "arcrun_paused_run"].map((template) => ({
    template,
    callers: ["cypher-asset-store"],
    max_limit: 500,
    disposition: "accepted",
    pages: 40,
    calls_per_day: 10,
    owner: T876,
    reason: "\u3010\u6B21\u6578\u662F\u66AB\u5B9A\u4E0A\u9650\u3001\u6C92\u91CF\u904E\uFF0Cstage \u908A\u91CF\u908A\u88DC\u3011\u8CC7\u7522\u5EAB\u5217\u76EE\u9304\uFF08\u4F9D owner \u5206\u9801\u6574\u5217\uFF09\uFF0C\u6BCF\u9801 500\u3001\u6700\u591A 40 \u9801\uFF0C\u8D85\u904E\u4E1F\u932F\uFF1B\u52D5\u614B\u8868\u540D\u6240\u4EE5\u6383\u63CF\u5668\u770B\u4E0D\u5230\uFF0C\u5728\u9019\u88E1\u660E\u5217"
  })),
  // ── 債：AHub 路由整張讀（看板／意圖大綱／從連結開票／搜尋由 #873 修；其餘 #876 逐項清）────────────
  { template: "ahub_repo", callers: AHUB, max_limit: 500, disposition: "accepted", reason: "\u3010#876 \u5DE5\u55AE Z \u8907\u6838\u5F8C\u3011repo \u6E05\u55AE\uFF08org_repos\uFF0Fprojects_index\uFF0Ftriage_auto\uFF0Fissue_page\uFF0Fissue_search \u7684\u7968\u865F\u6A21\u5F0F\uFF0Frelease_index\uFF09\uFF1A\u4E00\u6B21\u6700\u591A\u8B80 500 \u500B repo\uFF08REPO_LIST\uFF0C\u5F15\u64CE\u55AE\u9801\u4E0A\u9650\uFF0C\u7A0B\u5F0F\u5BEB\u6B7B\uFF09\uFF1B\u8B80\u6EFF 500 \u6642\u56DE\u61C9\u4E00\u5F8B\u6A19\u793A\uFF1A\u7D14\u9663\u5217\u8DEF\u7531\u7528\u6A19\u982D X-Truncated\uFF08org_repos\u3001issue_search\uFF1B\u5167\u5BB9\u4E0D\u8B8A\uFF0C\u820A\u547C\u53EB\u7AEF\u4E0D\u6703\u58DE\uFF09\uFF0C\u7269\u4EF6\u8DEF\u7531\u7528 truncated\uFF0Fnotes \u6B04\u4F4D\u3002\u70BA\u4EC0\u9EBC\u4E0D\u80FD\u6539\u689D\u4EF6\u8B80\uFF1A\u9019\u5E7E\u689D\u5C31\u662F\u8981\u5217\u51FA\u5168\u90E8 repo\uFF08\u5217\u6E05\u55AE\u3001\u627E\u300C\u54EA\u500B repo \u6709\u9019\u500B\u7968\u865F\u300D\uFF09\uFF1B\u70BA\u4EC0\u9EBC\u4E0D\u7528\u6E38\u6A19\uFF1Arepo \u662F\u624B\u5DE5\u5EFA\u7684\u5C0F\u8868\uFF0C\u4E0A\u9650 500 \u8207\u6A19\u793A\u5DF2\u628A\u300C\u6084\u6084\u5C11\u300D\u8B8A\u6210\u300C\u8AAA\u51FA\u4F86\u300D\uFF1B\u8D85\u904E 500 \u6642\u6539\u8D70 short_name \u7CBE\u78BA\u8B80\uFF08\u88DC\u6B04\u7B2C 8 \u6B65\uFF09\u3002", owner: T876, calls_per_day: 500 },
  { template: "ahub_issue", callers: ["workflow:ahub__dedup_index"], max_limit: 100, disposition: "accepted", expires: "2027-03-31", remove_when: "\u88DC\u8A5E\u7D22\u5F15\u5B58\u91CF\u8DD1\u5B8C\uFF08finished:true\uFF09\u4E4B\u5F8C\u522A\u9019\u4E00\u5217\u8207 dedup_index \u8DEF\u7531\uFF0C\u6539\u9760 dedup_index_tick", reason: "\u624B\u52D5\u88DC\u8A5E\u7D22\u5F15\uFF08POST /ahub/dedup-index\uFF09\uFF1Afrom\uFF0Flimit \u9010\u9801\u63A8\u9032\u3001\u4E00\u9801\u6700\u591A 100 \u5217\uFF08\u7A0B\u5F0F\u88E1 Math.min(\u2026,100)\uFF09\u3001\u6295\u5F71 key,title,body,dterms[]\uFF1B\u53EA\u5728\u88DC\u5B58\u91CF\u6642\u7531\u4EBA\uFF0F\u8173\u672C\u8DD1\uFF0C\u8DD1\u5B8C\uFF08finished:true\uFF09\u5C31\u4E0D\u518D\u547C\u53EB\uFF1Bdedup_index_tick \u662F\u540C\u4E00\u4EF6\u4E8B\u7684\u81EA\u52D5\u7248\uFF0C\u4E00\u9801 15 \u5217", owner: T876, calls_per_day: 20 },
  { template: "ahub_issue", callers: AHUB, max_limit: 500, disposition: "accepted", pages: 8, calls_per_day: 60, owner: T876, reason: "\u3010\u5DE5\u55AE V\uFF1A\u7968\u6C60\u4E0D\u6574\u6C60\u8B80\u3011\u7968\u9801\uFF08issue_page\uFF09\u8207\u641C\u7968\uFF08issue_search\uFF09\u8B80 ahub_issue \u53EA\u5269\u5169\u7A2E\uFF0C\u8B80\u78BC\u4E0A\u9650\u90FD\u5728\u7A0B\u5F0F\u88E1\uFF1A\u2460\u7A97\u53E3\u8B80\uFF1D\u7968\u9801\u300C\u5168\u90E8\u5C08\u6848\u3001\u6C92\u6253\u95DC\u9375\u5B57\u3001\u4F9D\u7968\u865F\uFF0F\u5EFA\u7ACB\u5148\u5F8C\u6392\u5E8F\u300D\uFF08\u9810\u8A2D\u756B\u9762\uFF09\uFF1A\u7B2C\u4E00\u6BB5 limit=1 \u5E36 total=exact \u62FF\u7E3D\u6578\uFF0C\u7B2C\u4E8C\u6BB5 poolRead(null,state,fields,offset,len) \u53EA\u8B80\u9019\u4E00\u9801\uFF08len\u2264limit\u2264200\uFF0Cworkflows/ahub/routes/issue_page.js prep2 \u7684 P.win \u5206\u652F\u3001poolWindow \u5728 workflows/ahub/lib/prelude2.js\uFF09\uFF0Cdesc\uFF1Doffset (page-1)\xD7limit\u3001asc\uFF1D\u5F9E\u5C3E\u7AEF\u6578\u56DE\u4F86\uFF0C\u8B80\u5217\u6578\u8207\u7968\u6C60\u5927\u5C0F\u7121\u95DC\uFF08\u96E2\u7DDA 5000\uFF0F10000\uFF0F20000 \u5F35\u90FD\u8B80\u56DE 52 \u5217\uFF0Cworkflows/tests/ahub-pool-window-876v.test.mjs\uFF09\uFF1B\u2461\u6709\u4E0A\u9650\u7684\u6383\u63CF\u9000\u8DEF\uFF1D\u6C92\u6709\u7D22\u5F15\u53EF\u8D70\u7684\u5C11\u6578\u60C5\u5F62\uFF08\u7968\u9801\u66F4\u65B0\u6642\u9593\uFF0F\u72C0\u614B\u6392\u5E8F\u3001\u9078\u5C08\u6848\u5F8C\u7684\u6574\u500B repo \u7BC4\u570D\u3001\u77ED\u5230\u7D22\u5F15\u6C92\u6709\u7A97\u7684\u95DC\u9375\u5B57\uFF1A\u4E00\u500B\u5B57\u3001\u82F1\u6578\u3001\u4E2D\u82F1\u6DF7\u6392\uFF1B\u5169\u500B\u4E2D\u6587\u5B57\u5728 BG_READY=false \u6642\uFF09\uFF1Aissue_page prep2 \u7684 for \u8FF4\u5708 `i < SCAN_PAGES_MAX`\u3001issue_search prep2 \u7684 `pages > SCAN_PAGES_MAX - 1`\uFF0CSCAN_PAGES_MAX\uFF1D8\uFF08prelude2.js\uFF09\uFF0C\u4E00\u6B21\u6700\u591A 8 \u9801\xD7500\uFF1D4000 \u5217\uFF0C\u8D85\u904E\u5C31\u505C\u4E26\u5728\u7968\u9801 notes \u660E\u8B1B\u300C\u53EA\u770B\u4E86\u6700\u65B0 4000 \u5F35\u300D\uFF08\u4E0D\u6084\u6084\u5C11\uFF09\uFF1B5000 \u8207 20000 \u5F35\u7968\u90FD\u8B80 4001 \u5217\u3002\u95DC\u9375\u5B57 \u22653 \u5B57\uFF08\u7D22\u5F15\u5DF2\u88DC\u5B8C\uFF09\u8D70 contains \u5168\u6587\u7D22\u5F15\uFF0C\u8B80\u5217\u6578\u8DDF\u547D\u4E2D\u6578\u8D70\u3001\u7968\u9801\u4E5F\u4E00\u6A23\uFF08\u7968\u9801\u4EE5\u524D\u6C92\u5E36 contains\uFF0C\u9019\u6B21\u88DC\u4E0A\uFF09\u3002\u6BCF\u65E5\u8B80\u5217\u9810\u7B97 \uFF1D 500\xD78\xD760\uFF1D240000 \u5217\uFF1B60 \u6B21\u662F\u4F30\u8A08\uFF08\u6383\u63CF\u9000\u8DEF\u53EA\u5728\u4EBA\u63DB\u6392\u5E8F\uFF0F\u6253\u77ED\u8A5E\u6642\u767C\u751F\uFF0C\u4E0D\u8F2A\u8A62\uFF09\uFF0C\u6C92\u91CF\u5230\u5BE6\u969B\u6B21\u6578\uFF1B\u7A97\u53E3\u8B80\u6BCF\u6B21 \u2264201 \u5217\uFF0C\u4E0D\u662F\u4E3B\u8981\u9810\u7B97\u3002\u8AA0\u5BE6\u908A\u754C\uFF1A\u5168\u90E8\u5C08\u6848\u4F9D\u7968\u865F\u6392\u5E8F\u73FE\u5728\u662F\u300C\u9019\u4E00\u9801\u5167\u300D\u6392\uFF08\u4E0D\u540C repo \u7684\u7968\u865F\u672C\u4F86\u5C31\u6C92\u6709\u5168\u57DF\u9806\u5E8F\uFF09\uFF0C\u6BCF\u500B repo \u5167\u9806\u5E8F\u8207\u4EE5\u524D\u4E00\u81F4\uFF1B\u66F4\u65B0\u6642\u9593\uFF0F\u72C0\u614B\u6392\u5E8F\u8207\u77ED\u8A5E\u641C\u5C0B\u5728\u7968\u6C60\u8D85\u904E 4000 \u5F35\u5F8C\u6700\u820A\u7684\u770B\u4E0D\u5230\uFF08\u8981\u5148\u6539\u6210\u7D22\u5F15\u5F0F\uFF1A\u5169\u500B\u4E2D\u6587\u5B57\u7684 bg \u958B\u95DC BG_READY\u3001\u5176\u9918\u8D70 \u22653 \u5B57\u7D22\u5F15\uFF09\u3002KBDB \u6B63\u9580\u63DB\u6210\u7814\u767C\u90E8\u5B9A\u7684\u6E38\u6A19\uFF08created_at,id\uFF09\u5F8C\uFF0C\u7A97\u53E3\u8B80\u53EA\u6539 poolWindow \u4E00\u8655" },
  { template: "ahub_label", callers: AHUB, max_limit: 500, disposition: "accepted", pages: 2, expires: "2027-03-31", remove_when: "\u5404\u79DF\u6236\u6A19\u7C64\u6458\u8981\u65D7\u6A19\u88DC\u5B8C\u5F8C\uFF0C\u522A issue_page \u7684\u9000\u56DE\u5206\u652F\u8207\u9019\u4E00\u5217", reason: "\u3010\u5DE5\u55AE H\uFF1A\u53EA\u5269\u300C\u6458\u8981\u6C92\u88DC\u5B8C\u6642\u7684\u820A\u67E5\u6CD5\u300D\u3011issue_page \u6C92\u9078 repo \u6642\u7684\u6A19\u7C64\u540D\u5B57\u6539\u8B80 ahub_label_name \u6458\u8981\uFF08\u65D7\u6A19\u5217 __ready__ \u51FA\u73FE\u5F8C\u4E00\u6B21\u6574\u5F35\u90FD\u4E0D\u8B80\uFF09\uFF1B\u65D7\u6A19\u9084\u6C92\u5BEB\uFF08\u820A\u79DF\u6236\u3001\u88DC\u5B58\u91CF\u8173\u672C scripts/backfill-label-name-876.mjs \u9084\u6C92\u8DD1\u5B8C\uFF09\u6642\u9000\u56DE\u6574\u5F35\u8B80\u5169\u9801\uFF0C\u624D\u8B80\u5F97\u5230\u820A\u6A19\u7C64\u3002\u78BA\u8A8D leo21c\uFF0F\u5404\u79DF\u6236\u90FD\u88DC\u5B8C\u65D7\u6A19\u5F8C\uFF0C\u522A\u6389 issue_page \u7684\u9000\u56DE\u5206\u652F\u8207\u9019\u4E00\u5217\u3002\u3010\u5DE5\u55AE S \u6536\u6210\u4F8B\u5916\u3011\u8B80\u78BC\u4E0A\u9650\uFF1A\u4E09\u8655\uFF08issue_page \u7B2C\u4E00\u6BB5\u8207 prep2 \u9000\u56DE\u3001issue_search \u7684 joined \u6A19\u7C64\u7BE9\u9078\uFF09\u90FD\u56FA\u5B9A\u5169\u9801\uFF08REPO_SCAN 500\uFF0Coffset 0\uFF0F500\uFF09\uFF0C\u7E3D\u91CF \u22641000 \u5217\uFF1B\u6BCF\u65E5\u8B80\u5217\u9810\u7B97 \uFF1D 500\xD72\xD7200\uFF1D200000 \u5217\uFF08\u53EA\u6709\u300C\u6C92\u9078 repo \u7684\u6A19\u7C64\u7BE9\u9078\u300D\u6216\u300C\u6458\u8981\u65D7\u6A19\u6C92\u5230\u7684\u79DF\u6236\u300D\u6703\u8B80\uFF0C\u4EBA\u6309\u624D\u8B80\u3001\u4E0D\u8F2A\u8A62\uFF09\uFF1B\u820A\u6A19\u7C64\u4E0D\u6703\u5F9E\u756B\u9762\u6D88\u5931\uFF08\u6C92\u65D7\u6A19\u7167\u8B80\u5169\u9801\uFF09", owner: T876, calls_per_day: 200 },
  // 一次性維護／對帳：scripts/backfill-label-name-876.mjs 分頁讀整張 ahub_label（實測 ≥401 列），整理進 ahub_label_name 摘要；可重跑，呼叫端名字只有這支腳本用
  { template: "ahub_label", callers: ["workflow:ahub__label_name_backfill"], max_limit: 500, disposition: "accepted", expires: "2027-03-31", remove_when: "\u5404\u79DF\u6236\u6A19\u7C64\u540D\u5B57\u6458\u8981\u65D7\u6A19\u90FD\u5BEB\u597D\u3001\u4E0D\u518D\u9700\u8981\u5C0D\u5E33\u4E4B\u5F8C\u522A\u9019\u4E00\u5217\u8207\u8173\u672C", reason: "\u4E00\u6B21\u6027\u7DAD\u8B77\u88DC\u5B58\u91CF\uFF0F\u5C0D\u5E33\uFF1A\u6574\u5F35 ahub_label \u5206\u9801\u8B80\u4E00\u904D\uFF08\u5BE6\u6E2C \u2265401 \u5217\u3001\u6BCF\u9801 500\uFF09\uFF0C\u5BEB\u6A19\u7C64\u540D\u5B57\u6458\u8981\uFF1B\u5076\u723E\u5C0D\u5E33\u624D\u8DD1", owner: T876, calls_per_day: 2 },
  { template: "ahub_node", callers: AHUB, max_limit: 100, disposition: "accepted", reason: "\u624B\u5DE5\u7D50\u69CB\u6A39\uFF08tree_get\uFF0Fmember_add\uFF0Fnode_create \u8981\u5217\u5168\u7BC0\u9EDE\u624D\u80FD\u64CB\u7E5E\u5708\u3001\u64CB\u540C\u540D\uFF09\uFF1Aleo21c \u5BE6\u6E2C 0 \u5217\uFF1B\u8B80\u53D6\u4E0A\u9650\u7531 500 \u964D\u5230 100\uFF0C\u6A39\u8D85\u904E\u6703\u6A19 table_scan_full\u3002\u5176\u9918\u6A39\u8DEF\u7531\u65E9\u5DF2\u6539\u6309 nid\uFF0F\u7D22\u5F15\u8B80", owner: T876, calls_per_day: 100 },
  // ── 債：掃描器原本漏看（同一行三元式裡帶條件那格把整張讀蓋掉）、工單 C 才翻出來的 ──────────────────────
  { template: "ahub_step_say", callers: ["workflow:ahub__assignments"], max_limit: 200, disposition: "accepted", reason: "assignments\uFF08leo \u9996\u5C4F\uFF09\u6C92\u6307\u5B9A project \u6642\u8B80\u300C\u6700\u8FD1 200 \u5217\u300D\u539F\u8A71\uFF08\u4E00\u53E5\u8A71\u4E00\u5217\uFF09\uFF1A\u5BE6\u6E2C leo21c 2026-12-30 \u6070 100 \u5217\uFF08\u504F\u79FB 100 \u7A7A\uFF09\uFF1B\u5DE5\u55AE D \u628A\u8B80\u53D6\u4E0A\u9650\u5F9E 500 \u964D\u5230 200\uFF08workflows/ahub/routes/assignments.js \u7684 prep\uFF09\uFF0C\u4E0A\u9650\u5728\u5F15\u64CE\u5F37\u5236\uFF08memberRecordIds \u4F9D limit \u5012\u8457\u8D70\u7D22\u5F15\uFF0C\u53EA\u8B80 limit \u5217\uFF0Ckbdb/src/actions/record-crud.ts:1101\u30011116\uFF09\uFF0C\u6210\u672C\u4E0D\u96A8\u7E3D\u5217\u6578\u6210\u9577\uFF1B\u8D85\u904E 200 \u6642\u6700\u820A\u7684\u6B65\u9A5F\u9000\u56DE\u7528\u6B65\u9A5F\u6A19\u984C\uFF08no_quote\uFF09\u4E26\u6A19 truncated:true\uFF08fullPage(rs[0],200)\uFF09\u3002\u8981\u9023\u539F\u8A71\u4E5F\u4E0D\u4E1F\uFF0C\u4E0B\u4E00\u6B65\u662F\u6309 project \u5404\u8B80", owner: T876, calls_per_day: 300 },
  { template: "comment", callers: ["workflow:ahub__repo_comments"], max_limit: 200, disposition: "accepted", reason: "repo_comments?recent=<\u7F72\u540D>\uFF1A\u5168\u90E8\u7559\u8A00\u300C\u6700\u65B0 200 \u7B46\u300D\u8996\u7A97\uFF08AI \u5718\u968A\u9023\u7DDA\u9801\u770B\u56DE\u8A71\u6536\u5230\u4E86\u6C92\uFF0C\u53E6\u4E00\u8B80\u5DF2\u6309\u4F5C\u8005\u7D22\u5F15\u8B80\u6700\u8FD1 100 \u5247\uFF09\uFF1B\u7559\u8A00\u8868\u5BE6\u6E2C \u22652002 \u5217\u4E14\u6BCF\u5247\u7559\u8A00\u90FD\u9577\u4E00\u5217\uFF0C\u6240\u4EE5\u8B80\u7684\u662F\u8996\u7A97\u4E0D\u662F\u6574\u5F35\uFF1A\u4E0A\u9650 200 \u5728\u5F15\u64CE\u5F37\u5236\uFF08memberRecordIds \u5012\u8457\u8D70 created \u7D22\u5F15\u53EA\u8B80 limit \u5217\uFF0Ckbdb/src/actions/record-crud.ts:1101\u30011116\uFF09\uFF0C\u6210\u672C\u4E0D\u96A8\u7559\u8A00\u7E3D\u6578\u6210\u9577\uFF1B\u4EE3\u50F9\u662F 200 \u7B46\u4EE5\u5916\u7684\u820A\u7559\u8A00\u9019\u689D\u770B\u4E0D\u5230\uFF08\u8A72\u9801\u53EA\u8981\u300C\u6700\u8FD1\u300D\uFF0C\u672C\u4F86\u5C31\u662F\u8996\u7A97\uFF09\uFF1B\u4F30\u6BCF\u65E5 200 \u6B21\uFF08\u9023\u7DDA\u9801\u4EBA\u6309\u624D\u8B80\u3001\u4E0D\u8F2A\u8A62\uFF09", owner: T876, calls_per_day: 200 },
  // ── 債：非 AHub 的呼叫端 ───────────────────────────────────────────────────────────
  { template: "note", max_limit: 500, disposition: "fix", reason: "\u7B46\u8A18\u6CB3\u9053\u4ECD\u6574\u5F35\u8B80\uFF08max_limit 500\uFF09\u3002\u689D\u4EF6\u8B80\u7248\uFF08top \u6B04\u4F4D\uFF0C\u7B46\u8A18 1.12.2\uFF09\u5DF2\u9000\u56DE 1.12.1\uFF0C\u56E0\u70BA\u820A\u7B46\u8A18\u88DC\u6B04\u524D\u6703\u5F9E\u6CB3\u9053\u6D88\u5931\uFF08leo \u7C3D\u6838 inkstone/Arcrun#894 \u7B2C 3 \u5247\uFF09\uFF1B\u88DC\u6B04\u8173\u672C scripts/backfill-notes-top-876.mjs \u4FDD\u7559\uFF0C\u5168\u90E8\u79DF\u6236\u88DC\u5B8C\u5F8C\u518D\u91CD\u65B0\u5957\u7528\u689D\u4EF6\u8B80", owner: T876 },
  { template: "triplet", max_limit: 500, disposition: "accepted", reason: "\u66F8\u5EAB\u7E3D\u5716\u8981\u7684\u5C31\u662F\u300C\u5168\u79DF\u6236\u6700\u591A 500 \u689D\u908A\u300D\uFF0C\u6C92\u6709\u53EF\u4E0B\u7684\u689D\u4EF6\uFF1B\u5DF2\u6539\u6210\u53EA\u8B80\u56DB\u683C\uFF08subject\uFF0Fpredicate\uFF0Fobject\uFF0Fstatus\uFF09\u4E26\u5E36 max_age=60\uFF08\u6B63\u9580\u5FEB\u53D6\uFF0C\u6C92\u8B8A\u5C31\u4E0D\u554F D1\uFF0C\u672C isolate \u5BEB\u5165 triplet \u7576\u5834\u5931\u6548\uFF1B?fresh=1 \u7E5E\u904E\uFF09\uFF0C\u6A21\u7CCA\u627E\u7BC0\u9EDE\u540C\u6A23\u53EA\u8B80\u4E09\u683C\uFF0B\u5FEB\u53D6\uFF08inkstone/Arcrun#880 leo \u88C1\u793A\uFF1A\u665A\u4E00\u500B\u7A97\u671F\u770B\u5230\u65B0\u4E09\u5143\u7D44\u53EF\u63A5\u53D7\uFF09", owner: T876, calls_per_day: 400 },
  { template: "imbot_conv", max_limit: 100, disposition: "accepted", calls_per_day: 300, expires: "2027-02-28", remove_when: "scripts/backfill-imbot-last-day-876.mjs \u88DC\u5B8C imbot_conv.last_day \u4E26\u78BA\u8A8D\u5F8C\uFF0Cgit revert 07328fa9 \u91CD\u65B0\u5957\u4E0A\u6309 last_day \u9010\u65E5\u8B80\u7684\u7248\u672C\uFF0C\u522A\u9019\u4E00\u5217", reason: "\u3010\u5DE5\u55AE T \u767B\u8A18\u4E0A\u9650\u3011imbot \u63A5\u624B\u9801 threads \u7684\u55AE\u4E00 multi-read \u7BC0\u9EDE\u8B80 imbot_conv \u6700\u591A 100 \u5217\uFF08URL \u5E36 limit=100\uFF0C\u5F15\u64CE\u5F37\u5236\uFF09\uFF1B\u6309 last_day \u9010\u65E5\u8B80\u7684\u7248\u672C\uFF08629cf099\uFF09\u5DF2\u56E0\u88DC\u6B04\u6C92\u88DC\u5B8C\u6703\u8B93\u820A\u5C0D\u8A71\u4E32\u6D88\u5931\u800C\u9000\u56DE\uFF0807328fa9\uFF09\uFF0C\u9019\u500B\u55AE\u5B50\u6C92\u6709\u7B2C\u4E8C\u6BB5\u53EF\u505A\u300C\u6A19\u8A18\u6C92\u5230\u624D\u9000\u56DE\u820A\u8B80\u6CD5\u300D\uFF0C\u6240\u4EE5\u5148\u767B\u8A18\u6709\u4E0A\u9650\u7684\u4F8B\u5916\uFF1A\u6BCF\u6B21\u6700\u591A 100 \u5217\u3001\u6BCF\u5929\u7D04 300 \u6B21\uFF08\u63A5\u624B\u9801\u958B\u555F\uFF0B\u5237\u65B0\u7684\u4F30\u8A08\uFF09\uFF1D\u6BCF\u5929\u6700\u591A\u7D04 3 \u842C\u5217\uFF0C\u8868\u672C\u8EAB\u4E5F\u53EA\u6709\u6D3B\u8E8D\u5C0D\u8A71\u4E32\u90A3\u9EBC\u591A\u5217", owner: T876 }
];
function fullReadMode(env) {
  return String(env.KBDB_FULL_READ_MODE ?? "").toLowerCase() === "enforce" ? "enforce" : "log";
}
var PROXY_CALLER_PREFIX = "cypher-kbdb-proxy/";
function callerMatches(caller, want) {
  const c = caller.startsWith(PROXY_CALLER_PREFIX) ? caller.slice(PROXY_CALLER_PREFIX.length) : caller;
  return c.startsWith(want);
}
function matchException(template, limit, caller) {
  for (const e of FULL_READ_EXCEPTIONS) {
    if (e.template !== template) continue;
    if (limit > e.max_limit) continue;
    if (e.callers && !e.callers.some((c) => callerMatches(caller, c))) continue;
    return e;
  }
  return null;
}
function judgeFullRead(template, hasCondition, limit, caller, offset = 0) {
  if (hasCondition || offset + limit <= FULL_READ_PEEK) return { full: false, allowed: true, exception: null };
  const exception = matchException(template, limit, caller);
  return { full: true, allowed: exception !== null, exception };
}
var FullReadForbiddenError = class extends Error {
  body;
  constructor(o) {
    const fix = `\u5E36 field\uFF0Bvalue \u53EA\u8B80\u8981\u7684\u90A3\u5E7E\u7B46\uFF08\u8D70\u7D22\u5F15\uFF09\uFF0C\u6216 limit\u2264${FULL_READ_PEEK} \u770B\u4E00\u773C\uFF1B\u771F\u7684\u8981\u6574\u5F35\u8B80\u5C31\u5728 kbdb/src/lib/full-read-policy.ts \u767B\u8A18\u4F8B\u5916\uFF08\u7406\u7531\u3001\u5217\u6578\u4E0A\u9650\u3001\u6BCF\u5929\u5E7E\u6B21\uFF09`;
    super(`full read of "${o.template}" (no field/value, limit ${o.limit}) is not allowed. ${fix}`);
    this.name = "FullReadForbiddenError";
    this.body = { success: false, error: this.message, code: "full_read_forbidden", what: "by-template without field/value", template: o.template, limit: o.limit, peek_limit: FULL_READ_PEEK, caller: o.caller, fix };
  }
};
var hits = /* @__PURE__ */ new Map();
var HIT_MAX = 200;
function listFullReadHits() {
  return [...hits.values()].sort((a, b) => b.hits - a.hits);
}
function guardFullRead(env, o) {
  const caller = String(env.__kbdbFront?.caller ?? "unknown");
  const j = judgeFullRead(o.template, o.hasCondition, o.limit, caller, o.offset ?? 0);
  if (!j.full) return;
  const key = `${o.template}${caller}`;
  let h = hits.get(key);
  if (!h && hits.size >= HIT_MAX) {
    if (!j.allowed && fullReadMode(env) === "enforce") throw new FullReadForbiddenError({ template: o.template, limit: o.limit, caller });
    return;
  }
  if (!h) {
    h = { template: o.template, caller, limit: o.limit, hits: 0, allowed: j.allowed, disposition: j.exception?.disposition ?? "unregistered" };
    hits.set(key, h);
    try {
      console.warn(`[kbdb full-read] ${JSON.stringify({ template: o.template, limit: o.limit, caller, registered: j.exception?.disposition ?? false })}`);
    } catch {
    }
  }
  h.hits++;
  h.limit = Math.max(h.limit, o.limit);
  if (!j.allowed && fullReadMode(env) === "enforce") throw new FullReadForbiddenError({ template: o.template, limit: o.limit, caller });
}

// kbdb/src/lib/read-cache.ts
var READ_CACHE_MAX_AGE_S = 120;
var MAX_ENTRIES = 6;
var MAX_TOTAL_BYTES = 12 * 1024 * 1024;
var MAX_ENTRY_BYTES = 6 * 1024 * 1024;
var store = /* @__PURE__ */ new Map();
var totalBytes = 0;
function readCacheKey(url) {
  const u = new URL(url);
  u.searchParams.delete("max_age");
  u.searchParams.sort();
  return `${u.pathname}?${u.searchParams.toString()}`;
}
function readCacheGet(key, maxAgeS, now = Date.now()) {
  const e = store.get(key);
  if (!e) return null;
  const ageMs = now - e.at;
  if (ageMs > maxAgeS * 1e3) return null;
  return { body: e.body, ageS: Math.floor(ageMs / 1e3) };
}
function readCachePut(key, body, bytes, now = Date.now()) {
  if (bytes > MAX_ENTRY_BYTES) return;
  const old = store.get(key);
  if (old) {
    totalBytes -= old.bytes;
    store.delete(key);
  }
  store.set(key, { at: now, body, bytes });
  totalBytes += bytes;
  while (store.size > MAX_ENTRIES || totalBytes > MAX_TOTAL_BYTES) {
    const first = store.keys().next();
    if (first.done) break;
    totalBytes -= store.get(first.value).bytes;
    store.delete(first.value);
  }
}
function readCacheInvalidateTemplate(template) {
  const needle = `/by-template/${template}?`;
  for (const [k, e] of [...store]) {
    if (k.includes(needle)) {
      totalBytes -= e.bytes;
      store.delete(k);
    }
  }
}

// kbdb/src/routes/records.ts
init_transient_error();
var recordRoutes = new Hono2();
async function templateMissing(c, template, emptyBody) {
  const info = await templateMissingInfo(dbOf(c.env), template);
  if (c.req.query("strict") === "1" || c.req.query("strict") === "true") {
    return c.json({ success: false, error: info.hint, ...info }, 404);
  }
  return c.json({ success: true, ...emptyBody, ...info });
}
var isStringMap = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
recordRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.template || !body.values && !body.entry_ids) {
    return c.json({ success: false, error: "template and values (or entry_ids) required" }, 400);
  }
  if (body.values !== void 0 && !isStringMap(body.values)) {
    return c.json({ success: false, error: "values must be an object of {slot: string}" }, 400);
  }
  if (body.entry_ids !== void 0 && !isStringMap(body.entry_ids)) {
    return c.json({ success: false, error: "entry_ids must be an object of {slot: entry_id}" }, 400);
  }
  if (!isSystemAssetOwner(body.owner_id)) {
    const budget = await entryWriteBudgetNow(c.env, dbOf(c.env));
    if (budget.remaining <= 0) {
      return c.json(writeBudgetExhaustedBody(budget), 429);
    }
  }
  releaseDailyWriteBrakeIfSystemOwner(c.env, body.owner_id);
  if (body.parent_id !== void 0 && body.parent_id !== null && body.parent_id !== "" && (typeof body.parent_id !== "string" || body.parent_id.length > 256)) {
    return c.json({ success: false, error: "parent_id must be a string (at most 256 chars), empty or null = not placed" }, 400);
  }
  try {
    const tally = { rowsWritten: 0 };
    const rec = await createRecord(withWriteTally(dbOf(c.env), tally), body);
    if (typeof body.template === "string") readCacheInvalidateTemplate(body.template);
    if (!isSystemAssetOwner(body.owner_id)) {
      const booked = addEntryWriteUsage(dbOf(c.env), tally.rowsWritten).catch(() => void 0);
      let ctx;
      try {
        ctx = c.executionCtx;
      } catch {
        ctx = void 0;
      }
      if (ctx) ctx.waitUntil(booked);
      else await booked;
    }
    return c.json({ success: true, record: rec });
  } catch (e) {
    if (e instanceof RecordExistsError) {
      if (body.return_existing === true && body.create_only === true) {
        const [tpl, cur] = await Promise.all([getTemplate(dbOf(c.env), String(body.template)), getRecord(dbOf(c.env), e.recordId)]);
        if (tpl && cur && cur.template_id === tpl.id && (cur.owner_id ?? null) === (typeof body.owner_id === "string" && body.owner_id ? body.owner_id : null)) {
          return c.json({ success: true, record: cur, duplicate: true });
        }
      }
      return c.json({ success: false, error: e.message, code: "record_exists", record_id: e.recordId }, 409);
    }
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
recordRoutes.post("/batch-write", async (c) => {
  const body = await c.req.json().catch(() => null);
  const bad = validateBatchOps(body?.ops);
  if (bad) return c.json({ success: false, ok: false, error: bad }, 400);
  const ops = body.ops;
  const ownerId = typeof body.owner_id === "string" && body.owner_id ? body.owner_id : null;
  const expectedOwner = c.req.query("owner_id") || void 0;
  if (expectedOwner !== void 0 && ownerId !== expectedOwner) return c.json({ success: false, ok: false, error: "owner scope mismatch" }, 400);
  const hasPost = ops.some((o) => o.op === "post" || o.op === "node");
  if (hasPost && !isSystemAssetOwner(ownerId)) {
    const budget = await entryWriteBudgetNow(c.env, dbOf(c.env));
    if (budget.remaining <= 0) return c.json(writeBudgetExhaustedBody(budget), 429);
  }
  const tally = { rowsWritten: 0 };
  const outcome = await applyRecordBatch(withWriteTally(dbOf(c.env), tally), ops, {
    ownerId,
    expectedOwner,
    onOwner: (o) => releaseDailyWriteBrakeIfSystemOwner(c.env, o)
  });
  if (!outcome.ok) {
    return c.json({ success: false, ok: false, atomic: true, committed: false, failed_index: outcome.failed_index, error: outcome.error, results: outcome.results }, 422);
  }
  for (const o of ops) {
    const t = o.template;
    if (o.op === "post" && typeof t === "string") readCacheInvalidateTemplate(t);
  }
  if (hasPost && !isSystemAssetOwner(ownerId)) {
    const booked = addEntryWriteUsage(dbOf(c.env), tally.rowsWritten).catch(() => void 0);
    let ctx;
    try {
      ctx = c.executionCtx;
    } catch {
      ctx = void 0;
    }
    if (ctx) ctx.waitUntil(booked);
    else await booked;
  }
  return c.json({ success: true, ok: true, atomic: true, count: outcome.results.length, results: outcome.results });
});
recordRoutes.post("/batch-get", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !Array.isArray(body.ids) || !body.ids.every((x) => typeof x === "string")) {
    return c.json({ success: false, error: "ids must be an array of record_id strings" }, 400);
  }
  if (body.ids.length > 200) return c.json({ success: false, error: "ids at most 200 per request" }, 400);
  const wantFields = Array.isArray(body.fields) && body.fields.length > 0 && body.fields.length <= 50 && body.fields.every((x) => typeof x === "string" && x && x.length <= 64) ? body.fields : null;
  const ownerId = typeof body.owner_id === "string" && body.owner_id ? body.owner_id : null;
  if (wantFields && ownerId && typeof body.template === "string" && body.template) {
    const tpl = await getTemplate(dbOf(c.env), body.template);
    if (tpl) {
      const ids = [...new Set(body.ids)];
      const projected = (await hydrateRecordValues(dbOf(c.env), tpl.id, ids, wantFields)).filter((r) => r.owner_id === ownerId);
      const have = new Set(projected.map((r) => r.record_id));
      return c.json({ success: true, records: projected, missing: ids.filter((id) => !have.has(id)), count: projected.length });
    }
  }
  const records = await getRecords(dbOf(c.env), body.ids, typeof body.owner_id === "string" && body.owner_id ? body.owner_id : null);
  if (Array.isArray(body.follow) && body.follow.length > 0 && body.follow.length <= 8 && ownerId === null) {
    const extra = [];
    for (const f of body.follow) {
      if (typeof f?.from !== "string" || typeof f?.slot !== "string" || typeof f?.prefix !== "string") continue;
      const v = records.find((r) => r.record_id === f.from)?.values?.[f.slot];
      if (typeof v === "string" && v) extra.push(`${f.prefix}${v}`);
    }
    const have = new Set(records.map((r) => r.record_id));
    const want = [...new Set(extra)].filter((id) => !have.has(id));
    if (want.length > 0) records.push(...await getRecords(dbOf(c.env), want, null));
  }
  const got = new Set(records.map((r) => r.record_id));
  const missing = [...new Set(body.ids)].filter((id) => !got.has(id));
  return c.json({ success: true, records, missing, count: records.length });
});
var MULTI_READ_MAX = 150;
var BY_TEMPLATE_MAX_FIELDS = 200;
var MULTI_READ_PATH = /^\/[^/?#\s]+(\?[^#\s]*)?$/;
recordRoutes.post("/multi-read", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !Array.isArray(body.reads) || typeof body.owner_id !== "string" || !body.owner_id) {
    return c.json({ success: false, error: "reads[] and owner_id required" }, 400);
  }
  const reads = body.reads;
  if (reads.length > MULTI_READ_MAX) {
    return c.json(limitExceeded({ what: "multi-read reads", limit: MULTI_READ_MAX, got: reads.length, fix: `split into batches of at most ${MULTI_READ_MAX} reads` }), 422);
  }
  const urls = [];
  for (let i = 0; i < reads.length; i++) {
    const p = reads[i]?.path;
    if (typeof p === "string" && MULTI_READ_PATH.test(p) && isTreeReadPath(p)) {
      const badTree = checkTreeRead(p);
      if (badTree) return c.json({ success: false, error: `reads[${i}].path\uFF1A${badTree}` }, 400);
      urls.push(p);
      continue;
    }
    if (typeof p !== "string" || !MULTI_READ_PATH.test(p)) {
      return c.json({ success: false, error: `reads[${i}].path must look like "/<template>?field=&value=&limit="` }, 400);
    }
    const u = new URL(`http://kbdb.local/by-template${p}`);
    u.searchParams.set("owner_id", body.owner_id);
    const readLimit = boundedInt(u.searchParams.get("limit") ?? void 0, { what: `reads[${i}] by-template limit`, fallback: 100, min: 1, max: 500, fix: "use limit<=500 and page with offset" });
    checkChildrenExpandEarly((k) => u.searchParams.get(k) ?? void 0, readLimit);
    if (u.searchParams.has("cursor") && readLimit > CURSOR_BATCH_MAX) {
      throw new LimitExceededError({ what: `reads[${i}] by-template cursor batch limit`, limit: CURSOR_BATCH_MAX, got: readLimit, fix: `cursor \u4E00\u6279\u6700\u591A ${CURSOR_BATCH_MAX} \u7B46\uFF1Alimit\u2264${CURSOR_BATCH_MAX}\uFF0C\u7528 next_cursor \u63A5\u8457\u8B80` });
    }
    const nFields = (u.searchParams.get("fields") ?? "").split(",").filter((x) => x.trim() && x.trim().length <= 64).length;
    if (nFields > BY_TEMPLATE_MAX_FIELDS) throw new LimitExceededError({ what: `reads[${i}] by-template fields`, limit: BY_TEMPLATE_MAX_FIELDS, got: nFields, fix: `ask for at most ${BY_TEMPLATE_MAX_FIELDS} fields` });
    guardFullRead(c.env, {
      template: decodeURIComponent(u.pathname.replace(/^\/by-template\//, "")),
      hasCondition: !!(u.searchParams.get("field") && u.searchParams.get("value")),
      limit: boundedInt(u.searchParams.get("limit") ?? void 0, { what: `reads[${i}] by-template limit`, fallback: 100, min: 1, max: 500, fix: "use limit<=500 and page with offset" }),
      offset: intParam(u.searchParams.get("offset") ?? void 0, 0, 0, Number.MAX_SAFE_INTEGER)
    });
    urls.push(`${u.pathname}${u.search}`);
  }
  if (urls.length === 0) return c.json({ success: true, count: 0, results: [], round_trips: 0 });
  const port = coalescingPort(dbOf(c.env));
  const env2 = { ...c.env, __kbdbDb: port, __kbdbFullReadChecked: true };
  const results = await Promise.all(urls.map(async (url) => {
    if (isTreeReadPath(url)) {
      try {
        return await runTreeRead(dbOf(c.env), url, body.owner_id);
      } catch (e) {
        if (isTransientD1Error(e)) throw e;
        return { success: false, status: 500, error: e instanceof Error ? e.message : String(e) };
      }
    }
    try {
      const res = await recordRoutes.request(url, { method: "GET" }, env2);
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
      }
      if (res.ok && parsed !== null && typeof parsed === "object") return parsed;
      const msg = parsed && typeof parsed === "object" && "error" in parsed ? String(parsed.error) : text.slice(0, 200);
      return { success: false, status: res.status, error: msg };
    } catch (e) {
      return { success: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
  }));
  if (port.transientFailure) throw port.transientFailure;
  return c.json({ success: true, count: results.length, results, round_trips: port.roundTrips, statements: port.statements });
});
recordRoutes.get("/triplet-stats", async (c) => {
  const owner = c.req.query("owner_id") || void 0;
  const counts = owner ? await storedTripletCountsByLibrary(dbOf(c.env), owner) : await tripletCountsByLibrary(dbOf(c.env), void 0);
  const stats = [...counts.entries()].map(([library, triplet_count]) => ({ library, triplet_count })).sort((a, b) => a.library.localeCompare(b.library));
  return c.json({ success: true, stats });
});
var intParam = (raw2, fallback, min, max) => {
  const n2 = Number(raw2);
  if (raw2 === void 0 || raw2 === "" || !Number.isFinite(n2)) return fallback;
  const v = Math.floor(n2);
  return v < min ? fallback : Math.min(v, max);
};
async function withChildren(c, records) {
  const spec = c.req.query("children");
  if (!spec) return {};
  const m = /^([A-Za-z0-9_.-]{1,64}):([A-Za-z0-9_.-]{1,64})$/.exec(spec);
  if (!m) throw new LimitExceededError({ what: "by-template children", limit: 0, got: 0, fix: "children=<template>:<slot>" });
  const capRaw = c.req.query("children_cap");
  const cap = capRaw === void 0 || capRaw === "" ? defaultChildrenCap(records.length) : boundedInt(capRaw, { what: "by-template children_cap", fallback: defaultChildrenCap(records.length), min: 1, max: 500, fix: "use children_cap<=500" });
  if (records.length * cap > CHILDREN_EXPAND_MAX) checkChildrenExpandSize(records.length, cap);
  const r = await childrenByParent(dbOf(c.env), m[1], m[2], records.map((x) => x.record_id), c.req.query("owner_id") || void 0, cap);
  const perPageFull = Math.floor(CHILDREN_EXPAND_MAX / CHILDREN_CAP_DEFAULT);
  const notice = r.capped.length > 0 ? `\u9019\u4E00\u9801 ${records.length} \u7B46\u88E1\u6709 ${r.capped.length} \u7B46\u7684\u5B50 record\uFF08${m[1]}\uFF09\u591A\u904E\u6BCF\u7B46 ${cap} \u5247\u7684\u4E0A\u9650\uFF0C\u53EA\u5E36\u4E86 ${cap} \u5247\uFF08\u6C92\u660E\u8B1B children_cap \u6642\uFF0C\u4E0A\u9650\uFF1Dmin(${CHILDREN_CAP_DEFAULT}, ${CHILDREN_EXPAND_MAX}\xF7\u9019\u9801\u7B46\u6578)\uFF09\u3002\u8981\u62FF\u5230\u5168\u90E8\uFF1A\u5C0D children_capped \u88E1\u7684\u6BCF\u500B id \u55AE\u7368\u8B80\uFF08by-template/${m[1]}?field=${m[2]}&value=<\u90A3\u500B id>&limit=500\uFF09\uFF0C\u6216\u628A limit \u964D\u5230 ${perPageFull} \u4EE5\u4E0B\uFF08\u6BCF\u7B46\u53EF\u5E36 ${CHILDREN_CAP_DEFAULT} \u5247\uFF09\u3002\u8D85\u904E 500 \u5247\u7684\u9577\u4E32\uFF1A\u540C\u4E00\u500B\u8B80\u6CD5\u52A0 &cursor=\uFF08\u7B2C\u4E00\u6279 cursor \u7D66\u7A7A\u5B57\u4E32\u3001limit\u2264${CURSOR_BATCH_MAX}\uFF09\uFF0C\u7167\u56DE\u61C9\u7684 next_cursor \u4E00\u6279\u4E00\u6279\u8B80\u5230 has_more=false\u3002` : void 0;
  return { children: r.children, children_indexed: r.indexed, children_capped: r.capped, ...notice ? { children_notice: notice, children_cap: cap } : {} };
}
function checkChildrenExpandSize(pageSize, cap) {
  throw new LimitExceededError({
    what: "by-template children expand (limit \xD7 children_cap)",
    limit: CHILDREN_EXPAND_MAX,
    got: pageSize * cap,
    fix: `\u4E00\u6B21\u6700\u591A\u5C55\u958B ${CHILDREN_EXPAND_MAX} \u7B46\u5B50 record\uFF08limit \xD7 children_cap\uFF09\uFF1A\u964D limit \u6216 children_cap\uFF08\u756B\u9762\u9001 limit=30\u3001children_cap \u9810\u8A2D 100\uFF09\uFF0C\u6216\u7528 field\uFF0Bvalue \u9010\u7B46\u8B80\u67D0\u5247\u7684\u5B50 record`
  });
}
function checkChildrenExpandEarly(q, limit) {
  if (!q("children")) return;
  const raw2 = q("children_cap");
  if (raw2 === void 0 || raw2 === "") return;
  const cap = boundedInt(raw2, { what: "by-template children_cap", fallback: CHILDREN_CAP_FALLBACK, min: 1, max: 500, fix: "use children_cap<=500" });
  if (limit * cap > CHILDREN_EXPAND_MAX) checkChildrenExpandSize(limit, cap);
}
var CHILDREN_CAP_FALLBACK = 100;
var byTemplateRead = async (c) => {
  const limit = boundedInt(c.req.query("limit"), { what: "by-template limit", fallback: 100, min: 1, max: 500, fix: "use limit<=500 and page with offset" });
  const offset = intParam(c.req.query("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
  const exactTotal = c.req.query("total") === "exact";
  const field = c.req.query("field");
  const value = c.req.query("value");
  const slots = (c.req.query("fields") ?? "").split(",").map((x) => x.trim()).filter((x) => x && x.length <= 64);
  if (slots.length > BY_TEMPLATE_MAX_FIELDS) {
    throw new LimitExceededError({ what: "by-template fields", limit: BY_TEMPLATE_MAX_FIELDS, got: slots.length, fix: `ask for at most ${BY_TEMPLATE_MAX_FIELDS} fields, or omit fields to get whole records` });
  }
  if (field && !value || !field && value) {
    return c.json({ success: false, error: "field and value must be given together" }, 400);
  }
  checkChildrenExpandEarly((k) => c.req.query(k), limit);
  if (c.req.query("cursor") !== void 0 && limit > CURSOR_BATCH_MAX) {
    throw new LimitExceededError({ what: "by-template cursor batch limit", limit: CURSOR_BATCH_MAX, got: limit, fix: `cursor \u4E00\u6279\u6700\u591A ${CURSOR_BATCH_MAX} \u7B46\uFF08\u756B\u9762\u9001 30\uFF09\uFF1Alimit\u2264${CURSOR_BATCH_MAX}\uFF0C\u7528\u56DE\u61C9\u7684 next_cursor \u63A5\u8457\u8B80\u4E0B\u4E00\u6279\uFF1B\u4E0D\u8981\u7528\u5927 limit \u4E00\u6B21\u6488\u5B8C` });
  }
  if (!c.env.__kbdbFullReadChecked) guardFullRead(c.env, { template: c.req.param("template"), hasCondition: !!(field && value) || !!c.req.query("distinct") || c.req.query("cursor") !== void 0, limit, offset });
  const containsQ = c.req.query("contains");
  let containsNote = {};
  if (containsQ) {
    const inFields = (c.req.query("contains_in") ?? "title,body").split(",").map((x) => x.trim()).filter((x) => x && x.length <= 64);
    const hit = await recordsByContainsPage(
      dbOf(c.env),
      c.req.param("template"),
      containsQ,
      inFields,
      c.req.query("owner_id") || void 0,
      field && value ? { field, value } : null,
      limit,
      offset,
      slots
    );
    if (hit.applied) return c.json({ success: true, records: hit.records, count: hit.records.length, limit, offset, total: hit.total, total_exact: true, contains: "applied", contains_hits: hit.hits });
    if (c.req.query("contains_must") === "1") return c.json({ success: false, error: "contains_unavailable", contains_reason: hit.reason }, 409);
    containsNote = { contains: "skipped", contains_reason: hit.reason };
  }
  const distinct = c.req.query("distinct");
  if (distinct) {
    if (field || value) return c.json({ success: false, error: "distinct \u4E0D\u80FD\u548C field\uFF0Fvalue \u4F75\u7528" }, 400);
    const cap = boundedInt(c.req.query("cap"), { what: "by-template distinct cap", fallback: 300, min: 1, max: DISTINCT_CAP_MAX, fix: `distinct \u6BCF\u500B\u503C\u6700\u591A\u6578\u5230 cap\u2264${DISTINCT_CAP_MAX}\uFF1B\u8981\u770B\u66F4\u591A\u7528 field\uFF0Bvalue\uFF0Blimit \u5206\u6279\u8B80` });
    const maxValues = boundedInt(c.req.query("values_cap"), { what: "by-template values_cap", fallback: 200, min: 1, max: 500, fix: "use values_cap<=500" });
    const r = await distinctByField(dbOf(c.env), c.req.param("template"), distinct, c.req.query("owner_id") || void 0, cap, maxValues, (c.req.query("prefix") ?? "").slice(0, 64));
    if (!r) return templateMissing(c, c.req.param("template"), { values: [], truncated: false, indexed: false });
    return c.json({ success: true, field: distinct, values: r.values, truncated: r.truncated, cap, values_cap: maxValues, indexed: r.indexed });
  }
  if (field && value && c.req.query("count_only") === "1") {
    const cap = boundedInt(c.req.query("cap"), { what: "by-template cap", fallback: 300, min: 1, max: 1e3, fix: "use cap<=1000" });
    const r = await countByFieldValue(dbOf(c.env), c.req.param("template"), field, value, c.req.query("owner_id") || void 0, cap);
    if (!r) return templateMissing(c, c.req.param("template"), { count: 0, capped: false, indexed: false });
    return c.json({ success: true, count: r.count, capped: r.capped, cap, indexed: r.indexed });
  }
  const cursorQ = c.req.query("cursor");
  const cursorRaw = cursorQ !== void 0 && /^\{\{[^{}]{1,80}\}\}$/.test(cursorQ.trim()) ? "" : cursorQ;
  if (cursorRaw !== void 0) {
    if (c.req.query("offset") !== void 0) return c.json({ success: false, error: "cursor_unsupported", message: "cursor \u4E0D\u80FD\u548C offset \u4F75\u7528" }, 400);
    if (cursorRaw.length > 200) return c.json({ success: false, error: "bad_cursor", message: "\u6E38\u6A19\u683C\u5F0F\u4E0D\u5C0D\u6216\u5DF2\u5931\u6548\uFF0C\u8ACB\u5F9E\u7B2C\u4E00\u6279\u91CD\u8B80" }, 400);
    if (field && value) {
      try {
        const pg = await recordsByFieldValueCursor(dbOf(c.env), c.req.param("template"), field, value, c.req.query("owner_id") || void 0, limit, cursorRaw || null, slots);
        if (!pg) return templateMissing(c, c.req.param("template"), { records: [], count: 0, limit, next_cursor: null, has_more: false });
        if ("unsupported" in pg) return c.json({ success: false, error: "cursor_needs_index", reason: pg.unsupported, message: "\u9019\u500B\u6B04\u4F4D\u9084\u6C92\u958B\u6B04\u4F4D\u503C\u7D22\u5F15\uFF08\u6216\u9019\u5F35 template \u662F\u4E00\u5361\u4E00\u5217\uFF09\uFF0C\u4E0D\u80FD\u7528 cursor \u5206\u6279\u8B80\uFF1B\u4E0D\u5E36 cursor \u7528 limit\u2264500 \u8B80\u6700\u65B0\u4E00\u6279\u3002" }, 409);
        return c.json({ success: true, records: pg.records, count: pg.records.length, limit, next_cursor: pg.next_cursor, has_more: pg.has_more, ...await withChildren(c, pg.records) });
      } catch (e) {
        if (e instanceof CursorError) return c.json({ success: false, error: "bad_cursor", message: "\u6E38\u6A19\u683C\u5F0F\u4E0D\u5C0D\u6216\u5DF2\u5931\u6548\uFF0C\u8ACB\u5F9E\u7B2C\u4E00\u6279\u91CD\u8B80" }, 400);
        throw e;
      }
    }
    if (field || value) return c.json({ success: false, error: "cursor_unsupported", message: "field \u8207 value \u8981\u4E00\u8D77\u7D66" }, 400);
    try {
      const pg = await searchByTemplateCursor(dbOf(c.env), c.req.param("template"), c.req.query("owner_id") || void 0, limit, cursorRaw || null, slots);
      if (pg.templateExists === false) return templateMissing(c, c.req.param("template"), { records: [], count: 0, limit, next_cursor: null, has_more: false });
      return c.json({ success: true, records: pg.records, count: pg.records.length, limit, next_cursor: pg.next_cursor, has_more: pg.has_more, ...await withChildren(c, pg.records) });
    } catch (e) {
      if (e instanceof CursorError) return c.json({ success: false, error: "bad_cursor", message: "\u6E38\u6A19\u683C\u5F0F\u4E0D\u5C0D\u6216\u5DF2\u5931\u6548\uFF0C\u8ACB\u5F9E\u7B2C\u4E00\u6279\u91CD\u8B80" }, 400);
      throw e;
    }
  }
  if (field && value) {
    const filtered = await recordsByFieldValuePage(
      dbOf(c.env),
      c.req.param("template"),
      field,
      value,
      c.req.query("owner_id") || void 0,
      limit,
      offset,
      exactTotal,
      slots
    );
    if (!filtered) return templateMissing(c, c.req.param("template"), { records: [], count: 0, limit, offset, total: 0, total_exact: true });
    const { records: records2, total: total2, totalExact: totalExact2 } = filtered;
    return c.json({ success: true, records: records2, count: records2.length, limit, offset, total: total2, total_exact: totalExact2, ...containsNote, ...await withChildren(c, records2) });
  }
  const { records, total, totalExact, templateExists } = await searchByTemplatePage(
    dbOf(c.env),
    c.req.param("template"),
    c.req.query("owner_id") || void 0,
    limit,
    offset,
    exactTotal,
    slots
  );
  if (templateExists === false) return templateMissing(c, c.req.param("template"), { records: [], count: 0, limit, offset, total: 0, total_exact: true });
  return c.json({ success: true, records, count: records.length, limit, offset, total, total_exact: totalExact, ...containsNote, ...await withChildren(c, records) });
};
recordRoutes.get("/by-template/:template", async (c) => {
  const maxAge = boundedInt(c.req.query("max_age"), { what: "by-template max_age", fallback: 0, min: 1, max: READ_CACHE_MAX_AGE_S, fix: `use max_age<=${READ_CACHE_MAX_AGE_S} seconds, or omit it to always read fresh` });
  if (!maxAge) return byTemplateRead(c);
  const key = readCacheKey(c.req.url);
  const hit = readCacheGet(key, maxAge);
  if (hit) return c.json({ ...hit.body, cached: true, cache_age_s: hit.ageS });
  const res = await byTemplateRead(c);
  if (res.status === 200) {
    const text = await res.clone().text();
    try {
      readCachePut(key, JSON.parse(text), text.length);
    } catch {
    }
  }
  return res;
});
recordRoutes.get("/by-source/:template", async (c) => {
  const field = c.req.query("field");
  const value = c.req.query("value");
  if (!field || !value) return c.json({ success: false, error: "field and value required" }, 400);
  const limit = boundedInt(c.req.query("limit"), { what: "by-source limit", fallback: 1e3, min: 1, max: 1e3, fix: "use limit<=1000 and page with offset" });
  const offset = intParam(c.req.query("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
  const tpl = await getTemplate(dbOf(c.env), c.req.param("template"));
  if (!tpl) return templateMissing(c, c.req.param("template"), { record_ids: [], count: 0, total: 0, limit, offset });
  const candidates = await recordIdsByFieldValueForSource(dbOf(c.env), tpl.id, [field], value, c.req.query("owner_id") || void 0);
  const all = await filterExistingRecordIds(dbOf(c.env), tpl.id, candidates);
  all.sort();
  const page = all.slice(offset, offset + limit);
  if (c.req.query("with_values") === "1") {
    const records = page.length > 0 ? await hydrateRecordValues(dbOf(c.env), tpl.id, page) : [];
    const followSlot = c.req.query("follow");
    if (followSlot) {
      const target = records[0]?.values?.[followSlot];
      const followed = typeof target === "string" && target ? await getRecord(dbOf(c.env), target) : null;
      return c.json({ success: true, record_ids: page, records, count: page.length, total: all.length, limit, offset, followed: followed ? { record_id: followed.record_id, record: followed } : null });
    }
    return c.json({ success: true, record_ids: page, records, count: page.length, total: all.length, limit, offset });
  }
  return c.json({ success: true, record_ids: page, count: page.length, total: all.length, limit, offset });
});
recordRoutes.post("/field-index", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const template = String(body.template ?? "").trim();
  const fields = Array.isArray(body.fields) ? body.fields.map((f) => String(f).trim()).filter(Boolean) : [];
  if (!template || fields.length === 0) return c.json({ success: false, error: "template \u8207 fields \u5FC5\u586B" }, 400);
  try {
    const st = await enableFieldIndex(dbOf(c.env), template, fields);
    if (!st) return c.json({ success: false, error: `template not found: ${template}` }, 404);
    return c.json({ success: true, ...st });
  } catch (err) {
    if (err instanceof FieldIndexTooLargeError) return c.json({ success: false, error: err.message }, 422);
    const msg = String(err?.message ?? err);
    if (/^slot not in template|^fields required|^card format template/.test(msg)) return c.json({ success: false, error: msg }, 400);
    throw err;
  }
});
recordRoutes.post("/backfill-library", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const library = String(body.library ?? "").trim();
  const ownerId = String(body.owner_id ?? "").trim();
  if (!library || !ownerId) return c.json({ success: false, error: "library \u8207 owner_id \u5FC5\u586B" }, 400);
  try {
    const result = await backfillTripletLibraryTags(dbOf(c.env), c.env, {
      library,
      owner_id: ownerId,
      triplet_template: body.triplet_template || void 0,
      source_prefix: body.source_prefix || void 0,
      limit: body.limit !== void 0 ? Number(body.limit) : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
recordRoutes.get("/backfill-library/status", async (c) => {
  const ownerId = c.req.query("owner_id") || "";
  if (!ownerId) return c.json({ success: false, error: "owner_id \u5FC5\u586B" }, 400);
  const status = await tripletLibraryBackfillStatus(dbOf(c.env), {
    owner_id: ownerId,
    triplet_template: c.req.query("triplet_template") || void 0,
    source_prefix: c.req.query("source_prefix") || void 0
  });
  return c.json({ success: true, ...status });
});
recordRoutes.get("/:recordId", async (c) => {
  const rec = await getRecord(dbOf(c.env), c.req.param("recordId"));
  const expectedOwner = c.req.query("owner_id") || void 0;
  if (!rec || expectedOwner !== void 0 && rec.owner_id !== expectedOwner) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true, record: rec });
});
recordRoutes.patch("/:recordId", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.values || typeof body.values !== "object") {
    return c.json({ success: false, error: "values required" }, 400);
  }
  const recordId = c.req.param("recordId");
  const expectedOwner = c.req.query("owner_id") || void 0;
  if (expectedOwner !== void 0 && body.owner_id !== void 0 && body.owner_id !== expectedOwner) return c.json({ success: false, error: "owner scope mismatch" }, 400);
  try {
    const rec = await updateRecord(dbOf(c.env), recordId, body.values, {
      expectedOwner,
      onOwner: (ownerId) => releaseDailyWriteBrakeIfSystemOwner(c.env, ownerId),
      // detach:true＝只改這一筆（格子指到的值跟別筆共用時不連動，inkstone/Arcrun#764）。不帶＝原行為。
      detach: body.detach === true
    });
    if (!rec) return c.json({ success: false, error: "not found" }, 404);
    return c.json({ success: true, record: rec });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
recordRoutes.post("/:recordId/relation", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.slot !== "string" || !body.slot) {
    return c.json({ success: false, error: "slot required" }, 400);
  }
  const recordId = c.req.param("recordId");
  const expectedOwner = c.req.query("owner_id") || void 0;
  const existing = await getRecord(dbOf(c.env), recordId);
  if (expectedOwner !== void 0 && (!existing || existing.owner_id !== expectedOwner)) return c.json({ success: false, error: "not found" }, 404);
  if (existing) releaseDailyWriteBrakeIfSystemOwner(c.env, existing.owner_id);
  try {
    const res = await editRelation(dbOf(c.env), recordId, body.slot, { add: body.add, remove: body.remove }, { expectedOwner });
    if (!res) return c.json({ success: false, error: "not found" }, 404);
    return c.json({ success: true, ...res });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
recordRoutes.delete("/:recordId", async (c) => {
  const recordId = c.req.param("recordId");
  const expectedOwner = c.req.query("owner_id") || void 0;
  const existing = await getRecord(dbOf(c.env), recordId);
  if (expectedOwner !== void 0 && (!existing || existing.owner_id !== expectedOwner)) return c.json({ success: false, error: "not found" }, 404);
  if (existing) releaseDailyWriteBrakeIfSystemOwner(c.env, existing.owner_id);
  const found = await deleteRecord(dbOf(c.env), recordId);
  if (!found) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true });
});

// kbdb/src/actions/recipe-stat.ts
init_entry_crud();
init_kind();

// kbdb/src/actions/accounting-proof.ts
var AccountingConflict = class extends Error {
};
function requireAccountingAtomic(db) {
  if (db.info?.atomic_accounting_batch !== true) throw new Error("accounting_atomic_unavailable");
}
function validAccountingProof(p) {
  const b = p;
  return !!b && typeof b.batch_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.batch_id) && typeof b.digest === "string" && /^[0-9a-f]{64}$/.test(b.digest);
}
async function accountingDigest(kind, items) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ kind, items })));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

// kbdb/src/actions/recipe-stat.ts
function statId(canonicalId) {
  return `recipestat:${canonicalId}`;
}
async function recordRecipeResult(db, canonicalId, ok, nowMs) {
  await ensureStat(db, canonicalId);
  const delta = { canonical_id: canonicalId, ok: ok ? 1 : 0, fail: ok ? 0 : 1, last_status: ok ? "success" : "failure", last_at: nowMs };
  const st = deltaStatement(delta);
  await db.run(st.sql, st.params);
  return getRecipeStat(db, canonicalId);
}
async function ensureStat(db, cid) {
  const id = statId(cid);
  if (await db.first("SELECT id FROM entries WHERE id = ?", [id])) return;
  try {
    await createEntry(db, { id, content: cid, template: "recipe_stat", metadata_json: JSON.stringify(emptyStat(cid)) });
  } catch (e) {
    if (!await db.first("SELECT id FROM entries WHERE id = ?", [id])) throw e;
  }
}
function deltaStatement(d) {
  return { sql: `UPDATE entries SET metadata_json=json_set(COALESCE(metadata_json,'{}'),
      '$.canonical_id', ?, '$.success_count', COALESCE(json_extract(metadata_json,'$.success_count'),0)+?,
      '$.failure_count', COALESCE(json_extract(metadata_json,'$.failure_count'),0)+?,
      '$.last_status', CASE WHEN json_extract(metadata_json,'$.last_at') IS NULL OR json_extract(metadata_json,'$.last_at')<=? THEN ? ELSE json_extract(metadata_json,'$.last_status') END,
      '$.last_at', CASE WHEN json_extract(metadata_json,'$.last_at') IS NULL OR json_extract(metadata_json,'$.last_at')<=? THEN ? ELSE json_extract(metadata_json,'$.last_at') END),
      updated_at=unixepoch() WHERE id=?`, params: [d.canonical_id, d.ok, d.fail, d.last_at, d.last_status, d.last_at, d.last_at, statId(d.canonical_id)] };
}
async function recordRecipeResultsBatch(db, deltas, proof) {
  requireAccountingAtomic(db);
  const merged = /* @__PURE__ */ new Map();
  for (const d of deltas) {
    const m = merged.get(d.canonical_id);
    if (!m) {
      merged.set(d.canonical_id, { ...d });
      continue;
    }
    m.ok += d.ok;
    m.fail += d.fail;
    if (d.last_at >= m.last_at) {
      m.last_at = d.last_at;
      m.last_status = d.last_status;
    }
  }
  const ids = [...merged.keys()], existing = /* @__PURE__ */ new Set();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const rows = await db.all(`SELECT id FROM entries WHERE id IN (${chunk.map(() => "?").join(",")})`, chunk.map(statId));
    for (const r of rows.results) existing.add(r.id);
  }
  for (const cid of ids) if (!existing.has(statId(cid))) await ensureStat(db, cid);
  const receiptId = proof ? "sys_acct_receipt_" + proof.batch_id : null;
  const stmts = proof ? [entryRowStatement({ id: receiptId, owner_id: null, content: null, metadata_json: JSON.stringify({ kind: "accounting_receipt", digest: proof.digest }) })] : [];
  for (const d of merged.values()) stmts.push(deltaStatement(d));
  if (!stmts.length) return { recipes: 0 };
  try {
    await db.batch(stmts);
  } catch (e) {
    if (!proof) throw e;
    const r = await db.first("SELECT metadata_json FROM entries WHERE id=? AND owner_id IS NULL", [receiptId]);
    if (!r?.metadata_json) throw e;
    let meta;
    try {
      meta = JSON.parse(r.metadata_json);
    } catch {
      throw new AccountingConflict("accounting_receipt_invalid");
    }
    if (meta.kind !== "accounting_receipt" || meta.digest !== proof.digest) throw new AccountingConflict("accounting_batch_conflict");
    return { recipes: merged.size, replayed: true };
  }
  return { recipes: merged.size };
}
async function getRecipeStat(db, canonicalId) {
  const row = await db.first("SELECT metadata_json FROM entries WHERE id = ?", [statId(canonicalId)]);
  if (!row || !row.metadata_json) return emptyStat(canonicalId);
  return JSON.parse(row.metadata_json);
}
function emptyStat(canonicalId) {
  return { canonical_id: canonicalId, success_count: 0, failure_count: 0, last_status: null, last_at: null };
}

// kbdb/src/routes/recipe-stats.ts
init_d1();
var recipeStatRoutes = new Hono2();
recipeStatRoutes.post("/record", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.canonical_id || typeof body.ok !== "boolean") {
    return c.json({ success: false, error: "canonical_id and ok(boolean) required" }, 400);
  }
  const at = typeof body.at === "number" ? body.at : 0;
  const stat = await recordRecipeResult(dbOf(c.env), body.canonical_id, body.ok, at);
  return c.json({ success: true, stat });
});
recipeStatRoutes.get("/:canonical_id", async (c) => {
  const stat = await getRecipeStat(dbOf(c.env), c.req.param("canonical_id"));
  return c.json({ success: true, stat });
});

// kbdb/src/routes/sequences.ts
init_d1();

// kbdb/src/actions/sequence.ts
var SEQ_MAX_COUNT = 1e3;
var SEQ_NAME_MAX = 200;
var SEQ_CEILING = Number.MAX_SAFE_INTEGER - SEQ_MAX_COUNT;
var SequenceInputError = class extends Error {
};
function sequenceId(owner, name) {
  return `sys_seq~${owner}~${name}`;
}
function parseSequenceInput(body) {
  const b = body && typeof body === "object" ? body : {};
  const name = typeof b.name === "string" ? b.name : "";
  if (!name || name.length > SEQ_NAME_MAX || /[\u0000-\u001f]/.test(name)) {
    throw new SequenceInputError(`name \u5FC5\u586B\uFF0C1-${SEQ_NAME_MAX} \u5B57\uFF0C\u4E0D\u542B\u63A7\u5236\u5B57\u5143`);
  }
  const count = b.count === void 0 ? 1 : b.count;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > SEQ_MAX_COUNT) {
    throw new SequenceInputError(`count \u8981\u662F 1-${SEQ_MAX_COUNT} \u7684\u6574\u6578\uFF08\u4E00\u6B21\u9818\u4E00\u6BB5\u9023\u865F\uFF1B\u8981\u66F4\u591A\u8ACB\u5206\u6B21\u9818\uFF09`);
  }
  const atLeast = b.at_least === void 0 ? 1 : b.at_least;
  if (typeof atLeast !== "number" || !Number.isInteger(atLeast) || atLeast < 1 || atLeast > SEQ_CEILING) {
    throw new SequenceInputError("at_least \u8981\u662F \u22651 \u7684\u6574\u6578\uFF08\u6211\u63A5\u53D7\u7684\u6700\u5C0F\u8D77\u865F\uFF09");
  }
  return { name, count, atLeast };
}
async function nextSequence(db, owner, input) {
  const count = input.count ?? 1;
  const floor = (input.atLeast ?? 1) - 1;
  const id = sequenceId(owner, input.name);
  const row = await db.first(
    `INSERT INTO entries (id, content, entry_type, owner_id, metadata_json)
     VALUES (?1, NULL, 'system', ?2, json_object('n', CAST(?3 AS INTEGER) + CAST(?4 AS INTEGER)))
     ON CONFLICT(id) DO UPDATE SET
       metadata_json = json_object('n', CAST(MAX(COALESCE(json_extract(entries.metadata_json, '$.n'), 0), ?3) AS INTEGER) + CAST(?4 AS INTEGER)),
       updated_at = unixepoch()
     RETURNING CAST(json_extract(metadata_json, '$.n') AS INTEGER) AS n`,
    [id, owner, floor, count]
  );
  const last = row ? Number(row.n) : NaN;
  if (!Number.isSafeInteger(last) || last < count) {
    throw new Error(`sequence_corrupt: \u8A08\u6578\u5668 ${input.name} \u56DE\u4E86\u4E0D\u5408\u7406\u7684\u865F\u78BC\uFF08${String(row?.n)}\uFF09`);
  }
  return { name: input.name, first: last - count + 1, last, count };
}

// kbdb/src/routes/sequences.ts
var sequenceRoutes = new Hono2();
sequenceRoutes.post("/next", async (c) => {
  const body = await c.req.json().catch(() => null);
  const owner = body && typeof body.owner_id === "string" ? body.owner_id : "";
  if (!owner) return c.json({ success: false, error: "owner_id required" }, 400);
  let input;
  try {
    input = parseSequenceInput(body);
  } catch (e) {
    if (e instanceof SequenceInputError) return c.json({ success: false, error: e.message }, 400);
    throw e;
  }
  const grant = await nextSequence(dbOf(c.env), owner, { name: input.name, count: input.count, atLeast: input.atLeast });
  return c.json({ success: true, ...grant });
});

// kbdb/src/routes/embed.ts
init_embed();
init_select();
var embedRoutes = new Hono2();
var OFF_HINT = "\u8A9E\u7FA9\u88DC\u5D4C\u9700\u5148\u958B embed \u6A21\u7D44\uFF08\u5D4C\u5165\u4F9B\u61C9\u8005\uFF0B\u5411\u91CF\u5E95\u5EA7\uFF09\u3002CF \u96F2\uFF1A\u53EB CC\u300C\u5E6B\u6211\u958B\u8A9E\u7FA9\u67E5\u8A62\u300D\uFF08\u8A2D kbdb_embed:true + redeploy \u6CE8\u5165 Vectorize+AI binding\uFF09\uFF1B\u4F01\u696D\u79C1\u6709\u96F2\uFF1A\u88DC\u9F4A EMBED_PROVIDER\uFF0FOLLAMA_URL\uFF0FVECTOR_BACKEND\uFF0FSQLITE_VEC_URL \u8A2D\u5B9A\u3002\u4E4B\u5F8C\u518D\u547C\u53EB\u672C\u7AEF\u9EDE\u3002";
var offBody = (env) => {
  const why = embedConfigProblem(env);
  return {
    success: false,
    error: "embed module not enabled (need an embed provider + a vector store)",
    capability_hint: OFF_HINT,
    ...why ? { admin_hint: why } : {}
  };
};
embedRoutes.post("/backfill", async (c) => {
  if (!embedEnabled(c.env)) {
    return c.json(offBody(c.env), 409);
  }
  const body = await c.req.json().catch(() => ({}));
  const result = await backfillEmbeddings(c.env, {
    limit: body.limit !== void 0 ? Number(body.limit) : void 0,
    owner_id: body.owner_id || void 0,
    source: body.source || void 0,
    library: body.library || void 0,
    since: body.since !== void 0 ? Number(body.since) : void 0,
    until: body.until !== void 0 ? Number(body.until) : void 0,
    // reindex（Arcrun#11）：重推既有向量讓事後建立的 Vectorize metadata index 收錄（見 embed.ts）。
    reindex: body.reindex === true,
    offset: body.offset !== void 0 ? Number(body.offset) : void 0
  });
  return c.json({ success: true, ...result });
});
embedRoutes.get("/backfill/status", async (c) => {
  const status = await backfillStatus(c.env, {
    owner_id: c.req.query("owner_id") || void 0,
    source: c.req.query("source") || void 0
  });
  return c.json({ success: true, ...status });
});
embedRoutes.post("/reconcile", async (c) => {
  if (!embedEnabled(c.env)) {
    return c.json(offBody(c.env), 409);
  }
  const body = await c.req.json().catch(() => ({}));
  const result = await reconcileEmbedGeneration(c.env, {
    limit: body.limit !== void 0 ? Number(body.limit) : void 0,
    owner_id: body.owner_id || void 0,
    library: body.library || void 0,
    since: body.since !== void 0 ? Number(body.since) : void 0,
    until: body.until !== void 0 ? Number(body.until) : void 0
  });
  return c.json({ success: true, ...result });
});
embedRoutes.post("/sync", async (c) => {
  if (!embedEnabled(c.env)) {
    return c.json(offBody(c.env), 409);
  }
  const body = await c.req.json().catch(() => ({}));
  const result = await syncVectorIndex(c.env, { limit: body.limit !== void 0 ? Number(body.limit) : void 0 });
  return c.json({ success: true, ...result });
});
embedRoutes.get("/expected", async (c) => {
  const r = await expectedVectorCount(c.env, { owner_id: c.req.query("owner_id") || void 0 });
  return c.json({ success: true, ...r });
});
embedRoutes.get("/selftest", async (c) => {
  const result = await embedSelfTest(c.env, { owner_id: c.req.query("owner_id") || void 0 });
  return c.json({ success: true, ...result });
});

// kbdb/src/routes/entities.ts
init_library_predicate();
init_d1();
init_maintenance_quota();
var entityRoutes = new Hono2();
var MAX_ITEMS = 50;
entityRoutes.post("/resolve", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.owner_id !== "string" || !body.owner_id.trim()) {
    return c.json({ success: false, error: "owner_id required" }, 400);
  }
  const owner = body.owner_id.trim();
  const items = Array.isArray(body.items) ? body.items : body.name !== void 0 ? [{ name: body.name, description: body.description }] : [];
  if (items.length === 0) return c.json({ success: false, error: "name (or items) required" }, 400);
  if (items.length > MAX_ITEMS) return c.json({ success: false, error: `items \u6700\u591A ${MAX_ITEMS} \u7B46` }, 400);
  if (!isSystemAssetOwner(owner)) {
    const budget = await entryWriteBudgetNow(c.env, dbOf(c.env));
    if (budget.remaining <= 0) return c.json(writeBudgetExhaustedBody(budget), 429);
  }
  const tally = { rowsWritten: 0 };
  const db = withWriteTally(dbOf(c.env), tally);
  const results = [];
  try {
    for (const it of items) {
      try {
        results.push(await resolveEntity(c.env, db, { owner_id: owner, name: String(it.name ?? ""), description: it.description, library: it.library ?? body.library }));
      } catch (e) {
        if (!(e instanceof EntityError)) throw e;
        results.push({ error: e.message });
      }
    }
  } catch (e) {
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 500);
  } finally {
    if (!isSystemAssetOwner(owner)) {
      try {
        await addEntryWriteUsage(dbOf(c.env), tally.rowsWritten);
      } catch {
      }
    }
  }
  return c.json(Array.isArray(body.items) ? { success: true, results } : { success: true, ...results[0] });
});
entityRoutes.get("/lookup", async (c) => {
  const owner = c.req.query("owner_id") ?? "";
  const name = c.req.query("name") ?? "";
  if (!owner.trim() || !name.trim()) return c.json({ success: false, error: "owner_id and name required" }, 400);
  const found = await findEntity(dbOf(c.env), owner.trim(), name);
  return c.json({ success: true, found: !!found, ...found ? { entity_id: found.id, name: found.name, matched_by: found.matched_by, library: found.library } : {} });
});
entityRoutes.get("/", async (c) => {
  const owner = c.req.query("owner_id") ?? "";
  if (!owner.trim()) return c.json({ success: false, error: "owner_id required" }, 400);
  const entities = await entityCatalog(dbOf(c.env), owner.trim(), Number(c.req.query("limit") ?? 200), Number(c.req.query("offset") ?? 0), parseLibraryList(c.req.query("library")));
  return c.json({ success: true, count: entities.length, entities });
});

// kbdb/src/routes/map.ts
init_d1();
init_transient_error();
var mapRoutes = new Hono2();
mapRoutes.get("/select", async (c) => {
  const q = c.req.query("q") || c.req.query("question") || "";
  if (!q.trim()) return c.json({ success: false, error: "q required" }, 400);
  const owner = c.req.query("owner_id") || void 0;
  const limitNum = Number(c.req.query("limit"));
  const limit = Number.isFinite(limitNum) && limitNum > 0 ? Math.floor(limitNum) : void 0;
  try {
    const selection = await selectLibrariesForQuestion(dbOf(c.env), q, {
      owner_id: owner,
      limit,
      triplet_template: c.req.query("triplet_template") || void 0
    });
    return c.json({ success: true, ...selection });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
mapRoutes.post("/recompute", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const library = c.req.query("library") || (typeof body.library === "string" ? body.library : "");
  if (!library || !library.trim()) return c.json({ success: false, error: "library required" }, 400);
  try {
    const result = await recomputeLibraryMap(dbOf(c.env), {
      library,
      narrative: typeof body.narrative === "string" ? body.narrative : void 0,
      commit_hash: typeof body.commit_hash === "string" ? body.commit_hash : void 0,
      owner_id: typeof body.owner_id === "string" ? body.owner_id : c.req.query("owner_id") || void 0,
      source_prefix: typeof body.source_prefix === "string" ? body.source_prefix : void 0,
      triplet_template: typeof body.triplet_template === "string" ? body.triplet_template : void 0,
      top_n: typeof body.top_n === "number" ? body.top_n : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
mapRoutes.put("/:library/narrative", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const library = c.req.param("library");
  const narrative = typeof body.narrative === "string" ? body.narrative : "";
  if (!narrative.trim()) return c.json({ success: false, error: "narrative required" }, 400);
  const owner = (typeof body.owner_id === "string" ? body.owner_id : c.req.query("owner_id")) || void 0;
  try {
    const map = await setLibraryNarrative(dbOf(c.env), library, narrative, owner);
    return c.json({ success: true, map });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
mapRoutes.get("/", async (c) => {
  const owner = c.req.query("owner_id") || void 0;
  const libraries = await listLibraryMaps(dbOf(c.env), owner);
  return c.json({ success: true, libraries, count: libraries.length });
});
mapRoutes.get("/:library", async (c) => {
  const owner = c.req.query("owner_id") || void 0;
  const library = c.req.param("library");
  const map = await getLibraryMapDetail(dbOf(c.env), library, owner);
  if (!map) return c.json({ success: false, error: "not found" }, 404);
  return c.json({ success: true, map });
});

// kbdb/src/routes/graph.ts
init_graph_query();

// kbdb/src/actions/entity-canon-backfill.ts
init_record_crud();
init_entity_canon();
init_maintenance_quota();
init_library_predicate();
var HARD_LIMIT_CAP4 = 2e3;
var DEFAULT_LIMIT3 = 500;
async function canonicalizeTripletEntities(db, env, opts = {}) {
  const templateName = opts.template ?? "triplet";
  const dryRun = opts.dry_run !== false;
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT3, 1), HARD_LIMIT_CAP4);
  const offset = Math.max(opts.offset ?? 0, 0);
  const ownerId = opts.owner_id?.trim() || void 0;
  const tpl = await getTemplate(db, templateName);
  if (!tpl) throw new Error(`triplet template not found: ${templateName}`);
  const slots = JSON.parse(tpl.slots_json);
  if (!isTripletShaped(slots)) {
    throw new Error(`template is not triplet-shaped (need subject/predicate/object): ${templateName}`);
  }
  const pageParams = [tpl.id];
  if (ownerId) pageParams.push(ownerId);
  pageParams.push(limit, offset);
  const page = await db.all(
    `SELECT src_id AS rid FROM entries WHERE rel_id = 'sys_belongs' AND dst_id = ?${ownerId ? " AND +owner_id = ?" : ""} ORDER BY created_at, src_id LIMIT ? OFFSET ?`,
    [...pageParams]
  );
  const pageIds = (page.results ?? []).map((r) => r.rid);
  const sField = fieldEntryId(tpl.id, "subject");
  const oField = fieldEntryId(tpl.id, "object");
  const lField = fieldEntryId(tpl.id, "library");
  const rows = [];
  for (let i = 0; i < pageIds.length; i += 90) {
    const chunk = pageIds.slice(i, i + 90);
    const res = await db.all(
      `SELECT b.src_id AS rid,
       MAX(CASE WHEN r.rel_id = ? THEN r.dst_id END) AS subject_eid,
       MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS subject,
       MAX(CASE WHEN r.rel_id = ? THEN r.dst_id END) AS object_eid,
       MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS object,
       MAX(CASE WHEN r.rel_id = ? THEN v.content END) AS library
     FROM entries b
     LEFT JOIN entries r ON r.src_id = b.src_id AND r.rel_id != 'sys_belongs'
     LEFT JOIN entries v ON v.id = r.dst_id
     WHERE b.rel_id = 'sys_belongs' AND b.dst_id = ? AND b.src_id IN (${chunk.map(() => "?").join(",")})
     GROUP BY b.src_id
     ORDER BY b.src_id`,
      [sField, sField, oField, oField, lField, tpl.id, ...chunk]
    );
    rows.push(...res.results ?? []);
  }
  const rewrites = /* @__PURE__ */ new Map();
  const groups = /* @__PURE__ */ new Map();
  let scannedCells = 0;
  for (const row of rows) {
    const lib = libraryOfValue(row.library);
    for (const slot of ENTITY_SLOTS) {
      const raw2 = slot === "subject" ? row.subject : row.object;
      const eid = slot === "subject" ? row.subject_eid : row.object_eid;
      if (typeof raw2 !== "string" || !raw2 || !eid) continue;
      scannedCells++;
      const canon = canonicalEntity(raw2);
      const key = `${lib}\0${canon}`;
      const g = groups.get(key) ?? { library: lib, canonical: canon, from: /* @__PURE__ */ new Set(), cells: 0 };
      g.from.add(raw2);
      g.cells++;
      groups.set(key, g);
      if (canon !== raw2) rewrites.set(eid, canon);
    }
  }
  const changedCells = rewrites.size;
  const merges = [...groups.values()].filter((g) => g.from.size > 1).map((g) => ({ library: g.library, canonical: g.canonical, from: [...g.from].sort(), cells: g.cells })).sort((a, b) => b.from.length - a.from.length || a.canonical.localeCompare(b.canonical));
  const budget = await maintenanceBudgetToday(env, db);
  let applied = 0;
  let quotaExceeded = false;
  if (!dryRun && changedCells > 0) {
    const entries = [...rewrites.entries()].slice(0, budget.remaining);
    quotaExceeded = entries.length < changedCells;
    if (entries.length > 0) {
      await db.batch(
        entries.map(([eid, content]) => ({
          sql: "UPDATE entries SET content = ?, updated_at = unixepoch() WHERE id = ?",
          params: [content, eid]
        }))
      );
      applied = entries.length;
    }
    try {
      await addMaintenanceUsage(db, applied);
    } catch {
    }
  }
  return {
    dry_run: dryRun,
    triplet_template: templateName,
    scanned_records: rows.length,
    scanned_cells: scannedCells,
    changed_cells: changedCells,
    applied_cells: applied,
    merges,
    quota_limit: budget.limit,
    quota_used_today: budget.used + applied,
    quota_exceeded: quotaExceeded,
    // 這一批滿了就還有下一批；沒滿就是掃到底了（誠實回 null，不要讓呼叫端自己猜）
    next_offset: pageIds.length === limit ? offset + limit : null
  };
}

// kbdb/src/routes/graph.ts
init_library_predicate();
init_d1();
init_transient_error();
var graphRoutes = new Hono2();
graphRoutes.post("/canonicalize-entities", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  try {
    const result = await canonicalizeTripletEntities(dbOf(c.env), c.env, {
      template: typeof body.template === "string" ? body.template : void 0,
      owner_id: typeof body.owner_id === "string" ? body.owner_id : void 0,
      dry_run: body.dry_run === false ? false : true,
      limit: typeof body.limit === "number" ? body.limit : void 0,
      offset: typeof body.offset === "number" ? body.offset : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
graphRoutes.get("/neighbors/:node", async (c) => {
  const node = c.req.param("node");
  if (!node) return c.json({ success: false, error: "node required" }, 400);
  const depthRaw = Number(c.req.query("depth"));
  const depth = Number.isFinite(depthRaw) && depthRaw > 0 ? Math.floor(depthRaw) : void 0;
  const directed = c.req.query("directed") === "true";
  const template = c.req.query("template") || void 0;
  const owner_id = c.req.query("owner_id") || void 0;
  const library = parseLibraryList(c.req.query("library"));
  try {
    const result = await graphNeighbors(dbOf(c.env), node, { depth, template, directed, owner_id, library });
    const edges = result.neighbors.map(neighborToEdge);
    return c.json({ ...result, edges });
  } catch (e) {
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// kbdb/src/actions/retrieve.ts
init_entry_crud();
init_graph_query();

// kbdb/src/actions/card-lookup.ts
init_entry_crud();
init_library_predicate();
init_kind();
init_library_index();
var MAX_CARDS = 5;
var MAX_BLOCKS_PER_CARD = 60;
var MAX_INDEX_CARDS = 12;
var MAX_BRANCH = 3;
var NAME_SCAN_CAP = 400;
var MAX_LIBRARIES = 40;
var NOT_DEPRECATED = "COALESCE(json_extract(metadata_json, '$.status'), '') != 'deprecated'";
var NOT_MAP = "COALESCE(json_extract(metadata_json, '$.kind'), '') != 'library_map'";
var STOP_BIGRAMS = /* @__PURE__ */ new Set([
  "\u4EC0\u9EBC",
  "\u662F\u4EC0",
  "\u9EBC\u610F",
  "\u610F\u601D",
  "\u600E\u9EBC",
  "\u5982\u4F55",
  "\u70BA\u4EC0",
  "\u8ACB\u554F",
  "\u4E00\u4E0B",
  "\u54EA\u88E1",
  "\u54EA\u500B",
  "\u53EF\u4EE5",
  "\u544A\u8A34",
  "\u751A\u9EBC",
  "\u662F\u751A",
  "\u9019\u500B",
  "\u90A3\u500B",
  "\u6709\u6C92",
  "\u6C92\u6709",
  "\u7684\u662F",
  "\u662F\u54EA",
  "\u4EE3\u8868",
  "\u8868\u793A",
  "\u8AAA\u660E"
]);
var STOP_WORDS = /* @__PURE__ */ new Set([
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "how",
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "from",
  "does",
  "have",
  "has",
  "are",
  "was",
  "were",
  "mean",
  "means",
  "meaning",
  "about",
  "error",
  "code"
]);
function questionTerms(q) {
  const codes = /* @__PURE__ */ new Set();
  for (const m of q.matchAll(/[A-Za-z0-9][A-Za-z0-9_.\-]*[A-Za-z0-9]|[A-Za-z0-9]/g)) {
    const t = m[0].toLowerCase();
    if (t.length >= 3 && !STOP_WORDS.has(t)) codes.add(t);
  }
  const bigrams = /* @__PURE__ */ new Set();
  for (const run of q.match(/[㐀-鿿豈-﫿]+/g) ?? []) {
    const chars = [...run];
    for (let i = 0; i + 1 < chars.length; i++) {
      const bg = chars[i] + chars[i + 1];
      if (!STOP_BIGRAMS.has(bg)) bigrams.add(bg);
    }
  }
  return { codes: [...codes], bigrams: [...bigrams] };
}
function isIndexCardName(name) {
  return name === INDEX_CARD_NAME || name.startsWith(INDEX_CARD_NAME);
}
function parseIndexLines(content) {
  const out = [];
  for (const raw2 of content.split("\n")) {
    const line = raw2.trim();
    if (!line) continue;
    if (line.startsWith("\u2190")) continue;
    const m = line.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/);
    if (!m) continue;
    const link = m[1].trim();
    if (!link) continue;
    out.push({ link, text: line, isSubIndex: isIndexCardName(link) });
  }
  return out;
}
function spanOf(text) {
  const m = text.match(/\d+\s*篇[（(]\s*([^（）()]+?)\s*(?:[～~]\s*([^（）()]+?)\s*)?[）)]/);
  if (!m) return null;
  const first = m[1].toUpperCase();
  return { first, last: (m[2] ?? m[1]).toUpperCase() };
}
function isFolderLine(line) {
  return line.isSubIndex && line.text.includes("\u{1F4C1}");
}
function scoreIndexLine(line, terms) {
  const text = line.text.toLowerCase();
  const link = line.link.toLowerCase();
  let score = 0;
  for (const code of terms.codes) {
    if (link === code) score += 100;
    else if (link.startsWith(code)) score += 60;
    else if (text.includes(code)) score += 40;
    else if (line.isSubIndex) {
      const span = spanOf(line.text);
      const c = code.toUpperCase();
      if (span && c >= span.first && c <= span.last + "\uFFFF") score += 50;
    }
  }
  for (const bg of terms.bigrams) if (text.includes(bg)) score += 3;
  if (score === 0 && isFolderLine(line)) score = 1;
  return score;
}
async function blocksOf(db, pageNames, owner, libraries, cardCount2 = pageNames.length) {
  if (pageNames.length === 0) return [];
  const ph = pageNames.map(() => "?").join(",");
  const libs = libraries ? [...libraries] : [];
  const libFilter = libs.length > 0 ? `AND ${ENTRY_LIBRARY} IN (${libs.map(() => "?").join(",")})` : "";
  const rows = await db.all(
    `SELECT page_name, content, metadata_json, ${ENTRY_LIBRARY} AS lib
       FROM entries
      WHERE page_name IN (${ph}) AND page_name IS NOT NULL
        AND ${belongsToNamedSql()}
        AND (? = '' OR +owner_id = ?)
        ${libFilter}
        AND ${NOT_DEPRECATED}
        AND ${NOT_MAP}
      ORDER BY created_at ASC, rowid ASC
      LIMIT ?`,
    [...pageNames, "block", owner, owner, ...libs, Math.max(1, cardCount2) * MAX_BLOCKS_PER_CARD]
  );
  const all = rows.results ?? [];
  return libraries ? all.filter((r) => libraries.has(libraryOfValue(r.lib))) : all;
}
function anchorOf(metadata) {
  try {
    const meta = metadata ? JSON.parse(metadata) : {};
    const src = typeof meta.source === "string" ? meta.source : "";
    const m = src.match(/#(\d+)\s*$/);
    return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}
function metaField(metadata, keys) {
  if (!metadata) return null;
  try {
    const meta = JSON.parse(metadata);
    for (const k of keys) {
      const v = meta[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  } catch {
  }
  return null;
}
function assemble(blocks) {
  return blocks.map((b, i) => ({ b, i, a: anchorOf(b.metadata_json) })).sort((x, y) => x.a - y.a || x.i - y.i).map(({ b }) => String(b.content ?? "").trim()).filter(Boolean).join("\n\n");
}
function groupCards(rows) {
  const m = /* @__PURE__ */ new Map();
  for (const r of rows) {
    const key = `${libraryOfValue(r.lib)}\0${r.page_name}`;
    const arr = m.get(key) ?? [];
    arr.push(r);
    m.set(key, arr);
  }
  return m;
}
function toCard(blocks, foundBy) {
  const first = blocks[0];
  let source_path = null;
  let machine = null;
  for (const b of blocks) {
    source_path = source_path ?? metaField(b.metadata_json, ["source_path"]);
    machine = machine ?? metaField(b.metadata_json, ["machine_label", "machine"]);
  }
  return {
    library: libraryOfValue(first.lib),
    page_name: first.page_name,
    found_by: foundBy,
    content: assemble(blocks),
    block_count: blocks.length,
    source_path,
    machine
  };
}
async function walkIndexes(db, terms, owner, libraries, trail) {
  if (libraries.length === 0 || terms.codes.length === 0 && terms.bigrams.length === 0) return [];
  const libSet = new Set(libraries);
  const picked = /* @__PURE__ */ new Map();
  let budget = MAX_INDEX_CARDS;
  let frontier = libraries.map((l) => ({ library: l, page_name: INDEX_CARD_NAME }));
  const visited = /* @__PURE__ */ new Set();
  while (frontier.length > 0 && budget > 0) {
    const names = [...new Set(frontier.map((f) => f.page_name))];
    const wanted = new Set(frontier.map((f) => `${f.library}\0${f.page_name}`));
    for (const k of wanted) visited.add(k);
    const rows = (await blocksOf(db, names, owner, libSet, wanted.size)).filter(
      (r) => wanted.has(`${libraryOfValue(r.lib)}\0${r.page_name}`)
    );
    const next = [];
    for (const [key, blocks] of groupCards(rows)) {
      if (budget <= 0) break;
      budget--;
      const [library, pageName] = key.split("\0");
      trail.push(`${library}\uFF5C${pageName}`);
      for (const line of parseIndexLines(assemble(blocks))) {
        const score = scoreIndexLine(line, terms);
        if (score <= 0) continue;
        if (line.isSubIndex) {
          if (!visited.has(`${library}\0${line.link}`)) next.push({ library, page_name: line.link, score });
        } else {
          const k = `${library}\0${line.link}`;
          const prev = picked.get(k);
          if (!prev || prev.score < score) picked.set(k, { library, page_name: line.link, score });
        }
      }
    }
    next.sort((a, b) => b.score - a.score);
    const best = next.length > 0 ? next[0].score : 0;
    frontier = next.filter((n2) => n2.score >= best / 2).slice(0, MAX_BRANCH);
  }
  return [...picked.values()].sort((a, b) => b.score - a.score);
}
async function matchCardNames(db, terms, owner, libSet) {
  const out = /* @__PURE__ */ new Map();
  const codes = terms.codes.filter((c) => /\d/.test(c) || c.length >= 4);
  for (const code of codes.slice(0, 6)) {
    for (const variant of [.../* @__PURE__ */ new Set([code, code.toUpperCase()])]) {
      const rows = await db.all(
        `SELECT page_name, lib FROM (
           SELECT id AS eid, page_name, ${ENTRY_LIBRARY} AS lib, owner_id, metadata_json
             FROM entries
            WHERE page_name IS NOT NULL AND page_name >= ? AND page_name < ?
            LIMIT ?
         )
         WHERE ${belongsToNamedSql("eid")} AND (? = '' OR owner_id = ?) AND ${NOT_DEPRECATED} AND ${NOT_MAP}
         GROUP BY page_name, lib
         LIMIT 20`,
        [variant, variant + "\uFFFF", NAME_SCAN_CAP, "block", owner, owner]
      );
      for (const r of rows.results ?? []) {
        const library = libraryOfValue(r.lib);
        if (libSet && !libSet.has(library)) continue;
        if (isIndexCardName(r.page_name)) continue;
        const k = `${library}\0${r.page_name}`;
        const score = r.page_name.toLowerCase() === code ? 100 : 60;
        const prev = out.get(k);
        if (!prev || prev.score < score) out.set(k, { library, page_name: r.page_name, score });
      }
    }
  }
  return [...out.values()].sort((a, b) => b.score - a.score || a.page_name.localeCompare(b.page_name));
}
async function hydrate(db, refs, owner, foundBy) {
  const take = refs.slice(0, MAX_CARDS);
  if (take.length === 0) return [];
  const libs = new Set(take.map((r) => r.library));
  const rows = await blocksOf(db, [...new Set(take.map((r) => r.page_name))], owner, libs);
  const grouped = groupCards(rows);
  const out = [];
  for (const r of take) {
    const blocks = grouped.get(`${r.library}\0${r.page_name}`);
    if (blocks && blocks.length > 0) out.push(toCard(blocks, foundBy));
  }
  return out;
}
async function lookupCards(db, question, opts) {
  const owner = opts.owner_id ?? "";
  const terms = questionTerms(question);
  const trail = [];
  const libraries = opts.libraries.slice(0, MAX_LIBRARIES);
  const viaIndex = await walkIndexes(db, terms, owner, libraries, trail);
  if (viaIndex.length > 0) {
    const top = viaIndex[0].score;
    const cards2 = await hydrate(db, viaIndex.filter((c) => c.score >= Math.min(top, 60)), owner, "index");
    if (cards2.length > 0) return { found_by: "index", cards: cards2, index_trail: trail };
  }
  const viaName = await matchCardNames(db, terms, owner, opts.allowed);
  if (viaName.length > 0) {
    const top = viaName[0].score;
    const cards2 = await hydrate(db, viaName.filter((c) => c.score >= top), owner, "card_name");
    if (cards2.length > 0) return { found_by: "card_name", cards: cards2, index_trail: trail };
  }
  const hits2 = await searchEntries(
    db,
    question,
    opts.owner_id,
    void 0,
    40,
    opts.allowed ? [...opts.allowed] : void 0
  );
  const refs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const h of hits2) {
    if (!h.page_name || isIndexCardName(h.page_name)) continue;
    const library = libraryOfValue(metaField(h.metadata_json, ["library"]));
    const k = `${library}\0${h.page_name}`;
    if (seen.has(k)) continue;
    seen.add(k);
    refs.push({ library, page_name: h.page_name });
  }
  const cards = await hydrate(db, refs, owner, "keyword_fallback");
  return { found_by: cards.length > 0 ? "keyword_fallback" : "none", cards, index_trail: trail };
}

// kbdb/src/actions/passage-recall.ts
init_embed();
init_entry_crud();
init_d1();
var MAX_PASSAGES2 = 6;
var MAX_PASSAGE_CANDIDATES = 24;
var VECTOR_TOP_K = 80;
var RERANK_MIN_SCORE = 0.3;
var hydrateCap = (limit) => Math.min(MAX_PASSAGE_CANDIDATES + 4, limit + 4);
var COVERAGE_MIN = 0.6;
function cardsSufficient(q, cards) {
  if (cards.length === 0) return { sufficient: false, reason: "\u6C92\u6709\u627E\u5230\u4EFB\u4F55\u5361" };
  const { codes, bigrams } = questionTerms(q);
  const terms = [...codes, ...bigrams];
  if (terms.length === 0) return { sufficient: true, reason: "\u554F\u53E5\u592A\u77ED\u3001\u62C6\u4E0D\u51FA\u53EF\u6BD4\u5C0D\u7684\u8A5E\uFF0C\u4E0D\u591A\u82B1\u67E5\u8A62" };
  const strong = codes.filter((c) => /\d/.test(c));
  let best = 0;
  for (const card of cards) {
    const text = `${card.page_name}
${card.content}`.toLowerCase();
    if (strong.length > 0 && strong.every((c) => text.includes(c))) {
      return { sufficient: true, reason: `\u5361\u300C${card.page_name}\u300D\u542B\u554F\u53E5\u7684\u7DE8\u865F ${strong.join("\u3001")}` };
    }
    if (strong.length > 0) continue;
    const hit = terms.filter((t) => text.includes(t)).length;
    best = Math.max(best, hit / terms.length);
  }
  if (strong.length > 0) return { sufficient: false, reason: `\u6C92\u6709\u4EFB\u4F55\u4E00\u5F35\u5361\u542B\u554F\u53E5\u7684\u7DE8\u865F ${strong.join("\u3001")}` };
  const pct = Math.round(best * 100);
  return best >= COVERAGE_MIN ? { sufficient: true, reason: `\u6700\u76F8\u95DC\u7684\u5361\u8986\u84CB\u554F\u53E5\u8A5E ${pct}%\uFF08\u9580\u6ABB ${Math.round(COVERAGE_MIN * 100)}%\uFF09` } : { sufficient: false, reason: `\u6700\u76F8\u95DC\u7684\u5361\u53EA\u8986\u84CB\u554F\u53E5\u8A5E ${pct}%\uFF08\u9580\u6ABB ${Math.round(COVERAGE_MIN * 100)}%\uFF09` };
}
function parseMeta3(e) {
  try {
    const m = JSON.parse(e.metadata_json ?? "{}");
    return m && typeof m === "object" ? m : {};
  } catch {
    return {};
  }
}
var str = (v) => typeof v === "string" && v.trim() ? v : null;
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
function pageHintOf(text) {
  const m = text.match(/第\s*(\d{1,4})\s*頁/) ?? text.match(/\bpage\s*(\d{1,4})\b/i) ?? text.match(/\bp\.?\s*(\d{1,4})\b/i);
  return m ? Number(m[1]) : null;
}
function toPassage(e) {
  const meta = parseMeta3(e);
  const content = e.content ?? "";
  const firstLine = content.split("\n", 1)[0] ?? "";
  return {
    id: e.id,
    score: e.score,
    library: str(meta.library) ?? "general",
    heading: str(meta.heading) ?? firstLine,
    text: content,
    source_path: str(meta.source_path),
    machine: str(meta.machine_label) ?? str(meta.machine),
    source: str(meta.source),
    chunk_idx: num(meta.chunk_idx),
    chunk_total: num(meta.chunk_total),
    page_hint: pageHintOf(content)
  };
}
async function recallPassages(env, q, scope, db = dbOf(env)) {
  const t0 = Date.now();
  const stats = {
    triggered: true,
    reason: "",
    embed_calls: 0,
    vector_queries: 0,
    rows_hydrated: 0,
    kept: 0,
    ms: 0
  };
  const done = (passages) => {
    stats.kept = passages.length;
    stats.ms = Date.now() - t0;
    return { passages, stats };
  };
  const limit = Math.min(Math.max(Math.floor(scope.limit ?? MAX_PASSAGES2), 1), MAX_PASSAGE_CANDIDATES);
  const reranking = limit > MAX_PASSAGES2;
  let hits2;
  try {
    stats.embed_calls = 1;
    stats.vector_queries = 1;
    hits2 = await semanticSearch(env, q, { owner_id: scope.owner_id, library: scope.libraries, topK: VECTOR_TOP_K, ...reranking ? { min_score: RERANK_MIN_SCORE } : {} });
  } catch (e) {
    if (e instanceof EmbedQueryFailedError) {
      stats.error = "embed_query_failed";
      stats.reason = e.message;
      return done([]);
    }
    throw e;
  }
  if (hits2 === null) {
    stats.embed_calls = 0;
    stats.vector_queries = 0;
    stats.error = "embed_off";
    stats.reason = "\u9019\u53F0\u5BE6\u4F8B\u7684\u5411\u91CF\u5C64\u6C92\u958B";
    return done([]);
  }
  const candidates = hits2.filter((h) => h.id.startsWith("psg-")).slice(0, hydrateCap(limit));
  const entries = [];
  for (const h of candidates) {
    stats.rows_hydrated++;
    const e = await getEntry(db, h.id);
    if (!e) continue;
    if (!e.templates.includes("source_passage")) continue;
    if (isDeprecatedEntry(e)) continue;
    entries.push({ ...e, score: h.score });
  }
  entries.sort((a, b) => b.score - a.score);
  const cut = entries.length > 1 && !reranking ? relativeMinScore(entries[0].score) : 0;
  const kept = entries.filter((e) => e.score >= cut).slice(0, limit).map(toPassage);
  stats.reason = kept.length > 0 ? `\u5411\u91CF\u5C64\u627E\u5230 ${kept.length} \u6BB5\u539F\u7A3F` : "\u5411\u91CF\u5C64\u6C92\u6709\u5C0D\u5F97\u4E0A\u7684\u539F\u7A3F\u6BB5\u843D";
  return done(kept);
}

// kbdb/src/actions/retrieve.ts
var SHORT_QUERY_COVERAGE_HINT = "\u4F60\u8F38\u5165\u7684\u95DC\u9375\u5B57\u592A\u77ED\uFF08\u9023\u7E8C\u4E0D\u5230 3 \u500B\u5B57\uFF09\uFF0C\u9019\u6B21\u53EA\u67E5\u4E86\u6700\u8FD1\u5BEB\u5165\u7684\u4E00\u90E8\u5206\uFF0C\u6C92\u6709\u67E5\u5168\u5EAB\uFF0C\u6240\u4EE5\u300C\u6C92\u627E\u5230\u300D\u4E0D\u4EE3\u8868\u8CC7\u6599\u4E0D\u5B58\u5728\u3002\u8ACB\u6539\u7528 3 \u500B\u5B57\u4EE5\u4E0A\u7684\u8A5E\u518D\u67E5\u4E00\u6B21\u3002";
var MAX_PAGES = 200;
var DEFAULT_PAGES = 50;
var MAX_GRAPH_ENTITIES = 20;
var MAX_GRAPH_FACTS = 100;
function clampInt(raw2, fallback, max) {
  return Number.isFinite(raw2) && raw2 > 0 ? Math.min(Math.floor(raw2), max) : fallback;
}
async function retrieveForQuestion(db, question, opts = {}) {
  const q = question.trim();
  if (!q) throw new Error("question required");
  const selection = await selectLibrariesForQuestion(db, q, {
    owner_id: opts.owner_id,
    limit: opts.limit,
    triplet_template: opts.triplet_template
  });
  const allowed = opts.library && opts.library.length > 0 ? new Set(opts.library) : null;
  const scopedLibraries = allowed ? selection.libraries.filter((l) => allowed.has(l.library)) : selection.libraries;
  const scopedIndexSet = new Set(scopedLibraries.map((l) => l.library));
  const scopedIndexes = allowed ? selection.indexes.filter((i) => allowed.has(i.library)).map((i) => ({ ...i, selected: scopedIndexSet.has(i.library) })) : selection.indexes;
  const route = allowed && selection.route !== "all" && scopedLibraries.length === 0 ? "all" : selection.route;
  const pagesWanted = opts.pages_limit !== 0;
  const pagesLimit = clampInt(Number(opts.pages_limit), DEFAULT_PAGES, MAX_PAGES);
  const targetLibraries = route === "all" ? allowed ? [...allowed] : void 0 : scopedLibraries.map((l) => l.library);
  let pages;
  let pagesTruncated;
  if (!pagesWanted) {
    pages = [];
    pagesTruncated = false;
  } else if (route === "all") {
    const hits2 = await searchEntries(db, q, opts.owner_id, void 0, pagesLimit + 1, targetLibraries);
    pagesTruncated = hits2.length > pagesLimit;
    pages = hits2.slice(0, pagesLimit);
  } else {
    const listed = await listEntries(db, {
      owner_id: opts.owner_id,
      library: targetLibraries,
      exclude_kind: ["library_map"],
      only_paged: true,
      // 三元組值格帶庫後不能被當成「頁」列出來（#174）
      limit: pagesLimit + 1,
      without_total: true
    });
    pagesTruncated = listed.entries.length > pagesLimit;
    pages = listed.entries.slice(0, pagesLimit);
  }
  const entityNames = [];
  {
    const seen = /* @__PURE__ */ new Set();
    for (const lib of scopedLibraries) {
      for (const name of lib.matched_entities) {
        if (seen.has(name)) continue;
        seen.add(name);
        entityNames.push(name);
        if (entityNames.length >= MAX_GRAPH_ENTITIES) break;
      }
      if (entityNames.length >= MAX_GRAPH_ENTITIES) break;
    }
  }
  const graphFacts = [];
  if (entityNames.length > 0) {
    const seenEdge = /* @__PURE__ */ new Set();
    for (const entity of entityNames) {
      if (graphFacts.length >= MAX_GRAPH_FACTS) break;
      let result;
      try {
        result = await graphNeighbors(db, entity, {
          depth: opts.graph_depth,
          owner_id: opts.owner_id,
          library: targetLibraries
        });
      } catch {
        continue;
      }
      for (const n2 of result.neighbors) {
        const edge = neighborToEdge(n2);
        const key = `${edge.subject}\0${edge.predicate}\0${edge.object}`;
        if (seenEdge.has(key)) continue;
        seenEdge.add(key);
        graphFacts.push(edge);
        if (graphFacts.length >= MAX_GRAPH_FACTS) break;
      }
    }
  }
  const candidateLibraries = [];
  for (const l of scopedLibraries) if (!candidateLibraries.includes(l.library)) candidateLibraries.push(l.library);
  for (const i of scopedIndexes) if (!candidateLibraries.includes(i.library)) candidateLibraries.push(i.library);
  if (allowed) {
    for (const l of allowed) if (!candidateLibraries.includes(l)) candidateLibraries.push(l);
  }
  const found = await lookupCards(db, q, { owner_id: opts.owner_id, libraries: candidateLibraries, allowed });
  const sufficiency = cardsSufficient(q, found.cards);
  let passages = [];
  let recallStats = {
    triggered: false,
    reason: sufficiency.reason,
    embed_calls: 0,
    vector_queries: 0,
    rows_hydrated: 0,
    kept: 0,
    ms: 0
  };
  if (!sufficiency.sufficient && opts.recall) {
    const libs = allowed ? [...allowed] : void 0;
    const r = await opts.recall(q, { owner_id: opts.owner_id, libraries: libs, limit: opts.passage_candidates });
    passages = r.passages;
    recallStats = { ...r.stats, reason: `${sufficiency.reason}\uFF1B${r.stats.reason}` };
  } else if (!sufficiency.sufficient) {
    recallStats = { ...recallStats, reason: `${sufficiency.reason}\uFF1B\u9019\u500B\u74B0\u5883\u6C92\u6709\u539F\u7A3F\u6BB5\u843D\u53EC\u56DE\u5C64` };
  }
  return {
    route,
    vector_used: recallStats.triggered && recallStats.vector_queries > 0,
    libraries_considered: selection.libraries_considered,
    libraries: scopedLibraries,
    indexes: scopedIndexes,
    graph_facts: graphFacts,
    pages,
    pages_count: pages.length,
    pages_truncated: pagesTruncated,
    cards: found.cards,
    cards_found_by: found.found_by,
    index_trail: found.index_trail,
    passages,
    retrieval_stats: { cards_sufficient: sufficiency.sufficient, cards_reason: sufficiency.reason, passage_recall: recallStats },
    // 只有真的走到「關鍵字掃描」那一步才算 partial（目錄卡／卡名命中是精確路徑，不受短查詢窗口影響）
    ...!buildFtsCandidateMatch(q) && (found.found_by === "none" || found.found_by === "keyword_fallback" || route === "all") ? { index_coverage: "partial", coverage_hint: SHORT_QUERY_COVERAGE_HINT } : {}
  };
}

// kbdb/src/routes/retrieve.ts
init_embed();
init_library_predicate();
init_d1();
init_transient_error();
var retrieveRoutes = new Hono2();
retrieveRoutes.get("/", async (c) => {
  const q = c.req.query("q") || c.req.query("question") || "";
  if (!q.trim()) return c.json({ success: false, error: "q required" }, 400);
  const owner_id = c.req.query("owner_id") || void 0;
  const library = parseLibraryList(c.req.query("library"));
  const limitNum = Number(c.req.query("limit"));
  const limit = Number.isFinite(limitNum) && limitNum > 0 ? Math.floor(limitNum) : void 0;
  const pagesLimitRaw = c.req.query("pages_limit");
  const pagesLimitNum = Number(pagesLimitRaw);
  const pages_limit = pagesLimitRaw === "0" ? 0 : Number.isFinite(pagesLimitNum) && pagesLimitNum > 0 ? Math.floor(pagesLimitNum) : void 0;
  const graphDepthNum = Number(c.req.query("graph_depth"));
  const graph_depth = Number.isFinite(graphDepthNum) && graphDepthNum > 0 ? Math.floor(graphDepthNum) : void 0;
  const candNum = Number(c.req.query("passage_candidates"));
  const passage_candidates = Number.isFinite(candNum) && candNum > 0 ? Math.floor(candNum) : void 0;
  try {
    const result = await retrieveForQuestion(dbOf(c.env), q, {
      owner_id,
      library,
      limit,
      pages_limit,
      graph_depth,
      passage_candidates,
      triplet_template: c.req.query("triplet_template") || void 0,
      // 卡不夠才用；向量層沒開的實例不注入（回應照實標「沒有召回層」）
      recall: embedEnabled(c.env) ? (qq, scope) => recallPassages(c.env, qq, scope) : void 0
    });
    return c.json({ success: true, ...result });
  } catch (e) {
    if (isTransientD1Error(e)) throw e;
    return c.json({ success: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

// kbdb/src/actions/execution-log.ts
init_entry_crud();
init_kind();
init_record_crud();
var HANDOFF_PENDING = "pending_big_model";
var HANDOFF_RESOLVED = "resolved";
var HANDOFF_FIELD_MAX = { wf: 120, note: 500 };
var AI_CALLS_JSON_MAX = 1500;
var AI_CALLS_MAX = 20;
var AI_FIELD_MAX = { p: 60, m: 80, s: 60, x: 80 };
var SUCCESS_MESSAGE_MAX = 200;
var FAILED_MESSAGE_MAX = 2e3;
var TARGET_MAX = 300;
var DEFAULT_DAILY_LIMIT = 2e4;
var DEGRADE_RATIO = 0.8;
function dailyLimit(env) {
  const raw2 = env.EXECUTION_LOG_DAILY_WRITE_LIMIT;
  const n2 = raw2 ? parseInt(raw2, 10) : NaN;
  return Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_DAILY_LIMIT;
}
function utcDay4() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function truncate(s, max) {
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + "\u2026";
}
function uid3() {
  return `exlog_${crypto.randomUUID()}`;
}
async function checkUsage(execLogDb, limit) {
  const day = utcDay4();
  const existing = await execLogDb.first("SELECT writes FROM execution_log_usage WHERE day = ?", [day]);
  let count;
  if (existing) {
    count = (existing.writes || 0) + 1;
    await execLogDb.run("UPDATE execution_log_usage SET writes = ? WHERE day = ?", [count, day]);
  } else {
    count = 1;
    await execLogDb.run("INSERT INTO execution_log_usage (day, writes) VALUES (?, ?)", [day, count]);
  }
  if (count > limit) return "skip";
  if (count > limit * DEGRADE_RATIO) return "log_failure_only";
  return "log";
}
var LEGACY_INSERT = `INSERT INTO execution_log (id, workflow_id, owner_id, verdict, duration_ms, message, target, kbdb_rows_written, kbdb_rows_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())`;
var AI_INSERT = `INSERT INTO execution_log (id, workflow_id, owner_id, verdict, duration_ms, message, target, kbdb_rows_written, kbdb_rows_read, created_at, ai_calls, handoff)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch(), ?, ?)`;
function sanitizeAiCalls(raw2) {
  if (!raw2 || typeof raw2 !== "object") return null;
  const o = raw2;
  if (!Array.isArray(o.calls) || o.calls.length === 0) return null;
  const str2 = (v, max) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").slice(0, max);
  const host = (v) => {
    const t = typeof v === "string" ? v.trim() : "";
    if (!t) return "";
    try {
      return new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`).hostname.slice(0, AI_FIELD_MAX.x);
    } catch {
      return "";
    }
  };
  const calls = [];
  let dropped = typeof o.dropped === "number" && o.dropped > 0 ? Math.round(o.dropped) : 0;
  for (const c of o.calls) {
    if (!c || typeof c !== "object") continue;
    const r = c;
    const p = str2(r.p, AI_FIELD_MAX.p);
    if (!p) continue;
    const x = host(r.x);
    const rec = {
      p,
      m: str2(r.m, AI_FIELD_MAX.m),
      s: str2(r.s, AI_FIELD_MAX.s),
      ...x ? { x } : {},
      ok: r.ok === true,
      ms: typeof r.ms === "number" && Number.isFinite(r.ms) ? Math.max(0, Math.round(r.ms)) : 0
    };
    if (calls.length >= AI_CALLS_MAX) {
      dropped++;
      continue;
    }
    calls.push(rec);
  }
  if (calls.length === 0) return null;
  let json = JSON.stringify({ calls, dropped });
  while (json.length > AI_CALLS_JSON_MAX && calls.length > 1) {
    calls.pop();
    dropped++;
    json = JSON.stringify({ calls, dropped });
  }
  return json.length > AI_CALLS_JSON_MAX ? null : json;
}
function accountingLogPayload(input) {
  const ai = sanitizeAiCalls(input.ai_calls);
  return {
    workflow_id: input.workflow_id,
    owner_id: typeof input.owner_id === "string" ? input.owner_id : null,
    verdict: input.verdict,
    duration_ms: Number.isFinite(input.duration_ms) ? Math.max(0, Math.round(input.duration_ms)) : 0,
    message: truncate(input.message ?? "", input.verdict === "failed" ? FAILED_MESSAGE_MAX : SUCCESS_MESSAGE_MAX),
    target: typeof input.target === "string" ? truncate(input.target, TARGET_MAX) : null,
    ...typeof input.kbdb_rows_written === "number" && Number.isFinite(input.kbdb_rows_written) ? { kbdb_rows_written: Math.max(0, Math.round(input.kbdb_rows_written)) } : {},
    ...typeof input.kbdb_rows_read === "number" && Number.isFinite(input.kbdb_rows_read) ? { kbdb_rows_read: Math.max(0, Math.round(input.kbdb_rows_read)) } : {},
    ...ai ? { ai_calls: JSON.parse(ai) } : {},
    ...input.handoff === HANDOFF_PENDING ? { handoff: HANDOFF_PENDING } : {}
  };
}
function isMissingColumn(e) {
  return /no such column|has no column named/i.test(e instanceof Error ? e.message : String(e));
}
function parseAiCalls(raw2) {
  if (!raw2) return void 0;
  try {
    const v = JSON.parse(raw2);
    return Array.isArray(v?.calls) ? v : void 0;
  } catch {
    return void 0;
  }
}
async function recordExecutionLog(execLogDb, env, input) {
  const limit = dailyLimit(env);
  let mode;
  try {
    mode = await checkUsage(execLogDb, limit);
  } catch {
    mode = "log";
  }
  if (mode === "skip") return { written: false, mode };
  if (mode === "log_failure_only" && input.verdict !== "failed") return { written: false, mode };
  const ins = buildExecLogInsert(input);
  if (!ins.ai) {
    await execLogDb.run(ins.legacy.sql, ins.legacy.params);
    return { written: true, mode };
  }
  try {
    await execLogDb.run(ins.ai.sql, ins.ai.params);
  } catch (e) {
    if (!isMissingColumn(e)) throw e;
    await execLogDb.run(ins.legacy.sql, ins.legacy.params);
  }
  return { written: true, mode };
}
function buildExecLogInsert(input) {
  const maxLen = input.verdict === "failed" ? FAILED_MESSAGE_MAX : SUCCESS_MESSAGE_MAX;
  const target = input.target ? truncate(String(input.target), TARGET_MAX) : null;
  const base = [
    uid3(),
    input.workflow_id,
    input.owner_id ?? null,
    input.verdict,
    Math.max(0, Math.round(input.duration_ms)),
    truncate(input.message ?? "", maxLen),
    target,
    // inkstone/InkStoneCo#147 ②：只在有帶的時候才存（NULL＝沒算過，不假裝是 0）。
    typeof input.kbdb_rows_written === "number" ? Math.max(0, Math.round(input.kbdb_rows_written)) : null,
    typeof input.kbdb_rows_read === "number" ? Math.max(0, Math.round(input.kbdb_rows_read)) : null
  ];
  const aiJson = sanitizeAiCalls(input.ai_calls);
  const handoff = input.handoff === HANDOFF_PENDING ? HANDOFF_PENDING : null;
  const legacy = { sql: LEGACY_INSERT, params: base };
  if (aiJson === null && handoff === null) return { legacy };
  return { legacy, ai: { sql: AI_INSERT, params: [...base, aiJson, handoff] } };
}
async function recordExecutionLogBatch(execLogDb, env, inputs, proof) {
  if (!inputs.length) return { attempted: 0, written: 0 };
  requireAccountingAtomic(execLogDb);
  const limit = dailyLimit(env), fallbackAt = Date.now();
  const batchId = proof?.batch_id ?? crypto.randomUUID();
  const digest2 = proof?.digest ?? "internal-direct-call";
  const prefix = "acct_" + batchId + "_";
  const events = inputs.map((input, i) => {
    const t = input.accounting_at_ms ?? fallbackAt;
    if (!Number.isSafeInteger(t) || t < 0 || t > 864e13) throw new Error("accounting_timestamp_invalid");
    const day = new Date(t).toISOString().slice(0, 10);
    return { input, i, t, day };
  });
  const counts = /* @__PURE__ */ new Map();
  const offsets = /* @__PURE__ */ new Map();
  for (const e of events) counts.set(e.day, (counts.get(e.day) ?? 0) + 1);
  const readReceipt = async () => {
    const r2 = await execLogDb.first("SELECT digest, attempted, written FROM execution_log_accounting_receipts WHERE batch_id=?", [batchId]);
    if (!r2) return null;
    if (r2.digest !== digest2 || r2.attempted !== inputs.length) throw new AccountingConflict("accounting_batch_conflict");
    return { attempted: r2.attempted, written: r2.written, replayed: true };
  };
  const make = (legacyOnly = false) => {
    offsets.clear();
    const stmts = [{ sql: "INSERT INTO execution_log_accounting_receipts (batch_id,digest,attempted,written) VALUES (?,?,?,0)", params: [batchId, digest2, inputs.length] }];
    for (const [day, n2] of counts) stmts.push({ sql: "INSERT INTO execution_log_usage(day,writes) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET writes=writes+?", params: [day, n2, n2] });
    for (const e of events) {
      const ordinal = (offsets.get(e.day) ?? 0) + 1;
      offsets.set(e.day, ordinal);
      const ins = buildExecLogInsert(e.input), chosen = legacyOnly ? ins.legacy : ins.ai ?? ins.legacy;
      const params = [...chosen.params ?? []];
      params[0] = prefix + String(e.i).padStart(4, "0");
      params.splice(9, 0, Math.floor(e.t / 1e3));
      const sql = chosen.sql.replace("unixepoch()", "?").replace(/VALUES\s*\(([\s\S]+)\)\s*$/, "SELECT $1");
      if (sql === chosen.sql || !/\bSELECT\b/.test(sql)) throw new Error("accounting_insert_shape");
      stmts.push({
        sql: sql + ` WHERE (SELECT CASE WHEN writes-?+?<=? AND (writes-?+?<=? OR ?='failed') THEN 1 ELSE 0 END FROM execution_log_usage WHERE day=?)=1`,
        params: [...params, counts.get(e.day), ordinal, limit, counts.get(e.day), ordinal, limit * DEGRADE_RATIO, e.input.verdict, e.day]
      });
    }
    stmts.push({ sql: "UPDATE execution_log_accounting_receipts SET written=(SELECT COUNT(*) FROM execution_log WHERE id>=? AND id<?) WHERE batch_id=?", params: [prefix, prefix + "\uFFFF", batchId] });
    return stmts;
  };
  try {
    await execLogDb.batch(make());
  } catch (e) {
    const existing = await readReceipt();
    if (existing) return existing;
    if (!isMissingColumn(e)) throw e;
    try {
      await execLogDb.batch(make(true));
    } catch (e2) {
      const r2 = await readReceipt();
      if (r2) return r2;
      throw e2;
    }
  }
  const r = await readReceipt();
  if (!r) throw new Error("accounting_receipt_missing");
  return { attempted: r.attempted, written: r.written };
}
function parseHandoffResult(raw2) {
  if (!raw2) return void 0;
  try {
    const v = JSON.parse(raw2);
    return v && typeof v === "object" && typeof v.at === "number" ? v : void 0;
  } catch {
    return void 0;
  }
}
function fromExecLogRow(workflowId, r) {
  return {
    ...r.id ? { id: r.id } : {},
    workflow_id: workflowId,
    verdict: r.verdict,
    duration_ms: r.duration_ms,
    message: r.message ?? "",
    ...r.target ? { target: r.target } : {},
    ...typeof r.kbdb_rows_written === "number" ? { kbdb_rows_written: r.kbdb_rows_written } : {},
    ...typeof r.kbdb_rows_read === "number" ? { kbdb_rows_read: r.kbdb_rows_read } : {},
    ...parseAiCalls(r.ai_calls) ? { ai_calls: parseAiCalls(r.ai_calls) } : {},
    ...r.handoff ? { handoff: r.handoff } : {},
    ...parseHandoffResult(r.handoff_result) ? { handoff_result: parseHandoffResult(r.handoff_result) } : {},
    recorded_at: r.created_at
  };
}
function fromLegacyRow(workflowId, r) {
  let meta = {};
  try {
    meta = r.metadata_json ? JSON.parse(r.metadata_json) : {};
  } catch {
  }
  return {
    workflow_id: workflowId,
    verdict: meta.verdict ?? "unknown",
    duration_ms: meta.duration_ms ?? 0,
    message: r.content ?? "",
    ...meta.target ? { target: meta.target } : {},
    ...typeof meta.kbdb_rows_written === "number" ? { kbdb_rows_written: meta.kbdb_rows_written } : {},
    ...typeof meta.kbdb_rows_read === "number" ? { kbdb_rows_read: meta.kbdb_rows_read } : {},
    recorded_at: r.created_at
  };
}
async function listExecutionLog(execLogDb, legacyDb, workflowId, ownerId, limit) {
  const cols = "id, verdict, duration_ms, message, target, kbdb_rows_written, kbdb_rows_read, created_at";
  const extra = ["", ", ai_calls, handoff", ", ai_calls, handoff, handoff_result"];
  const build = (level) => ownerId ? `SELECT ${cols}${extra[level]} FROM execution_log
       WHERE workflow_id = ? AND +owner_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?` : `SELECT ${cols}${extra[level]} FROM execution_log
       WHERE workflow_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`;
  const newBinds = ownerId ? [workflowId, ownerId, limit] : [workflowId, limit];
  let newRes;
  for (const level of [2, 1, 0]) {
    try {
      newRes = await execLogDb.all(build(level), newBinds);
      break;
    } catch (e) {
      if (!isMissingColumn(e) || level === 0) throw e;
    }
  }
  const rows = (newRes.results ?? []).map((r) => fromExecLogRow(workflowId, r));
  if (rows.length >= limit) return rows;
  const remaining = limit - rows.length;
  let legacyRows = [];
  try {
    const { entries } = await listEntries(legacyDb, {
      template: "execution_log",
      page_name: workflowId,
      owner_id: ownerId,
      limit: remaining
    });
    legacyRows = entries.map((e) => ({ content: e.content ?? null, metadata_json: e.metadata_json ?? null, created_at: e.created_at }));
  } catch {
    legacyRows = [];
  }
  return [...rows, ...legacyRows.map((r) => fromLegacyRow(workflowId, r))];
}
async function listPendingHandoff(execLogDb, ownerId, limit, state = "pending") {
  const want = state === "resolved" ? HANDOFF_RESOLVED : HANDOFF_PENDING;
  const q = (withResult) => `SELECT id, workflow_id, verdict, duration_ms, message, target, kbdb_rows_written, kbdb_rows_read, created_at, ai_calls, handoff${withResult ? ", handoff_result" : ""}
       FROM execution_log WHERE owner_id = ? AND handoff = ? ORDER BY created_at DESC LIMIT ?`;
  const binds = [ownerId, want, limit];
  try {
    let res;
    try {
      res = await execLogDb.all(q(true), binds);
    } catch (e) {
      if (!isMissingColumn(e)) throw e;
      res = await execLogDb.all(q(false), binds);
    }
    return (res.results ?? []).map((r) => fromExecLogRow(r.workflow_id, r));
  } catch (e) {
    if (isMissingColumn(e)) return [];
    throw e;
  }
}
async function resolveHandoff(execLogDb, ownerId, id, result) {
  const clean2 = (v, max) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
  const wf = clean2(result.wf, HANDOFF_FIELD_MAX.wf);
  const note = clean2(result.note, HANDOFF_FIELD_MAX.note);
  if (!wf && !note) return { ok: false, reason: "empty_result" };
  let row;
  try {
    row = await execLogDb.first(
      "SELECT handoff FROM execution_log WHERE id = ? AND owner_id = ?",
      [id, ownerId]
    );
  } catch (e) {
    if (isMissingColumn(e)) return { ok: false, reason: "migration_pending" };
    throw e;
  }
  if (!row) return { ok: false, reason: "not_found" };
  if (row.handoff !== HANDOFF_PENDING) return { ok: false, reason: "not_pending" };
  const payload = { ...wf ? { wf } : {}, ...note ? { note } : {}, at: Math.floor(Date.now() / 1e3) };
  try {
    const r = await execLogDb.run(
      "UPDATE execution_log SET handoff = ?, handoff_result = ? WHERE id = ? AND owner_id = ? AND handoff = ?",
      [HANDOFF_RESOLVED, JSON.stringify(payload), id, ownerId, HANDOFF_PENDING]
    );
    if (r?.meta?.changes === 0) return { ok: false, reason: "not_pending" };
  } catch (e) {
    if (isMissingColumn(e)) return { ok: false, reason: "migration_pending" };
    throw e;
  }
  return { ok: true, id };
}
async function latestExecutionLog(execLogDb, legacyDb, workflowId, ownerId) {
  const rows = await listExecutionLog(execLogDb, legacyDb, workflowId, ownerId, 1);
  return rows[0] ?? null;
}
var DEFAULT_RETENTION_DAYS = 90;
var CLEANUP_BATCH_LIMIT = 500;
async function purgeLegacyLogs(db, selectIdsSql, binds) {
  const picked = await db.all(selectIdsSql, binds);
  const ids = (picked.results ?? []).map((r) => r.src_id);
  let deleted = 0;
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const ph = chunk.map(() => "?").join(",");
    const res = await db.run(`DELETE FROM entries WHERE id IN (${ph})`, [...chunk]);
    deleted += res.meta?.changes ?? 0;
    await db.run(`DELETE FROM entries WHERE rel_id = '${SYS_BELONGS}' AND src_id IN (${ph})`, [...chunk]);
  }
  return deleted;
}
function legacyRetentionConfigId(ownerId) {
  return `exlog-retention:${ownerId}`;
}
async function getRetentionDays(execLogDb, legacyDb, ownerId) {
  if (!ownerId) return DEFAULT_RETENTION_DAYS;
  const row = await execLogDb.first("SELECT retention_days FROM execution_log_retention_config WHERE owner_id = ?", [ownerId]);
  if (row) return row.retention_days;
  let legacyRow = null;
  try {
    legacyRow = await legacyDb.first("SELECT metadata_json FROM entries WHERE id = ?", [legacyRetentionConfigId(ownerId)]);
  } catch {
    legacyRow = null;
  }
  if (!legacyRow) return DEFAULT_RETENTION_DAYS;
  let days = DEFAULT_RETENTION_DAYS;
  try {
    const parsed = legacyRow.metadata_json ? JSON.parse(legacyRow.metadata_json) : {};
    if (parsed.retention_days === null) {
      days = null;
    } else {
      const n2 = Number(parsed.retention_days);
      days = Number.isFinite(n2) && n2 > 0 ? n2 : DEFAULT_RETENTION_DAYS;
    }
  } catch {
    days = DEFAULT_RETENTION_DAYS;
  }
  try {
    await execLogDb.run(`INSERT INTO execution_log_retention_config (owner_id, retention_days, updated_at)
         VALUES (?, ?, unixepoch())
         ON CONFLICT(owner_id) DO NOTHING`, [ownerId, days]);
  } catch {
  }
  return days;
}
async function setRetentionDays(execLogDb, ownerId, days) {
  await execLogDb.run(`INSERT INTO execution_log_retention_config (owner_id, retention_days, updated_at)
       VALUES (?, ?, unixepoch())
       ON CONFLICT(owner_id) DO UPDATE SET retention_days = excluded.retention_days, updated_at = excluded.updated_at`, [ownerId, days]);
}
async function collectRetentionOverrides(execLogDb, legacyDb) {
  const neverDelete = /* @__PURE__ */ new Set();
  const custom = /* @__PURE__ */ new Map();
  const newRes = await execLogDb.all("SELECT owner_id, retention_days FROM execution_log_retention_config");
  for (const row of newRes.results ?? []) {
    if (row.retention_days === null) neverDelete.add(row.owner_id);
    else if (Number.isFinite(row.retention_days) && row.retention_days > 0) custom.set(row.owner_id, row.retention_days);
  }
  let legacyRes = {};
  try {
    const cfgTpl = await templateIdByName(legacyDb, "execution_log_retention_config");
    if (cfgTpl) {
      const m = membersOf(cfgTpl);
      legacyRes = await legacyDb.all(`SELECT entries.owner_id AS owner_id, entries.metadata_json AS metadata_json FROM ${m.from}`, m.params);
    }
  } catch {
    legacyRes = {};
  }
  for (const row of legacyRes.results ?? []) {
    if (!row.owner_id || neverDelete.has(row.owner_id) || custom.has(row.owner_id)) continue;
    let parsed = {};
    try {
      parsed = row.metadata_json ? JSON.parse(row.metadata_json) : {};
    } catch {
      continue;
    }
    if (parsed.retention_days === null) {
      neverDelete.add(row.owner_id);
    } else {
      const n2 = Number(parsed.retention_days);
      if (Number.isFinite(n2) && n2 > 0) custom.set(row.owner_id, n2);
    }
  }
  return { neverDelete, custom };
}
async function cleanupExpiredLogs(execLogDb, legacyDb) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const { neverDelete, custom } = await collectRetentionOverrides(execLogDb, legacyDb);
  let deleted = 0;
  for (const [ownerId, days] of custom) {
    const cutoff = nowSec - days * 86400;
    const res = await execLogDb.run(`DELETE FROM execution_log WHERE id IN (
           SELECT id FROM execution_log WHERE owner_id = ? AND created_at < ? LIMIT ?
         )`, [ownerId, cutoff, CLEANUP_BATCH_LIMIT]);
    deleted += res.meta?.changes ?? 0;
  }
  {
    const defaultCutoff = nowSec - DEFAULT_RETENTION_DAYS * 86400;
    const excluded = [...neverDelete, ...custom.keys()];
    const sql = excluded.length > 0 ? `DELETE FROM execution_log WHERE id IN (
             SELECT id FROM execution_log WHERE created_at < ?
               AND (owner_id IS NULL OR owner_id NOT IN (${excluded.map(() => "?").join(",")}))
             LIMIT ?
           )` : `DELETE FROM execution_log WHERE id IN (
             SELECT id FROM execution_log WHERE created_at < ? LIMIT ?
           )`;
    const binds = excluded.length > 0 ? [defaultCutoff, ...excluded, CLEANUP_BATCH_LIMIT] : [defaultCutoff, CLEANUP_BATCH_LIMIT];
    const res = await execLogDb.run(sql, binds);
    deleted += res.meta?.changes ?? 0;
  }
  let legacyDeleted = 0;
  const logTplId = await templateIdByName(legacyDb, "execution_log").catch(() => void 0);
  if (logTplId) {
    for (const [ownerId, days] of custom) {
      const cutoff = nowSec - days * 86400;
      legacyDeleted += await purgeLegacyLogs(
        legacyDb,
        `SELECT src_id FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' AND created_at < ? AND +owner_id = ? LIMIT ?`,
        [logTplId, cutoff, ownerId, CLEANUP_BATCH_LIMIT]
      );
    }
    {
      const defaultCutoff = nowSec - DEFAULT_RETENTION_DAYS * 86400;
      const excluded = [...neverDelete, ...custom.keys()];
      const sql = excluded.length > 0 ? `SELECT src_id FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' AND created_at < ?
               AND (+owner_id IS NULL OR +owner_id NOT IN (${excluded.map(() => "?").join(",")}))
             LIMIT ?` : `SELECT src_id FROM entries WHERE dst_id = ? AND rel_id = '${SYS_BELONGS}' AND created_at < ? LIMIT ?`;
      const binds = excluded.length > 0 ? [logTplId, defaultCutoff, ...excluded, CLEANUP_BATCH_LIMIT] : [logTplId, defaultCutoff, CLEANUP_BATCH_LIMIT];
      legacyDeleted += await purgeLegacyLogs(legacyDb, sql, binds);
    }
  }
  return { deleted, legacy_deleted: legacyDeleted, checked_overrides: neverDelete.size + custom.size };
}
var EXEC_LOG_TABLES = ["execution_log", "execution_log_usage", "execution_log_retention_config"];
async function probeExecLogDb(getDb) {
  try {
    const db = getDb();
    const r = await db.all(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${EXEC_LOG_TABLES.map(() => "?").join(",")})`,
      EXEC_LOG_TABLES
    );
    const have = new Set((r.results ?? []).map((x) => x.name));
    const missing = EXEC_LOG_TABLES.filter((t) => !have.has(t));
    return missing.length === 0 ? { ok: true, missing } : { ok: false, missing, reason: "\u57F7\u884C\u7D00\u9304\u5EAB\u7F3A\u8868\uFF1A\u8CC7\u6599\u5C64\u5347\u7D1A\uFF08acr update\uFF0F\u5B89\u88DD\u5668\u300C\u66F4\u65B0\u300D\uFF09\u6703\u81EA\u52D5\u88DC\u4E0A" };
  } catch (e) {
    return { ok: false, missing: EXEC_LOG_TABLES, reason: e instanceof Error ? e.message : String(e) };
  }
}

// kbdb/src/routes/execution-log.ts
init_d1();
var executionLogRoutes = new Hono2();
executionLogRoutes.post("/record", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.workflow_id || body.verdict !== "success" && body.verdict !== "failed") {
    return c.json({ success: false, error: 'workflow_id \u8207 verdict("success"|"failed") \u5FC5\u586B' }, 400);
  }
  const result = await recordExecutionLog(execLogDbOf(c.env), c.env, {
    workflow_id: body.workflow_id,
    owner_id: body.owner_id ?? null,
    verdict: body.verdict,
    duration_ms: typeof body.duration_ms === "number" ? body.duration_ms : 0,
    message: body.message ?? "",
    target: body.target ?? null,
    ...typeof body.kbdb_rows_written === "number" ? { kbdb_rows_written: body.kbdb_rows_written } : {},
    ...typeof body.kbdb_rows_read === "number" ? { kbdb_rows_read: body.kbdb_rows_read } : {},
    ...body.ai_calls !== void 0 ? { ai_calls: body.ai_calls } : {},
    ...typeof body.handoff === "string" ? { handoff: body.handoff } : {}
  });
  return c.json({ success: true, ...result });
});
executionLogRoutes.get("/", async (c) => {
  const workflowId = c.req.query("workflow_id");
  if (!workflowId) return c.json({ success: false, error: "workflow_id \u5FC5\u586B" }, 400);
  const ownerId = c.req.query("owner_id") || void 0;
  const limitParam = c.req.query("limit");
  const limit = boundedInt(limitParam, { what: "execution-log limit", fallback: 10, min: 1, max: 100, fix: "use limit<=100" });
  const executions = await listExecutionLog(execLogDbOf(c.env), dbOf(c.env), workflowId, ownerId, limit);
  return c.json({ success: true, executions });
});
executionLogRoutes.get("/handoff", async (c) => {
  const ownerId = c.req.query("owner_id");
  if (!ownerId) return c.json({ success: false, error: "owner_id \u5FC5\u586B" }, 400);
  const limit = boundedInt(c.req.query("limit"), { what: "execution-log handoff limit", fallback: 20, min: 1, max: 100, fix: "use limit<=100" });
  const state = c.req.query("state") === "resolved" ? "resolved" : "pending";
  const executions = await listPendingHandoff(execLogDbOf(c.env), ownerId, limit, state);
  return c.json({ success: true, executions });
});
executionLogRoutes.post("/handoff/resolve", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.owner_id || !body.id) return c.json({ success: false, error: "owner_id \u8207 id \u5FC5\u586B" }, 400);
  const r = await resolveHandoff(execLogDbOf(c.env), body.owner_id, String(body.id), { wf: body.wf, note: body.note });
  if (r.ok) return c.json({ success: true, id: r.id, handoff: "resolved" });
  const status = r.reason === "not_found" ? 404 : r.reason === "migration_pending" ? 503 : r.reason === "empty_result" ? 400 : 409;
  return c.json({ success: false, error: r.reason }, status);
});
executionLogRoutes.get("/latest", async (c) => {
  const workflowId = c.req.query("workflow_id");
  if (!workflowId) return c.json({ success: false, error: "workflow_id \u5FC5\u586B" }, 400);
  const ownerId = c.req.query("owner_id") || void 0;
  const execution = await latestExecutionLog(execLogDbOf(c.env), dbOf(c.env), workflowId, ownerId);
  return c.json({ success: true, execution });
});
executionLogRoutes.get("/retention", async (c) => {
  const ownerId = c.req.query("owner_id");
  if (!ownerId) return c.json({ success: false, error: "owner_id \u5FC5\u586B" }, 400);
  const retentionDays = await getRetentionDays(execLogDbOf(c.env), dbOf(c.env), ownerId);
  return c.json({ success: true, owner_id: ownerId, retention_days: retentionDays, default_days: DEFAULT_RETENTION_DAYS });
});
executionLogRoutes.put("/retention", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.owner_id) return c.json({ success: false, error: "owner_id \u5FC5\u586B" }, 400);
  const days = body.retention_days;
  if (days !== null && (typeof days !== "number" || !Number.isFinite(days) || days <= 0)) {
    return c.json({ success: false, error: "retention_days \u5FC5\u9808\u662F\u6B63\u6574\u6578\uFF0C\u6216 null\uFF08\u4EE3\u8868\u4E0D\u522A\u9664\uFF09" }, 400);
  }
  await setRetentionDays(execLogDbOf(c.env), body.owner_id, days === null ? null : Math.round(days));
  return c.json({ success: true, owner_id: body.owner_id, retention_days: days === null ? null : Math.round(days) });
});
executionLogRoutes.post("/cleanup", async (c) => {
  const result = await cleanupExpiredLogs(execLogDbOf(c.env), dbOf(c.env));
  return c.json({ success: true, ...result });
});

// kbdb/src/actions/schema-generation.ts
var GENERATIONS = [
  {
    n: 1,
    file: "0001_base.sql",
    what: "\u6838\u5FC3\u5169\u5F35\u8868\uFF08entries\uFF0Ftemplates\uFF09\u8207\u57FA\u672C\u7D22\u5F15",
    checks: [
      { kind: "table", name: "entries" },
      { kind: "table", name: "templates" },
      // 🔴 這裡原本還探 `idx_entries_owner`，0012 把那支拿掉了（它是 0009
      // idx_entries_owner_created 的重複前綴）⇒ 繼續探它的話，**套過 0012 的實例
      // 會被判成「連第 1 代都沒套」**，而 actual_generation 在第一個缺口就停
      // ⇒ /health 會把一台最新的實例報成落後十幾代。探針探的是「現在還在不在」，
      // 不是「歷史上曾經建過」——同 0002／0006 那段「套過又拆了與從沒套過分不出來」
      // 的判準（判的是現在能不能用）。
      // 🔴 idx_entries_type 也一樣：0015（種類退場，Arcrun#301）把它拆了——它是為舊的種類欄建的，
      // 欄退場後沒有查詢用它。繼續探它，套過 0015 的實例會被判成「連第 1 代都沒套」。
      { kind: "template", name: "recipe_stat" }
    ]
  },
  {
    n: 2,
    file: "0002_credentials.sql",
    what: "\uFF08\u5DF2\u9000\u5F79\uFF09\u7368\u7ACB credentials \u8868",
    checks: [],
    unprobeable: "0006 \u6703\u628A\u9019\u5F35\u8868\u62C6\u6389 \u21D2\u300C\u5957\u904E\u53C8\u62C6\u4E86\u300D\u8207\u300C\u5F9E\u4F86\u6C92\u5957\u904E\u300D\u4E8B\u5F8C\u9577\u5F97\u4E00\u6A21\u4E00\u6A23\uFF0Cschema \u5206\u4E0D\u51FA\u4F86\u3002\u5B83\u4E5F\u4E0D\u5F71\u97FF\u4EFB\u4F55\u73FE\u884C\u67E5\u8A62\uFF0C\u6545\u4E00\u5F8B\u8996\u70BA\u5DF2\u6EFF\u8DB3\uFF08\u5224\u6E96\u662F\u300C\u73FE\u5728\u80FD\u4E0D\u80FD\u7528\u300D\uFF0C\u4E0D\u662F\u300C\u6B77\u53F2\u8D70\u904E\u54EA\u4E9B\u6B65\u300D\uFF09\u3002"
  },
  {
    n: 3,
    file: "0003_library_map.sql",
    what: "\u85CF\u66F8\u5730\u5716\uFF08library_map\uFF09\u7684 sheet \u5B9A\u7FA9",
    checks: [{ kind: "template", name: "library_map" }]
  },
  {
    n: 4,
    file: "0004_execution_log_template.sql",
    what: "\u57F7\u884C\u7D00\u9304\uFF08execution_log\uFF09\u7684 sheet \u5B9A\u7FA9",
    checks: [{ kind: "template", name: "execution_log" }]
  },
  {
    n: 5,
    file: "0005_credential_template.sql",
    what: "\u6191\u8B49\u76EE\u9304\uFF08credential\uFF09\u7684 sheet \u5B9A\u7FA9",
    checks: [{ kind: "template", name: "credential" }]
  },
  {
    n: 6,
    file: "0006_drop_credentials_table.sql",
    what: "\u820A credentials \u8868\u9000\u5834\uFF08D38 \u570D\u7246\u4FEE\u5FA9\uFF09",
    checks: [{ kind: "no_table", name: "credentials" }]
  },
  {
    n: 7,
    file: "0007_tree_record_model.sql",
    what: "\u6A39\u72C0 record \u6A21\u578B\uFF1A\u95DC\u4FC2\u4F4F\u5728 entries \u7684 src_id\uFF0Frel_id\uFF0Fdst_id \u4E09\u500B\u6307\u6A19\u6B04",
    checks: [
      { kind: "entries_column", name: "src_id" },
      { kind: "entries_column", name: "rel_id" },
      { kind: "entries_column", name: "dst_id" },
      { kind: "index", name: "idx_entries_rel_src" },
      // 🔴 這裡原本還探 `idx_entries_rel_dst`，0014 把那支拿掉了（它是 0011
      // idx_entries_dst_rel_created 的重複前綴）——同第 1 代拿掉 idx_entries_owner 的理由：
      // 繼續探它，套過 0014 的實例會被判成「停在第 6 代」（inkstone/Arcrun#218 c18235）。
      { kind: "entry", id: "sys_root" },
      { kind: "entry", id: "sys_belongs" },
      { kind: "entry", id: "sys_field_of" },
      // 舊表還在＝0007 的資料搬遷沒跑完（它的最後一句就是拆掉它）。
      // 🪦 entry_values 2026-08-15 廢除；「看到它＝那台沒跟上，不是它還合法」。
      { kind: "no_table", name: "entry_values" }
    ]
  },
  {
    n: 8,
    file: "0008_entries_content_index.sql",
    what: "entries.content \u7D22\u5F15\u2014\u2014graph \u9130\u5C45\u67E5\u8A62\u5F9E\u7BC0\u9EDE\u540D\u76F4\u63A5\u67E5\uFF08\u4E0D\u6488\u5168\u8868\uFF09\uFF0CArcrun#168 \u6839\u56E0\u4FEE\u5FA9\u7684\u5730\u57FA",
    checks: [{ kind: "index", name: "idx_entries_content" }]
  },
  {
    n: 9,
    file: "0009_entries_list_indexes.sql",
    what: "entries \u5217\u8868\uFF0F\u5B58\u5728\u6027\u7D22\u5F15\u2014\u2014list \u7AEF\u9EDE\u4E0D\u518D\u6392\u5E8F\u6574\u500B owner\u3001\u300C\u9019\u5F35\u5361\u5728\u4E0D\u5728\u300D\u53EA\u8B80\u547D\u4E2D\u5217\uFF08Arcrun#210 D1 \u514D\u8CBB\u5C64\u4E09\u5929\u9023\u71D2\u7684\u6839\u56E0\u4FEE\u5FA9\uFF09\uFF1B\u53E6\u6709 owner\uFF0B\u5EAB\u7D22\u5F15\uFF0C\u5217\u67D0\u5EAB\u7684\u5361\u53EA\u8B80\u90A3\u500B\u5EAB\uFF08Arcrun#390\uFF0C\u6BCF\u5F35\u5361\u7D04 +6 \u5217\u5BEB\u5165\uFF09",
    // 🔴 原本還探 idx_entries_owner_type_created，0015 把它拆了（理由同第 1 代的 idx_entries_type）。
    checks: [
      { kind: "index", name: "idx_entries_owner_created" },
      { kind: "index", name: "idx_entries_source" },
      { kind: "index", name: "idx_entries_owner_library_created" }
    ]
  },
  {
    n: 10,
    file: "0010_entries_fts_trigram.sql",
    what: "entries.content \u5168\u6587\u641C\u5C0B\u7D22\u5F15\uFF08FTS5 trigram\uFF09\u2014\u2014keyword \u641C\u5C0B\u8B80\u53D6\u91CF\u8207 owner \u7E3D\u5217\u6578\u812B\u9264\uFF08Arcrun#223 c9985 \u6839\u56E0\u2462\u4FEE\u5FA9\uFF09",
    checks: [{ kind: "table", name: "entries_fts" }]
  },
  {
    n: 11,
    file: "0011_records_list_index.sql",
    what: "sheet \u6210\u54E1\u6E05\u55AE\u7D22\u5F15\u2014\u2014by-template \u6E05\u55AE\u53EA\u8B80 offset+limit \u5217\u3001\u4E0D\u518D\u6392\u5E8F\u6574\u5F35 sheet\uFF08Arcrun#218 \u6B98\u7559\uFF1A\u8B80\u53D6\u5217\u6578\u4E0D\u96A8\u5EAB\u5927\u5C0F\u9577\uFF09",
    checks: [{ kind: "index", name: "idx_entries_dst_rel_created" }],
    // 這一代多加的那支無條件索引，讓每張卡多付 40 列（1,116 → 1,156）。
    // 留著這個數字不是考古：落後一代的實例現在就該被告知它自己那一代的價錢。
    rows_per_card: 1162
  },
  {
    n: 12,
    file: "0012_entries_write_amplification.sql",
    what: "entries \u7D22\u5F15\u7A05\u7626\u8EAB\u2014\u2014\u9001\u4E00\u5F35\u5361\u7684 rows_written \u6E1B\u5C11 38%\uFF0C\u7B2C\u4E00\u6B21\u62D6\u8CC7\u6599\u593E\u9032\u4F86\u4E0D\u6703\u7576\u5929\u649E\u5230\u514D\u8CBB\u5C64\u5BEB\u5165\u4E0A\u9650\uFF08InkStoneCo#140\uFF09",
    // 三支條件索引的名字帶 `_present` 後綴就是這一代的指紋：同名重建在事後看起來
    // 與「從沒套過」一模一樣，改名才分得出來（見該 migration 檔頭③）。
    checks: [
      { kind: "index", name: "idx_entries_parent_present" },
      { kind: "index", name: "idx_entries_page_present" },
      { kind: "index", name: "idx_entries_hash_present" }
    ],
    rows_per_card: 748
  },
  {
    n: 13,
    file: "0013_embed_pending_index.sql",
    what: "embed \u56DE\u586B\uFF0F\u4E16\u4EE3\u6838\u5C0D\u7D22\u5F15\u2014\u2014/embed/backfill\u3001/embed/reconcile \u7684\u8B80\u53D6\u91CF\u8207\u5F85\u88DC\u5D4C\uFF0F\u5DF2\u5D4C\u5165\u7B46\u6578\u6210\u6B63\u6BD4\uFF0C\u8207 owner \u7E3D\u5217\u6578\u812B\u9264\uFF08Arcrun#240\uFF09",
    checks: [
      { kind: "index", name: "idx_entries_pending_embed" },
      { kind: "index", name: "idx_entries_embedded_current" }
    ]
  },
  {
    n: 14,
    file: "0014_card_write_trim.sql",
    what: "\u9001\u4E00\u5F35\u5361\u7684\u5BEB\u5165\u518D\u7626\u4E00\u6BB5\u2014\u2014\u62C6\u6389\u91CD\u8907\u7684\u95DC\u4FC2\u7D22\u5F15\u3001\u85CF\u66F8\u5730\u5716\uFF0F\u6642\u901F\u8868\u7684\u8A08\u6578\u683C\u4E0D\u518D\u9032\u5168\u6587\u7D22\u5F15\uFF08Arcrun#218 c18235\uFF09",
    // `_v2` 觸發器是這一代的指紋（同名重建事後看不出來，同 0012 `_present` 的理由）。
    checks: [
      { kind: "trigger", name: "entries_fts_ai_v2" },
      { kind: "trigger", name: "entries_fts_ad_v2" },
      { kind: "trigger", name: "entries_fts_au_v2" },
      { kind: "no_index", name: "idx_entries_rel_dst" }
    ],
    // card-rows-written-gate.test.ts「③ 現行」實測（6 段＋5 條的形狀）；同一支閘量第 12 代是 743。
    // 用 leo 舉的真卡量（card-upload-ledger.test.ts）：第一次送 699 → 615、改過再送 904 → 764。
    rows_per_card: 673
  },
  {
    n: 15,
    file: "0015_kind_is_template.sql",
    what: "\u7A2E\u985E\u9000\u5834\u2014\u2014\u4E00\u7B46\u8CC7\u6599\u662F\u4EC0\u9EBC\uFF0C\u53EA\u7531\u5B83\u5C6C\u65BC\u54EA\u500B template \u6C7A\u5B9A\uFF1B\u820A\u7A2E\u985E\u6B04\u7684\u5169\u652F\u7D22\u5F15\u62C6\u6389\uFF08Arcrun#301\uFF09",
    // 事實判準：搬遷標記在（最後一句才寫，所以它在＝每一視窗都跑完了）、兩支舊索引不在。
    checks: [
      { kind: "entry", id: "sys_kind_attached" },
      { kind: "no_index", name: "idx_entries_type" },
      { kind: "no_index", name: "idx_entries_owner_type_created" }
    ],
    // card-rows-written-gate.test.ts「③ 現行」實測（6 段＋5 條的形狀），第 14 代是 667。
    // 變少的原因：拆掉兩支為舊種類欄而建的索引，每一列（卡段、值格、關係列）都少付兩筆索引寫入，
    // 比每個內容 entry 多出來的那一條歸屬關係（6 段 ＝ 6 條）還多。
    rows_per_card: 531
  },
  {
    n: 16,
    file: "0016_field_value_index.sql",
    what: "\u6B04\u4F4D\u503C\u7D22\u5F15\u2014\u2014\u300C\u67D0 template \u7684\u67D0\u4E00\u683C\u7B49\u65BC X\u300D\u4E00\u53E5\u67E5\u5230\u90A3\u4E00\u9801\uFF0C\u4E0D\u518D\u7FFB\u5225\u7684 template \u7684\u540C\u503C\u683C\u5B50\uFF08AHub \u5217\u7968\uFF0Cleo 2026-11-04\uFF09",
    // 衍生索引只收「開過」的欄位（POST /records/field-index），沒開的欄位寫入一列都不多付
    // ⇒ 送一張卡的寫入不變（三元組沒開），rows_per_card 沿用第 15 代。
    checks: [
      { kind: "table", name: "field_value_index_spec" },
      { kind: "table", name: "field_value_index" },
      { kind: "trigger", name: "field_value_index_ai" },
      { kind: "trigger", name: "field_value_index_au" },
      { kind: "trigger", name: "field_value_index_ad" }
    ],
    rows_per_card: 531
  },
  {
    n: 17,
    file: "0017_card_row.sql",
    what: "\u4E00\u5F35\u5361\u4E00\u5217\u2014\u2014records \u7684\u5C6C\u6027\u6253\u5305\u5728\u8EAB\u5206\u5217\u7684 JSON \u88E1\uFF08entries \u52A0 props\uFF0Ftpl_id\uFF0Ffmt\u3001templates \u52A0\u5B58\u6CD5\u65D7\u6A19\u8207\u642C\u9077\u9032\u5EA6\uFF1BD100 \u7B2C\u2462\u6B65\uFF0Cinkstone/Arcrun#481\uFF09",
    // 只加欄與索引、不搬資料：沒有 template 切到新存法之前，寫入與讀取都和第 16 代一字不差 ⇒ rows_per_card 沿用。
    // inkstone/Arcrun#174：三元組的 subject／object 值格跟著 record 的庫標庫（受限庫的實體名字不外洩），
    // 每個標了庫的 entry 在庫索引上多寫 1 列 ⇒ 一張卡（5 條三元組）多 10 列：531 → 548（現場量到，card-rows-written-gate）。
    // 這是有意、看得見的增加：換到「沒授權該庫的人搜不到它的實體名」。
    checks: [
      { kind: "entries_column", name: "props" },
      { kind: "entries_column", name: "tpl_id" },
      { kind: "entries_column", name: "fmt" }
      // 🔴 idx_entries_tpl_member 刻意不列為必備（inkstone/Arcrun#481）：它是可重建的加速索引（D100），
      // 安裝器為省額度會先跳過，列進來就讓 /health 永遠卡在第 16 代。沒有 card 列之前它一列都不存（partial index，tpl_id IS NOT NULL）；
      // 查詢不會因此退成全表掃描——template 切成一卡一列的第一步（card-format copy）會先確保它存在（ensureMemberIndex）。
    ],
    rows_per_card: 548
  },
  {
    n: 18,
    file: "0018_tree_node_fields.sql",
    what: "\u6A39\u7684\u7BC0\u9EDE\u6B04\u4F4D\u2014\u2014entries \u52A0 sort_key\uFF08\u5144\u5F1F\u9806\u5E8F\uFF09\uFF0Forigin\uFF08\u4F86\u6E90\uFF09\uFF0Fcreated_by\uFF0Fperm_class\uFF08\u6B0A\u9650\u985E\u5225\uFF09\uFF1B\u5B50\u6A39\u8207\u7956\u5148\u7528\u905E\u8FF4\u67E5\u8A62\u73FE\u7B97\uFF08D100 3.3\uFF0Cinkstone/Arcrun#550\uFF09",
    // 只加欄、不加索引、舊列全 NULL ⇒ 寫入與第 17 代一字不差，rows_per_card 沿用。
    checks: [
      { kind: "entries_column", name: "sort_key" },
      { kind: "entries_column", name: "origin" },
      { kind: "entries_column", name: "created_by" },
      { kind: "entries_column", name: "perm_class" }
    ],
    rows_per_card: 548
  }
];
var EXPECTED_GENERATION = GENERATIONS[GENERATIONS.length - 1].n;
var LEDGER_FILES = GENERATIONS.map((g) => g.file);
var LEDGER_NUMBERS = GENERATIONS.map((g) => g.n);
var FREE_TIER_DAILY_WRITES = 1e5;
var RETIRED_TABLES = ["entry_values", "credentials"];
async function readEntriesColumns(db, ddl) {
  const cols = /* @__PURE__ */ new Set();
  try {
    const r = await db.all("PRAGMA table_info(entries)");
    for (const row of r.results ?? []) if (row?.name) cols.add(String(row.name));
  } catch {
  }
  if (cols.size > 0) return cols;
  if (!ddl) return cols;
  const open = ddl.indexOf("(");
  const body = open >= 0 ? ddl.slice(open + 1) : ddl;
  for (const line of body.split(/[\n,]/)) {
    const m = /^\s*"?([A-Za-z_][A-Za-z0-9_]*)"?\s+(TEXT|INTEGER|REAL|BLOB|NUMERIC)/i.exec(line);
    if (m) cols.add(m[1]);
  }
  return cols;
}
async function probeDataLayer(db) {
  let facts;
  try {
    const [tableRows, indexRows] = await Promise.all([
      db.all("SELECT name, sql FROM sqlite_master WHERE type = 'table'"),
      // 觸發器與索引同一句撈（第 14 代的指紋是觸發器名，見 GENERATIONS）——探針句數不變。
      db.all("SELECT name, type FROM sqlite_master WHERE type IN ('index', 'trigger')")
    ]);
    const tables = new Set((tableRows.results ?? []).map((r) => r.name));
    const schemaRows = indexRows.results ?? [];
    const indexes = new Set(schemaRows.filter((r) => (r.type ?? "index") === "index").map((r) => r.name));
    const triggers = new Set(schemaRows.filter((r) => r.type === "trigger").map((r) => r.name));
    const entriesDdl = (tableRows.results ?? []).find((r) => r.name === "entries")?.sql ?? null;
    const entriesColumns = tables.has("entries") ? await readEntriesColumns(db, entriesDdl) : /* @__PURE__ */ new Set();
    const wantedTemplates = uniq(
      GENERATIONS.flatMap(
        (g) => g.checks.filter((c) => c.kind === "template").map((c) => c.name)
      )
    );
    const wantedEntries = uniq(
      GENERATIONS.flatMap(
        (g) => g.checks.filter((c) => c.kind === "entry").map((c) => c.id)
      )
    );
    const templates = tables.has("templates") ? await pluck(db, `SELECT name FROM templates WHERE name IN (${qs(wantedTemplates)})`, wantedTemplates, "name") : /* @__PURE__ */ new Set();
    const entries = tables.has("entries") ? await pluck(db, `SELECT id FROM entries WHERE id IN (${qs(wantedEntries)})`, wantedEntries, "id") : /* @__PURE__ */ new Set();
    facts = { tables, indexes, triggers, entriesColumns, templates, entries };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      summary: `\u8CC7\u6599\u5C64\u63A2\u6E2C\u5931\u6557\u2014\u2014\u9023 schema \u90FD\u8B80\u4E0D\u5230\uFF08${detail}\uFF09\u3002\u9019\u53F0\u7684\u77E5\u8B58\u5EAB\u73FE\u5728\u4E0D\u53EF\u7528\u3002`,
      expected_generation: EXPECTED_GENERATION,
      actual_generation: -1,
      behind_by: -1,
      missing: [],
      slow_only: false,
      missing_indexes: [],
      legacy_tables: [],
      remedy: "\u78BA\u8A8D D1 binding\uFF08DB\uFF09\u6307\u5411\u6B63\u78BA\u7684 arcrun-kbdb\uFF0C\u4E26\u91CD\u8DD1\u5B89\u88DD\u5668\u6216 `acr update`\u3002",
      probe_error: detail
    };
  }
  const missing = [];
  let onlyIndexesFailed = true;
  const missingIndexes = [];
  for (const g of GENERATIONS) {
    if (g.unprobeable) continue;
    const failed = g.checks.filter((c) => explain(c, facts) !== null);
    const evidence = g.checks.map((c) => explain(c, facts)).filter((e) => e !== null);
    if (evidence.length > 0) missing.push({ generation: g.n, migration: g.file, what: g.what, evidence });
    for (const c of failed) {
      if (c.kind === "index") missingIndexes.push(c.name);
      else onlyIndexesFailed = false;
    }
  }
  const slowOnly = missing.length > 0 && onlyIndexesFailed;
  let actual = 0;
  for (const g of GENERATIONS) {
    if (missing.some((m) => m.generation === g.n)) break;
    actual = g.n;
  }
  const legacy = RETIRED_TABLES.filter((t) => facts.tables.has(t));
  const ok = missing.length === 0;
  const behind = EXPECTED_GENERATION - actual;
  return {
    ok,
    write_cost: writeCostFor(actual),
    summary: ok ? `\u8CC7\u6599\u5C64\u8207\u7A0B\u5F0F\u78BC\u540C\u4EE3\uFF08\u7B2C ${actual} \u4EE3\uFF09\u3002` : slowOnly ? (
      // inkstone/Arcrun#406：只缺加速索引＝服務可用、比較慢；不要說「落後 N 代」「會 500」
      // （「連續滿足才算代數」會把一支索引放大成落後好幾代）。
      `\u8CC7\u6599\u5C64\u5C11 ${missingIndexes.length} \u652F\u52A0\u901F\u7D22\u5F15\uFF08${missingIndexes.join("\u3001")}\uFF09\uFF1A\u670D\u52D9\u53EF\u7528\uFF0C\u53EA\u662F\u90E8\u5206\u67E5\u8A62\u6703\u6BD4\u8F03\u6162\u3002\u5B89\u88DD\u5668\u70BA\u4E86\u4E0D\u8D85\u904E\u6BCF\u65E5\u5BEB\u5165\u984D\u5EA6\uFF0C\u6703\u628A\u4F30\u8A08\u6210\u672C\u5927\u7684\u52A0\u901F\u7D22\u5F15\u5148\u8DF3\u904E\uFF1B\u88DC\u9F4A\u8981\u5728\u984D\u5EA6\u5920\u6642\u91CD\u8DD1\u4E00\u6B21\u66F4\u65B0\u3002`
    ) : `\u{1F534} \u8CC7\u6599\u5C64\u843D\u5F8C ${behind} \u4EE3\uFF1A\u9019\u53F0\u505C\u5728\u7B2C ${actual} \u4EE3\uFF0C\u9019\u4EFD\u7A0B\u5F0F\u78BC\u9700\u8981\u7B2C ${EXPECTED_GENERATION} \u4EE3\u3002\u7F3A ${missing.map((m) => m.migration).join("\u3001")}\u3002` + (legacy.length > 0 ? `\u820A\u8868\u9084\u5728\uFF1A${legacy.join("\u3001")}\u3002` : "") + "\u5728\u88DC\u9F4A\u4E4B\u524D\uFF0C\u51E1\u662F\u78B0\u5230\u9019\u5E7E\u4EE3\u65B0\u589E\u7D50\u69CB\u7684\u67E5\u8A62\u90FD\u6703\u5931\u6557\uFF08\u73FE\u8C61\uFF1D\u4E00\u5806 500\uFF09\u3002",
    expected_generation: EXPECTED_GENERATION,
    actual_generation: actual,
    behind_by: behind,
    missing,
    slow_only: slowOnly,
    missing_indexes: uniq(missingIndexes),
    legacy_tables: legacy,
    remedy: ok ? "\u7121\u9700\u52D5\u4F5C\u3002" : (
      // 補救＝把 kbdb/migrations 每一支依序補跑（冪等）。用哪條路要看這台是怎麼裝的——
      // 🔴 Arcrun#234：`acr update` 是從 **prod 發行頻道** 拉最新版重裝，對一台跑著比 prod 新的
      // stage／直推版的實例，它會把你**降級回 prod 版**（而且 --allow-downgrade 那道閘看不出來，
      // 因為直推不動 bundle_version）。所以刻意分兩種情況講，不要無條件叫人跑 `acr update`。
      "\u628A kbdb/migrations \u5E95\u4E0B\u7684\u6BCF\u4E00\u652F\u4F9D\u5E8F\u88DC\u8DD1\uFF08\u51AA\u7B49\uFF0C\u53EF\u91CD\u8DD1\uFF09\u3002\u505A\u6CD5\u770B\u9019\u53F0\u662F\u600E\u9EBC\u88DD\u7684\uFF1A\u2460 \u4E00\u822C\u81EA\u67B6\u3001\u8981\u8DDF prod \u767C\u884C\u7248\u4E00\u81F4 \u2192 \u91CD\u8DD1\u5B89\u88DD\u5668\uFF0C\u6216\u5728\u88DD\u4E86 CLI \u7684\u6A5F\u5668\u4E0A\u8DD1 `acr update`\u3002\u2461 \u9019\u53F0\u8DD1\u7684\u662F stage\uFF0F\u76F4\u63A8\u7684\u6210\u54C1\uFF08\u7248\u672C\u6BD4 prod \u65B0\uFF09\u2192 **\u4E0D\u8981\u7528 `acr update`\uFF0C\u5B83\u6703\u628A\u4F60\u964D\u7D1A\u56DE prod \u7248**\uFF1B\u8ACB\u7BA1\u7406\u8005\u8DD1\u4E00\u6B21 stage \u5B89\u88DD\u5668\u628A\u8CC7\u6599\u5C64\u88DC\u4E0A\uFF08\u76F4\u63A8\u5DE5\u5177\u53EA\u63DB worker\u3001\u4E0D\u88DC\u8CC7\u6599\u5C64\uFF0C\u898B Arcrun#234\uFF09\u3002"
    )
  };
}
function writeCostFor(actual) {
  const g = GENERATIONS.find((x) => x.n === actual);
  if (!g || g.rows_per_card === void 0) return void 0;
  return {
    rows_per_card: g.rows_per_card,
    free_daily_rows: FREE_TIER_DAILY_WRITES,
    generation: actual,
    measured_by: "kbdb/tests/card-rows-written-gate.test.ts"
  };
}
function explain(c, f) {
  switch (c.kind) {
    case "table":
      return f.tables.has(c.name) ? null : `\u7F3A\u8CC7\u6599\u8868 ${c.name}`;
    case "no_table":
      return f.tables.has(c.name) ? `\u820A\u8CC7\u6599\u8868 ${c.name} \u9084\u5728\uFF08\u8A72\u4EE3\u7684\u6700\u5F8C\u4E00\u6B65\u662F\u62C6\u6389\u5B83\uFF09` : null;
    case "entries_column":
      if (!f.tables.has("entries")) return "\u8B80\u4E0D\u5230 entries \u7684\u6B04\u4F4D\uFF08\u8868\u4E0D\u5B58\u5728\uFF09";
      return f.entriesColumns.has(c.name) ? null : `entries \u7F3A\u6B04\u4F4D ${c.name}`;
    case "index":
      return f.indexes.has(c.name) ? null : `\u7F3A\u7D22\u5F15 ${c.name}`;
    case "no_index":
      return f.indexes.has(c.name) ? `\u820A\u7D22\u5F15 ${c.name} \u9084\u5728\uFF08\u9019\u4E00\u4EE3\u62C6\u6389\u5B83\uFF09` : null;
    case "trigger":
      return f.triggers.has(c.name) ? null : `\u7F3A\u89F8\u767C\u5668 ${c.name}`;
    case "template":
      return f.templates.has(c.name) ? null : `templates \u7F3A ${c.name}`;
    case "entry":
      return f.entries.has(c.id) ? null : `\u7F3A\u7CFB\u7D71\u4FDD\u7559\u5217 ${c.id}`;
  }
}
function uniq(xs) {
  return [...new Set(xs)];
}
function qs(xs) {
  return xs.map(() => "?").join(", ");
}
async function pluck(db, sql, binds, field) {
  if (binds.length === 0) return /* @__PURE__ */ new Set();
  const r = await db.all(sql, [...binds]);
  return new Set((r.results ?? []).map((row) => row[field]));
}

// kbdb/src/routes/usage-brakes.ts
init_record_crud();
init_front_stats();
init_gate();

// kbdb/src/storage/write-buffer.ts
var WRITE_BUFFER_HEADER = "x-arcrun-write-buffer";
var REPLAY_HEADER = "x-arcrun-buffer-replay";
var BUFFERED_WRITE_GATE_WAIT_MS = 2500;
var DRAIN_BACKOFF_MS = [1e3, 2e3, 4e3, 8e3, 15e3, 3e4];
var MAX_ATTEMPTS = 120;
var HOLD_RETRY_MS = 12e4;
var HOLD_MAX_AGE_MS = 48 * 60 * 6e4;
var DONE_KEEP_MS = 60 * 6e4;
var FAILED_KEEP_MS = 7 * 24 * 60 * 6e4;
var MAX_QUEUED = 2e3;
var MAX_BODY_BYTES = 512 * 1024;
var ACCT_FLUSH_MS = 2e4;
var ACCT_FLUSH_EARLY = 100;
var ACCT_FLUSH_CHUNK = 80;
var ACCT_MAX_PENDING = 2e4;
var ACCT_BACKOFF_MS = [5e3, 1e4, 2e4, 4e4, 6e4];
function isBufferEligible(method, path) {
  const m = method.toUpperCase();
  if (m === "POST") return path === "/records" || path === "/records/batch-write";
  if (m === "PATCH") return /^\/records\/[^/]+$/.test(path);
  return false;
}
function isNotExecutedBusy(status, body) {
  if (status !== 503 || !body || typeof body !== "object") return false;
  const b = body;
  return b.error === "kbdb_busy" && (b.reason === "queue_timeout" || b.reason === "d1_overloaded");
}
function isBufferableBusy(status, body, path) {
  if (isNotExecutedBusy(status, body)) return true;
  if (status !== 503 || path !== "/records/batch-write" || !body || typeof body !== "object") return false;
  const b = body;
  return b.error === "kbdb_busy" && b.reason === "transient";
}
function recordIdsOf(path, body) {
  const out = [];
  const m = path.match(/^\/records\/([^/]+)$/);
  if (m && m[1] !== "batch-write") out.push(decodeURIComponent(m[1]));
  if (body && typeof body === "object") {
    const b = body;
    if (typeof b.record_id === "string" && b.record_id) out.push(b.record_id);
    if (Array.isArray(b.ops)) {
      for (const o of b.ops) {
        const op = o;
        if (typeof op?.record_id === "string" && op.record_id) out.push(op.record_id);
        else if (typeof op?.id === "string" && op.id) out.push(op.id);
      }
    }
  }
  return [...new Set(out)];
}
function ownerOf(body) {
  const o = body && typeof body === "object" ? body.owner_id : void 0;
  return typeof o === "string" ? o : "";
}
async function bufferIdFor(method, url, body) {
  const data = new TextEncoder().encode(`${method.toUpperCase()}
${url}
${body}`);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return "wb_" + [...h.slice(0, 12)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
var APP_METHOD = "APP";
var APP_INFLIGHT_LEASE_MS = 5 * 6e4;
var APP_CLAIM_LEASE_MS = 3 * 6e4;
var APP_UID_STRIDE = 1e3;
function appUid(createdAtMs, seq) {
  return Math.floor(createdAtMs) * 1e3 + Math.abs(Math.floor(seq)) % 50 * 20;
}
var IDENTITY_TTL_MS = 10 * 6e4;
var replayHandler = null;
function setReplayHandler(h) {
  replayHandler = h;
}
function getReplayHandler() {
  return replayHandler;
}
var accountingReplays = /* @__PURE__ */ new WeakSet();
function markAccountingReplay(req) {
  accountingReplays.add(req);
  return req;
}
function isAccountingReplay(req) {
  return accountingReplays.has(req);
}
var DO_NAME = "main";
var DO_ORIGIN = "https://write-buffer.internal";
function bufferStub(env) {
  const ns = env.WRITE_BUFFER;
  if (!ns || typeof ns.idFromName !== "function") return null;
  return ns.get(ns.idFromName(DO_NAME));
}
async function callDo(env, path, init) {
  const stub = bufferStub(env);
  if (!stub) return null;
  try {
    const res = await stub.fetch(new Request(`${DO_ORIGIN}${path}`, init));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
function enqueueWrite(env, e) {
  return callDo(env, "/enqueue", { method: "POST", body: JSON.stringify(e) });
}
function bufferStatus(env, id) {
  return callDo(env, `/status/${encodeURIComponent(id)}`);
}
function bufferSummary(env, owner) {
  return callDo(env, `/summary${owner ? `?owner=${encodeURIComponent(owner)}` : ""}`);
}
function acctPendingStatus(env) {
  return callDo(env, "/acct-status");
}
async function acctAdd(env, kind, payload) {
  try {
    const stub = bufferStub(env);
    if (!stub) return { state: "unknown" };
    const res = await stub.fetch(new Request(DO_ORIGIN + "/acct-add", { method: "POST", body: JSON.stringify({ kind, payload }) }));
    const body = await res.json();
    if (res.ok && body?.ok === true && typeof body.pending === "number" && Number.isSafeInteger(body.pending) && body.pending >= 1) return { state: "accepted", pending: body.pending };
    if (res.status === 507 && typeof body?.error === "string" && ["acct_full", "bad_payload", "bad_kind", "acct_storage_unavailable"].includes(body.error)) return { state: "rejected", error: body.error };
  } catch {
  }
  return { state: "unknown" };
}
function acctFlushNow(env) {
  return callDo(env, "/acct-flush", { method: "POST", body: "{}" });
}
function appIntake(env, e) {
  return callDo(env, "/app-intake", { method: "POST", body: JSON.stringify(e) });
}
function appUidAlloc(env) {
  return callDo(env, "/app-uid", { method: "POST", body: "{}" });
}
function appFinish(env, id, o) {
  return callDo(env, "/app-finish", { method: "POST", body: JSON.stringify({ id, ...o }) });
}
function appClaim(env, max = 1) {
  return callDo(env, "/app-claim", { method: "POST", body: JSON.stringify({ max }) });
}
function identityGet(env, k) {
  return callDo(env, "/idc-get", { method: "POST", body: JSON.stringify({ k }) });
}
function identityPut(env, e) {
  return callDo(env, "/idc-put", { method: "POST", body: JSON.stringify(e) });
}
function identityPurge(env, ns, login) {
  return callDo(env, "/idc-purge", { method: "POST", body: JSON.stringify({ ns, login }) });
}
function identityDel(env, k) {
  return callDo(env, "/idc-del", { method: "POST", body: JSON.stringify({ k }) });
}
function pendingRecord(env, recordId, owner) {
  return callDo(env, `/pending-record?record_id=${encodeURIComponent(recordId)}&owner=${encodeURIComponent(owner)}`);
}
function stageClaimAuthority(env, c) {
  return callDo(env, "/stage-claim-authority", { method: "POST", body: JSON.stringify(c) });
}

// kbdb/src/actions/source-ledger.ts
init_gate();
init_front_stats();
init_record_crud();
var SOURCE_DAY_TEMPLATE_ID = "tpl-usage-source";
var SOURCE_DAY_SLOTS = ["day", "caller", "op", "counters"];
var SOURCE_FLUSH_DELAY_MS = 30 * 6e4;
var SOURCE_FLUSH_MAX_REQUESTS = 5e3;
var SOURCE_FLUSH_TOP = 20;
var OTHER = "(other)";
var NUM_KEYS = ["requests", "rows_read", "rows_written", "statements", "d1_ms", "gate_wait_ms", "gate_queued", "read_hits", "status_503", "status_429"];
var lastFlushAt = Date.now();
var ensured = /* @__PURE__ */ new Set();
var flushing = false;
function sourceRecordId(day, caller, op) {
  let h = 2166136261;
  for (const ch of `${caller}${op}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `usage_src_${day}_${h.toString(36)}`;
}
function sourceFlushDue(now = Date.now(), delayMs = SOURCE_FLUSH_DELAY_MS) {
  const p = pendingStats();
  if (p.requests === 0) return false;
  if (p.requests >= SOURCE_FLUSH_MAX_REQUESTS) return true;
  if (p.oldestDay && p.oldestDay < utcDay2(now)) return true;
  return now - lastFlushAt >= delayMs;
}
function zero() {
  return { requests: 0, rows_read: 0, rows_written: 0, statements: 0, d1_ms: 0, gate_wait_ms: 0, gate_queued: 0, read_hits: 0, status_503: 0, status_429: 0, gate_wait_max_ms: 0, last_503_reason: null };
}
function foldForFlush(items, top = SOURCE_FLUSH_TOP) {
  const byDay = /* @__PURE__ */ new Map();
  for (const it of items) {
    const a = byDay.get(it.day) ?? [];
    a.push(it);
    byDay.set(it.day, a);
  }
  const out = [];
  for (const [day, arr] of byDay) {
    arr.sort((a, b) => b.requests - a.requests);
    const keep = arr.slice(0, top);
    const rest = arr.slice(top);
    out.push(...keep);
    if (rest.length) {
      const o = { ...rest[0], day, caller: OTHER, op: OTHER, requests: 0, rows_read: 0, rows_written: 0, statements: 0, d1_ms: 0, gate_wait_ms: 0, gate_wait_max_ms: 0, gate_queued: 0, read_hits: 0, status_503: 0, status_429: 0, last_503_reason: null };
      const tmp = [...rest];
      for (const r of tmp) {
        o.requests += r.requests;
        o.rows_read += r.rows_read;
        o.rows_written += r.rows_written;
        o.statements += r.statements;
        o.d1_ms += r.d1_ms;
        o.gate_wait_ms += r.gate_wait_ms;
        o.gate_wait_max_ms = Math.max(o.gate_wait_max_ms, r.gate_wait_max_ms);
        o.gate_queued += r.gate_queued;
        o.read_hits += r.read_hits ?? 0;
        o.status_503 += r.status_503;
        o.status_429 += r.status_429;
        o.last_503_reason = o.last_503_reason ?? r.last_503_reason;
      }
      const existing = out.findIndex((x) => x.day === day && x.caller === OTHER && x.op === OTHER);
      if (existing >= 0) {
        const e = out[existing];
        e.requests += o.requests;
        e.rows_read += o.rows_read;
        e.rows_written += o.rows_written;
        e.statements += o.statements;
        e.d1_ms += o.d1_ms;
        e.gate_wait_ms += o.gate_wait_ms;
        e.gate_wait_max_ms = Math.max(e.gate_wait_max_ms, o.gate_wait_max_ms);
        e.gate_queued += o.gate_queued;
        e.read_hits += o.read_hits;
        e.status_503 += o.status_503;
        e.status_429 += o.status_429;
      } else out.push(o);
    }
  }
  return out;
}
var KEYS = [
  ["q", "requests"],
  ["r", "rows_read"],
  ["w", "rows_written"],
  ["s", "statements"],
  ["d", "d1_ms"],
  ["g", "gate_wait_ms"],
  ["n", "gate_queued"],
  ["e", "status_503"],
  ["t", "status_429"],
  ["h", "read_hits"]
];
var UPDATE_SQL = `UPDATE entries SET content = json_set(content,
${KEYS.map(([k]) => `  '$.${k}', COALESCE(json_extract(content,'$.${k}'), 0) + ?,`).join("\n")}
  '$.m', MAX(COALESCE(json_extract(content,'$.m'), 0), ?)
) WHERE id = ?`;
var ZERO_CELL = JSON.stringify(Object.fromEntries([...KEYS.map(([k]) => [k, 0]), ["m", 0]]));
async function flushSources(db, opts = {}) {
  const now = opts.now ?? Date.now();
  if (flushing) return { flushed: 0, requests: 0, skipped: "in_progress" };
  if (!opts.force && !sourceFlushDue(now)) return { flushed: 0, requests: 0, skipped: "empty" };
  if (!opts.ignoreBusy && (sharedGate.waiting > 0 || sharedGate.inFlight >= sharedGate.maxActive)) return { flushed: 0, requests: 0, skipped: "busy" };
  flushing = true;
  lastFlushAt = now;
  const taken = takePending();
  if (taken.length === 0) {
    flushing = false;
    return { flushed: 0, requests: 0, skipped: "empty" };
  }
  const items = foldForFlush(taken);
  try {
    await ensureTemplate(
      db,
      SOURCE_DAY_TEMPLATE_ID,
      "usage_source",
      "\u4F86\u6E90\u8A08\u6578\u65E5\u5E33\uFF08inkstone/Arcrun#688\uFF09\uFF1A\u6BCF\u65E5\xD7\u547C\u53EB\u7AEF\xD7\u64CD\u4F5C\u7684\u8ACB\u6C42\u6578\u3001\u8B80\u5BEB\u5217\u6578\u3001\u6B63\u9580\u6392\u968A\u3001503\uFF0F429\uFF1B\u5404 isolate \u5B9A\u671F\u628A\u589E\u91CF\u52A0\u9032\u4F86\u3002",
      SOURCE_DAY_SLOTS
    );
    for (const it of items) {
      const rid = sourceRecordId(it.day, it.caller, it.op);
      if (ensured.has(rid)) continue;
      await createRecord(db, {
        template: SOURCE_DAY_TEMPLATE_ID,
        record_id: rid,
        derived_cell_ids: true,
        owner_id: null,
        values: { day: it.day, caller: it.caller, op: it.op, counters: ZERO_CELL }
      });
      ensured.add(rid);
    }
    await db.batch(items.map((it) => ({
      sql: UPDATE_SQL,
      params: [...KEYS.map(([, f]) => Number(it[f])), it.gate_wait_max_ms, derivedCellIds(sourceRecordId(it.day, it.caller, it.op), "counters").value]
    })));
    return { flushed: items.length, requests: items.reduce((n2, x) => n2 + x.requests, 0) };
  } catch (e) {
    restorePending(taken);
    console.warn("[kbdb source-ledger] flush failed", e);
    return { flushed: 0, requests: 0 };
  } finally {
    flushing = false;
  }
}
function addInto(a, b) {
  for (const k of NUM_KEYS) a[k] += Number(b[k] ?? 0);
  a.gate_wait_max_ms = Math.max(a.gate_wait_max_ms, Number(b.gate_wait_max_ms ?? 0));
  a.last_503_reason = a.last_503_reason ?? (b.last_503_reason ?? null);
}
async function readSourceTotals(db, days = 1, now = Date.now()) {
  const dayList = [];
  for (let i = 0; i < days; i++) dayList.push(utcDay2(now - i * 864e5));
  const since = dayList[dayList.length - 1];
  const acc = /* @__PURE__ */ new Map();
  const put = (caller, op, c) => {
    const k = `${caller}${op}`;
    const r = acc.get(k) ?? { caller, op, ...zero() };
    addInto(r, c);
    acc.set(k, r);
  };
  let recordsRead = 0;
  const PAGE = 50;
  for (let offset = 0; ; offset += PAGE) {
    const ids = await memberRecordIds(db, SOURCE_DAY_TEMPLATE_ID, void 0, PAGE, offset);
    if (ids.length === 0) break;
    const recs = await hydrateRecordValues(db, SOURCE_DAY_TEMPLATE_ID, ids);
    recordsRead += recs.length;
    for (const r of recs) {
      const v = r.values;
      if (!v.day || v.day < since || !dayList.includes(v.day)) continue;
      try {
        const c = JSON.parse(v.counters);
        const o = { gate_wait_max_ms: c.m };
        for (const [k, f] of KEYS) o[f] = c[k] ?? 0;
        put(v.caller, v.op, o);
      } catch {
      }
    }
    if (ids.length < PAGE) break;
    const oldest = recs.map((r) => r.values.day).filter(Boolean).sort()[0];
    if (oldest && oldest < since) break;
  }
  let local = 0;
  for (const p of peekPending()) {
    if (!dayList.includes(p.day)) continue;
    local += p.requests;
    put(p.caller, p.op, p);
  }
  return { days: dayList, rows: [...acc.values()], records_read: recordsRead, local_unflushed_requests: local };
}
function rollupByCaller(rows) {
  const m = /* @__PURE__ */ new Map();
  for (const r of rows) {
    const c = m.get(r.caller) ?? { caller: r.caller, ...zero() };
    addInto(c, r);
    m.set(r.caller, c);
  }
  return [...m.values()];
}

// kbdb/src/routes/usage-brakes.ts
init_d1();
function exempt(path) {
  return path === "/" || path === "/health" || path.startsWith("/usage-brakes");
}
function setMeterHeaders(c, t) {
  try {
    const today = todayUsage();
    c.header("X-KBDB-Op", t.op);
    c.header("X-KBDB-Rows-Read", String(t.rowsRead));
    c.header("X-KBDB-Rows-Written", String(t.rowsWritten));
    c.header("X-KBDB-Statements", String(t.statements));
    const j = judgePlan();
    c.header("X-KBDB-Plan", j.plan);
    c.header("X-KBDB-Today-Rows-Written", `${today.written}/${FREE_TIER_DAILY_ROWS_WRITTEN}`);
    c.header("X-KBDB-Today-Rows-Read", `${today.read}/${FREE_TIER_DAILY_ROWS_READ}`);
    if (j.plan === "paid") {
      c.header("X-KBDB-Month-Rows-Written", `${j.usedWritten}/${j.limitWritten}`);
      c.header("X-KBDB-Month-Rows-Read", `${j.usedRead}/${j.limitRead}`);
    }
  } catch {
  }
}
async function flushAndWarn(db) {
  const f = await flushOdometer(db);
  if (f?.crossedPercent != null) {
    try {
      await recordWarning(selfDb(db), f.crossedPercent, f.written, f.read);
    } catch (e) {
      console.warn("[kbdb speedometer] warning record failed", e);
    }
  }
}
function scheduleFlush(c, db) {
  if (!odometerDueForFlush()) return null;
  let ctx;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = void 0;
  }
  const p = flushAndWarn(db);
  if (!ctx) return p;
  ctx.waitUntil(p.catch(() => {
  }));
  return null;
}
function selfDb(rawDb) {
  const t = newTally("SELF speedometer");
  t.ceiling = { ...t.ceiling, write: Number.POSITIVE_INFINITY, read: Number.POSITIVE_INFINITY };
  t.dailyReleased = { writes: true, reads: true };
  return meterDb(rawDb, t);
}
var speedometer = async (c, next) => {
  const rawDb = dbOf(c.env);
  if (rawDb.info?.billing === "none") return next();
  const self = selfDb(rawDb);
  const path = new URL(c.req.url).pathname;
  const op = opKey(c.req.method, path);
  const caller = (c.req.header("X-Arcrun-Caller") || "unknown").slice(0, 120);
  const t = newTally(op);
  t.caller = caller;
  const isEssential = !exempt(path) && essentialReserveApplies(path, c.req.header(ESSENTIAL_HEADER));
  const isExempt = exempt(path) || isEssential;
  const tGate0 = Date.now();
  if (isExempt) {
    t.ceiling = { ...t.ceiling, write: Number.POSITIVE_INFINITY, read: Number.POSITIVE_INFINITY };
    t.dailyReleased = { writes: true, reads: true };
  } else {
    warmBrakeState(self);
    let enabled2 = true;
    try {
      enabled2 = (await getBrakeSettings(self)).brake_enabled;
    } catch (e) {
      console.warn("[kbdb speedometer] brake settings lookup failed", e);
    }
    if (!enabled2) {
      t.ceiling = { ...t.ceiling, write: Number.POSITIVE_INFINITY, read: Number.POSITIVE_INFINITY };
      t.dailyReleased = { writes: true, reads: true };
    } else {
      try {
        const suspended = await opBrakeSuspended(self, op);
        if (suspended) t.ceiling = { ...t.ceiling, write: Number.POSITIVE_INFINITY, read: Number.POSITIVE_INFINITY };
        const existing = suspended ? null : await findActiveBrake(self, op, caller);
        if (existing) {
          const res = c.json(brakeBody(existing), 429);
          c.header("X-KBDB-Brake", existing.id);
          return res;
        }
        t.dailyReleased = await dailyReleased(self);
        try {
          await loadMonthBase(self);
        } catch (e) {
          console.warn("[kbdb speedometer] month base lookup failed", e);
        }
        await ensurePlanProof(self, c.env.__kbdbPlanProbe);
      } catch (e) {
        console.warn("[kbdb speedometer] brake lookup failed", e);
        t.dailyReleased = { writes: true, reads: true };
      }
    }
  }
  const execRaw = c.env.__kbdbExecLogDb || c.env.EXEC_LOG_DB ? execLogDbOf(c.env) : void 0;
  c.env = { ...c.env, __kbdbDb: meterDb(rawDb, t), __kbdbTally: t, ...execRaw ? { __kbdbExecLogDb: meterDb(execRaw, t) } : {} };
  const gateMs = Date.now() - tGate0;
  await next();
  if (!isExempt && (t.over || t.dailyBlocked)) {
    let brake = null;
    try {
      brake = await recordBrake(self, t, caller);
    } catch (e) {
      console.warn("[kbdb speedometer] brake record failed", e);
    }
    if (t.blocked || t.dailyBlocked) {
      c.res = void 0;
      c.res = c.json(
        brake ? brakeBody(brake) : { success: false, error: "usage_brake", message: "\u5DF2\u81EA\u52D5\u524E\u8ECA\uFF08\u524E\u8ECA\u7D00\u9304\u5BEB\u5165\u5931\u6557\uFF0C\u8A73\u898B worker log\uFF09" },
        429
      );
    }
    if (brake) c.header("X-KBDB-Brake", brake.id);
  }
  if (isEssential) {
    addEssentialUse(t.rowsWritten, t.rowsRead);
    try {
      c.header("X-KBDB-Essential", "reserve");
    } catch {
    }
  }
  setMeterHeaders(c, t);
  try {
    if (t.rowsRead >= HEAVY_READ_ROWS) {
      const u = new URL(c.req.url);
      noteHeavyRequest(t, describeHeavyRequest(c.req.method, u.pathname, u.searchParams), caller, c.res.status);
    }
  } catch {
  }
  try {
    c.res.headers.append("Server-Timing", `kbdb_gate;dur=${gateMs}, kbdb_d1;dur=${t.d1Ms ?? 0};desc="${t.d1Calls ?? 0} calls"`);
  } catch {
  }
  try {
    const st = c.env.__kbdbFront?.stats;
    const status = c.res.status;
    let busyReason = null;
    if (status === 503) {
      try {
        busyReason = (await c.res.clone().json()).reason ?? null;
      } catch {
      }
      console.warn(`[kbdb busy] ${JSON.stringify({
        caller,
        op,
        reason: busyReason,
        gate_wait_ms: st?.waitMs ?? 0,
        rows_read: t.rowsRead,
        statements: t.statements,
        gate: { in_flight: sharedGate.inFlight, waiting: sharedGate.waiting, queued_total: sharedGate.queued, timed_out_total: sharedGate.timedOut, lease_expired_total: sharedGate.leaseExpired },
        // Arcrun#873：當時占著名額／排隊中的呼叫端計數（唯讀記憶體快照，不增加任何查詢）。
        occupancy: sharedGate.occupancy()
      })}`);
    }
    noteSource({
      caller,
      op,
      status,
      rowsRead: t.rowsRead,
      rowsWritten: t.rowsWritten,
      statements: t.statements,
      d1Ms: t.d1Ms ?? 0,
      gateWaitMs: st?.waitMs ?? 0,
      gateQueued: st?.queued ?? 0,
      readHits: st?.readHits ?? 0,
      busyReason
    });
  } catch {
  }
  try {
    const delay = Number(c.env.KBDB_SOURCE_FLUSH_MS) || SOURCE_FLUSH_DELAY_MS;
    if (!exempt(path) && sourceFlushDue(Date.now(), delay)) {
      const sp = flushSources(self, { now: Date.now() }).catch(() => {
      });
      let ctx;
      try {
        ctx = c.executionCtx;
      } catch {
        ctx = void 0;
      }
      if (ctx) ctx.waitUntil(sp);
      else await sp;
    }
  } catch {
  }
  const p = scheduleFlush(c, rawDb);
  if (p) await p;
};
var usageBrakeRoutes = new Hono2();
usageBrakeRoutes.get("/", async (c) => {
  const limit = boundedInt(c.req.query("limit"), { what: "usage-brakes limit", fallback: 50, min: 1, max: 100, fix: "use limit<=100" });
  const brakes = c.req.query("pending_notify") === "1" ? (await listPendingNotifyBrakes(dbOf(c.env))).slice(0, limit) : await listBrakes(dbOf(c.env), limit);
  return c.json({ success: true, brakes });
});
async function monthUsage(db, day, todayWritten, todayRead) {
  const month = day.slice(0, 7);
  const base = await loadMonthBase(db);
  return {
    month,
    rows_written: base.w + todayWritten,
    rows_read: base.r + todayRead,
    days_counted: base.days + 1,
    exceeded_free_daily: base.exceeded || todayWritten > FREE_TIER_DAILY_ROWS_WRITTEN || todayRead > FREE_TIER_DAILY_ROWS_READ
  };
}
usageBrakeRoutes.get("/heavy", (c) => {
  const limit = boundedInt(c.req.query("limit"), { what: "usage-brakes heavy limit", fallback: 50, min: 1, max: 200, fix: "use limit<=200" });
  const items = listHeavyRequests(limit);
  return c.json({ success: true, threshold_rows_read: HEAVY_READ_ROWS, scope: "this_isolate", count: items.length, items });
});
usageBrakeRoutes.get("/sources", async (c) => {
  const sorts = ["requests", "rows_read", "rows_written", "gate_wait_ms", "status_503", "d1_ms"];
  const q = c.req.query("sort");
  const sort = q && sorts.includes(q) ? q : "requests";
  const limit = boundedInt(c.req.query("limit"), { what: "usage-brakes sources limit", fallback: 50, min: 1, max: 300, fix: "use limit<=300" });
  const gate = {
    max_active: sharedGate.maxActive,
    max_background: sharedGate.maxBackground,
    max_wait_ms: sharedGate.maxWaitMs,
    in_flight: sharedGate.inFlight,
    waiting: sharedGate.waiting,
    queued_total: sharedGate.queued,
    max_queued_ms: sharedGate.maxQueuedMs,
    timed_out_total: sharedGate.timedOut,
    per_caller_max: sharedGate.perCallerMax,
    yielded_total: sharedGate.yielded,
    lease_expired_total: sharedGate.leaseExpired,
    slot_lease_ms: sharedGate.slotLeaseMs,
    coalesced_reads: sharedReads.hits,
    cache_hits: sharedReads.cacheHits,
    read_cache_ttl_ms: sharedReads.ttlMs,
    read_cache_mode: "disabled_session_safety",
    /** 以上兩個計數與 gate 其他欄位一樣只代表打中的這片 isolate；跨 isolate 的合計看來源帳的 read_hits。 */
    counters_scope: "this_isolate"
  };
  let timer;
  let pending2 = null;
  try {
    pending2 = await Promise.race([acctPendingStatus(c.env), new Promise((r) => {
      timer = setTimeout(() => r(null), 1e3);
    })]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
  const accounting = { intake_enabled: !!c.env.WRITE_BUFFER && c.env.ACCOUNTING_BATCH !== "0", pending: pending2 && Number.isSafeInteger(pending2.rs) && pending2.rs >= 0 && Number.isSafeInteger(pending2.ex) && pending2.ex >= 0 ? { recipe_stats: pending2.rs, execution_logs: pending2.ex } : null };
  const scan_shapes = { rule: `SELECT \u8B80 \u2265 ${SCAN_MIN_ROWS} \u5217\u4E14 \u2265 \u56DE\u50B3\u5217\u6578 ${SCAN_RATIO} \u500D\uFF1B\u540D\u55AE\u4E0A\u7684\u53E5\u578B\u9032\u6B63\u9580\u6539\u8D70\u80CC\u666F\u8ECA\u9053`, items: listScanShapes() };
  const full_reads = { rule: `by-template \u6C92\u5E36 field/value \u4E14 limit>${FULL_READ_PEEK}\uFF1Benforce \u6642\u4E0D\u5728\u4F8B\u5916\u8868\u7684 422`, mode: fullReadMode(c.env), items: listFullReadHits() };
  if (c.req.query("scope") === "isolate") {
    return c.json({ success: true, scope: "this_isolate", sort, gate, accounting, callers: listCallers(sort, limit), sources: listSources(sort, limit), scan_shapes, full_reads });
  }
  const days = boundedInt(c.req.query("days"), { what: "usage-brakes sources days", fallback: 1, min: 1, max: 31, fix: "use days<=31" });
  if (c.req.query("flush") === "1") await flushSources(dbOf(c.env), { force: true, ignoreBusy: true });
  let totals;
  try {
    totals = await readSourceTotals(dbOf(c.env), days);
  } catch (e) {
    return c.json({ success: true, scope: "this_isolate", ledger_error: String(e?.message ?? e).slice(0, 200), sort, gate, accounting, callers: listCallers(sort, limit), sources: listSources(sort, limit), scan_shapes, full_reads });
  }
  const key = (r) => Number(r[sort] ?? 0);
  const rows = totals.rows.sort((a, b) => key(b) - key(a)).slice(0, limit);
  const callers = rollupByCaller(totals.rows).sort((a, b) => key(b) - key(a)).slice(0, limit);
  const grand = totals.rows.reduce((n2, r) => n2 + r.requests, 0);
  return c.json({
    success: true,
    scope: "all_isolates",
    days: totals.days,
    sort,
    total_requests: grand,
    gate,
    accounting,
    callers,
    sources: rows,
    scan_shapes_this_isolate: scan_shapes,
    full_reads_this_isolate: full_reads,
    unflushed_note: `\u5408\u8A08\uFF1D\u5404 isolate \u5DF2\u5165\u5E33\u7684\u91CF\uFF0B\u672C isolate \u9084\u6C92\u5165\u5E33\u7684 ${totals.local_unflushed_requests} \u7B46\uFF1B\u5176\u4ED6 isolate \u9084\u6C92\u5165\u5E33\u7684\u589E\u91CF\uFF08\u6700\u591A\u7D04 ${Math.round(Number(c.env.KBDB_SOURCE_FLUSH_MS || SOURCE_FLUSH_DELAY_MS) / 6e4)} \u5206\u9418\uFF0C\u6216\u88AB\u56DE\u6536\u524D\u6C92\u5165\u5E33\u7684\uFF09\u4E0D\u5728\u5167\u3002\u5E33\u4E0A (other)\uFF1D\u6BCF\u6B21\u5165\u5E33\u53EA\u8A18\u524D 20 \u540D\u4F86\u6E90\uFF0C\u5176\u9918\u4F75\u5728\u4E00\u8D77\u3002`,
    ledger_records_read: totals.records_read
  });
});
usageBrakeRoutes.get("/usage", async (c) => {
  const day = utcDay2();
  const rec = await getRecord(dbOf(c.env), usageDayRecordId(day));
  const mine = todayUsage();
  const written = Math.max(Number(rec?.values.rows_written ?? 0), mine.written);
  const read = Math.max(Number(rec?.values.rows_read ?? 0), mine.read);
  const now = Date.now();
  const month = await monthUsage(dbOf(c.env), day, written, read);
  const j = judgePlan(now);
  const paid = j.plan === "paid";
  const usedW = paid ? month.rows_written : written;
  const usedR = paid ? month.rows_read : read;
  return c.json({
    success: true,
    day,
    rows_written: written,
    rows_read: read,
    plan: j.plan,
    limit_period: j.period,
    limit_rows_written: j.limitWritten,
    limit_rows_read: j.limitRead,
    percent_written: Math.round(usedW / j.limitWritten * 1e3) / 10,
    percent_read: Math.round(usedR / j.limitRead * 1e3) / 10,
    projected_exhaustion_written: paid ? null : projectExhaustion(written, FREE_TIER_DAILY_ROWS_WRITTEN, now),
    projected_exhaustion_read: paid ? null : projectExhaustion(read, FREE_TIER_DAILY_ROWS_READ, now),
    reset_at: j.resetAt,
    // 付費方案（Workers Paid）的月內含額度（出處：developers.cloudflare.com/d1/platform/pricing）：
    // 讀 250 億列／月、寫 5,000 萬列／月內含；超過讀 $0.001／百萬列、寫 $1.00／百萬列。
    month: {
      ...month,
      paid_included_rows_read: PAID_MONTHLY_INCLUDED_ROWS_READ,
      paid_included_rows_written: PAID_MONTHLY_INCLUDED_ROWS_WRITTEN,
      next_reset_at: nextMonthStart(now).toISOString()
    },
    essential_reserve: essentialUsageToday(),
    basis: `${j.reason}\uFF1B\u6578\u5B57\u662F KBDB \u9598\u53E3\u81EA\u5DF1\u7D2F\u8A08\u7684 meta.rows_written\uFF0Frows_read`
  });
});
usageBrakeRoutes.post("/metered", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const used = Number(body.used);
  const limit = Number(body.limit);
  if (!METERED_ITEMS.includes(String(body.item))) {
    return c.json({ success: false, error: `item \u5FC5\u9808\u662F ${METERED_ITEMS.join("\uFF0F")}` }, 400);
  }
  if (!Number.isFinite(used) || used < 0 || !Number.isFinite(limit) || limit <= 0) {
    return c.json({ success: false, error: "used \u5FC5\u9808\u662F \u22650 \u7684\u6578\u5B57\u3001limit \u5FC5\u9808\u662F >0 \u7684\u6578\u5B57" }, 400);
  }
  const brake = await recordMeteredBrake(dbOf(c.env), { item: body.item, used: Math.round(used), limit: Math.round(limit) });
  return c.json({ success: true, brake });
});
usageBrakeRoutes.post("/:id/release", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const by = String(body.by ?? c.req.header("X-Arcrun-Caller") ?? "manual").slice(0, 120);
  const b = await releaseBrake(dbOf(c.env), c.req.param("id"), by);
  if (!b) return c.json({ success: false, error: "brake not found" }, 404);
  const settings = await setBrakeEnabled(dbOf(c.env), false, by);
  return c.json({ success: true, brake: b, brake_enabled: settings.brake_enabled });
});
usageBrakeRoutes.post("/:id/notified", async (c) => {
  const b = await markBrakeNotified(dbOf(c.env), c.req.param("id"));
  if (!b) return c.json({ success: false, error: "brake not found" }, 404);
  return c.json({ success: true, brake: b });
});
usageBrakeRoutes.get("/settings", async (c) => {
  const s = await getBrakeSettings(dbOf(c.env));
  return c.json({ success: true, ...s });
});
usageBrakeRoutes.post("/settings", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.brake_enabled !== "boolean") {
    return c.json({ success: false, error: "brake_enabled \u5FC5\u9808\u662F boolean" }, 400);
  }
  const by = String(body.by ?? c.req.header("X-Arcrun-Caller") ?? "manual").slice(0, 120);
  const s = await setBrakeEnabled(dbOf(c.env), body.brake_enabled, by);
  return c.json({ success: true, ...s });
});

// kbdb/src/index.ts
init_d1();

// kbdb/src/storage/replica.ts
var BOOKMARK_HEADER = "X-KBDB-Bookmark";
var REPLICA_READ_PREFIXES = ["/records", "/entries", "/templates", "/sheets", "/graph", "/retrieve", "/map"];
var READ_POSTS = /* @__PURE__ */ new Set(["/records/batch-get", "/records/multi-read"]);
function isReplicaReadable(method, path) {
  const m = method.toUpperCase();
  const isRead = m === "GET" || m === "HEAD" || m === "POST" && READ_POSTS.has(path);
  if (!isRead) return false;
  return REPLICA_READ_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}
var BOOKMARK_SHAPE = /^[0-9a-fA-F-]{8,200}$/;
function sessionArgFor(method, path, bookmarkHeader) {
  if (method.toUpperCase() === "GET" && (path === "/recipe-stats" || path.startsWith("/recipe-stats/"))) return "first-primary";
  const bm = bookmarkHeader?.trim();
  if (bm && BOOKMARK_SHAPE.test(bm)) return bm;
  return isReplicaReadable(method, path) ? "first-unconstrained" : "first-primary";
}
function canSession(db) {
  return typeof db === "object" && db !== null && typeof db.withSession === "function";
}
var replicaSession = async (c, next) => {
  const env = c.env;
  const path = new URL(c.req.url).pathname;
  if (env.__kbdbDb || path === "/" || path === "/health" || !canSession(env.DB)) return next();
  const session = env.DB.withSession(sessionArgFor(c.req.method, path, c.req.header(BOOKMARK_HEADER)));
  c.env = { ...c.env, DB: session };
  await next();
  const bm = session.getBookmark?.();
  if (bm) c.res.headers.set(BOOKMARK_HEADER, bm);
};

// kbdb/src/storage/front-door.ts
init_gate();

// kbdb/src/storage/write-buffer-mw.ts
function wantsBuffer(env, method, path, header) {
  if (!env.WRITE_BUFFER) return false;
  if (header(REPLAY_HEADER)) return false;
  if (header(WRITE_BUFFER_HEADER) !== "1") return false;
  return isBufferEligible(method, path);
}
function synthRecord(item, recordId) {
  let b;
  try {
    b = JSON.parse(item.body ?? "");
  } catch {
    return null;
  }
  const base = { record_id: recordId, id: recordId, pending: true, buffer_id: item.id, owner_id: typeof b.owner_id === "string" ? b.owner_id : item.owner };
  if (typeof b.template === "string" && b.record_id === recordId) return { ...base, template: b.template, values: b.values ?? {} };
  if (Array.isArray(b.ops)) {
    for (const o of b.ops) {
      if (o.op === "post" && o.record_id === recordId) return { ...base, template: o.template, values: o.values ?? {} };
    }
  }
  return null;
}
var writeBuffer = async (c, next) => {
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;
  if (method === "GET" && c.env.WRITE_BUFFER && !c.req.header(REPLAY_HEADER)) {
    const m = path.match(/^\/records\/([^/]+)$/);
    if (m && !["triplet-stats", "by-template", "by-source", "backfill-library"].includes(m[1])) {
      await next();
      if (c.res.status !== 404) return;
      const id2 = decodeURIComponent(m[1]);
      const owner = c.req.query("owner_id") || "";
      const hit = await pendingRecord(c.env, id2, owner);
      if (owner && hit?.item?.owner !== owner) return;
      if (hit?.found && hit.item?.state === "failed") {
        c.res = new Response(JSON.stringify({ success: false, error: "buffered_write_failed", buffer_id: hit.item.id, record_id: id2, reason: hit.item.last_error, message: "\u9019\u7B46\u5148\u524D\u56DE\u300C\u5DF2\u6536\u5230\u300D\uFF0C\u4F46\u5BEB\u5165\u77E5\u8B58\u5EAB\u6642\u88AB\u62D2\u7D55\uFF0C\u6C92\u6709\u5BEB\u9032\u53BB\u3002" }), { status: 404, headers: { "content-type": "application/json", "X-KBDB-Buffer-Failed": hit.item.id } });
        return;
      }
      const rec = hit?.found && hit.item ? synthRecord(hit.item, id2) : null;
      if (rec) c.res = new Response(JSON.stringify({ success: true, record: rec }), { status: 200, headers: { "content-type": "application/json", "X-KBDB-Pending": hit.item.id } });
      return;
    }
    return next();
  }
  if (!wantsBuffer(c.env, method, path, (n2) => c.req.header(n2))) return next();
  const raw2 = await c.req.raw.clone().text();
  await next();
  if (c.res.status !== 503) return;
  const busy = await c.res.clone().json().catch(() => null);
  if (!isBufferableBusy(503, busy, path)) return;
  if (raw2.length > MAX_BODY_BYTES) return;
  let parsed = null;
  try {
    parsed = JSON.parse(raw2);
  } catch {
    return;
  }
  const url = new URL(c.req.url);
  const rel = `${url.pathname}${url.search}`;
  const id = await bufferIdFor(method, rel, raw2);
  const got = await enqueueWrite(c.env, {
    id,
    method,
    url: rel,
    body: raw2,
    owner: ownerOf(parsed),
    caller: c.req.header("X-Arcrun-Caller") ?? "",
    record_ids: recordIdsOf(url.pathname, parsed)
  });
  if (!got) return;
  c.res = new Response(JSON.stringify({
    success: true,
    accepted: true,
    queued: true,
    state: got.state,
    buffer_id: got.id,
    ahead: got.ahead,
    deduplicated: got.deduplicated,
    record_ids: recordIdsOf(url.pathname, parsed),
    message: "\u5DF2\u6536\u5230\uFF0C\u6B63\u5728\u6392\u968A\u5BEB\u5165\u77E5\u8B58\u5EAB\uFF1B\u4F60\u7684\u8CC7\u6599\u4E0D\u6703\u907A\u5931\u3002"
  }), { status: 202, headers: { "content-type": "application/json", "X-KBDB-Buffer": got.id } });
};

// kbdb/src/storage/front-door.ts
var frontDoor = async (c, next) => {
  const env = c.env;
  const path = new URL(c.req.url).pathname;
  if (env.__kbdbDb || path === "/" || path === "/health" || !env.DB || typeof env.DB !== "object") return next();
  const method = c.req.method;
  sharedReads.ttlMs = 0;
  const callerName = (c.req.header("X-Arcrun-Caller") || "unknown").slice(0, 120);
  const priority = priorityFor(method, path, c.req.header(PRIORITY_HEADER), callerName);
  const wide = isWideReadCaller(callerName) && isReadRequest(method, path);
  c.env = { ...c.env, __kbdbFront: { priority, caller: (c.req.header("X-Arcrun-Caller") || "unknown").slice(0, 120), stats: { waitMs: 0, queued: 0 }, ...wantsBuffer(env, method, path, (n2) => c.req.header(n2)) ? { maxWaitMs: BUFFERED_WRITE_GATE_WAIT_MS } : isAccountingWrite(method, path) ? { maxWaitMs: ACCOUNTING_GATE_WAIT_MS } : wide ? { maxWaitMs: WIDE_READ_GATE_WAIT_MS } : {} } };
  return next();
};

// kbdb/src/index.ts
init_gate();

// kbdb/src/routes/accounting.ts
init_d1();
var enabled = (env) => !!env.WRITE_BUFFER && env.ACCOUNTING_BATCH !== "0";
function validate(kind, body) {
  const b = body;
  if (!b || typeof b !== "object") return null;
  if (kind === "recipe_stat") {
    if (!b.canonical_id || typeof b.canonical_id !== "string" || typeof b.ok !== "boolean") return null;
    return { canonical_id: b.canonical_id, ok: b.ok, at: typeof b.at === "number" && Number.isFinite(b.at) ? Math.max(0, Math.round(b.at)) : 0 };
  }
  if (!b.workflow_id || typeof b.workflow_id !== "string" || b.verdict !== "success" && b.verdict !== "failed") return null;
  return accountingLogPayload(b);
}
function accountingIntake(kind) {
  return async (c, next) => {
    if (!enabled(c.env)) return next();
    const body = await c.req.raw.clone().json().catch(() => null);
    const payload = validate(kind, body);
    if (payload === null) return c.json({ success: false, error: "accounting_bad_payload", accepted: false }, 400);
    const p = payload;
    if ([p.canonical_id, p.workflow_id, p.owner_id].some((x) => typeof x === "string" && x.length > 1024) || new TextEncoder().encode(JSON.stringify(payload)).length > 16 * 1024) return c.json({ success: false, error: "accounting_payload_too_large", accepted: false }, 413);
    const got = await acctAdd(c.env, kind, payload);
    if (got.state === "unknown") return c.json({ success: false, error: "accounting_intake_unknown", accepted: "unknown" }, 503);
    if (got.state === "rejected") return c.json({ success: false, error: got.error, accepted: false }, got.error === "bad_kind" || got.error === "bad_payload" ? 400 : 503);
    return c.json({ success: true, queued: true, batched: true, pending: got.pending }, 202);
  };
}
var accountingFlushBeforeRead = async (c, next) => {
  if (enabled(c.env) && c.req.method === "GET") {
    let timer;
    try {
      const status = await Promise.race([acctFlushNow(c.env).catch(() => null), new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 1500);
      })]);
      if (!status || status.pending !== 0) return c.json({ success: false, error: "accounting_pending", pending: status?.pending ?? null }, 503);
    } finally {
      if (timer !== void 0) clearTimeout(timer);
    }
  }
  return next();
};
var accountingRoutes = new Hono2();
accountingRoutes.post("/flush", async (c) => {
  if (!isAccountingReplay(c.req.raw)) return c.json({ success: false, error: "internal_only" }, 403);
  const body = await c.req.json().catch(() => null);
  if (!body || !validAccountingProof(body) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 80) return c.json({ success: false, error: "accounting_batch_invalid" }, 400);
  if (body.kind !== "recipe_stat" && body.kind !== "exec_log") return c.json({ success: false, error: "accounting_kind_invalid" }, 400);
  if (await accountingDigest(body.kind, body.items) !== body.digest) return c.json({ success: false, error: "accounting_batch_digest_mismatch" }, 409);
  const proof = { batch_id: body.batch_id, digest: body.digest };
  try {
    if (body.kind === "recipe_stat") {
      const deltas = [];
      for (const y of body.items) {
        const x = y;
        if (!x || typeof x.canonical_id !== "string" || !x.canonical_id || typeof x.ok !== "number" || !Number.isSafeInteger(x.ok) || x.ok < 0 || typeof x.fail !== "number" || !Number.isSafeInteger(x.fail) || x.fail < 0 || x.last_status !== "success" && x.last_status !== "failure" || typeof x.last_at !== "number" || !Number.isSafeInteger(x.last_at) || x.last_at < 0)
          return c.json({ success: false, error: "accounting_recipe_invalid" }, 400);
        deltas.push({ canonical_id: x.canonical_id, ok: x.ok, fail: x.fail, last_status: x.last_status, last_at: x.last_at });
      }
      const r2 = await recordRecipeResultsBatch(dbOf(c.env), deltas, proof);
      return c.json({ success: true, ...proof, ...r2 });
    }
    const inputs = [];
    for (const y of body.items) {
      const x = y;
      if (!x || typeof x.workflow_id !== "string" || !x.workflow_id || x.verdict !== "success" && x.verdict !== "failed" || typeof x.accounting_at_ms !== "number" || !Number.isSafeInteger(x.accounting_at_ms) || x.accounting_at_ms < 0 || x.accounting_at_ms > 864e13)
        return c.json({ success: false, error: "accounting_execution_invalid" }, 400);
      inputs.push({
        workflow_id: x.workflow_id,
        owner_id: typeof x.owner_id === "string" ? x.owner_id : null,
        verdict: x.verdict,
        duration_ms: typeof x.duration_ms === "number" && Number.isFinite(x.duration_ms) ? x.duration_ms : 0,
        message: typeof x.message === "string" ? x.message : "",
        target: typeof x.target === "string" ? x.target : null,
        accounting_at_ms: x.accounting_at_ms,
        ...typeof x.kbdb_rows_written === "number" && Number.isFinite(x.kbdb_rows_written) ? { kbdb_rows_written: x.kbdb_rows_written } : {},
        ...typeof x.kbdb_rows_read === "number" && Number.isFinite(x.kbdb_rows_read) ? { kbdb_rows_read: x.kbdb_rows_read } : {},
        ...x.ai_calls !== void 0 ? { ai_calls: x.ai_calls } : {},
        ...typeof x.handoff === "string" ? { handoff: x.handoff } : {}
      });
    }
    const r = await recordExecutionLogBatch(execLogDbOf(c.env), c.env, inputs, proof);
    return c.json({ success: true, ...proof, ...r });
  } catch (e) {
    if (e instanceof AccountingConflict) return c.json({ success: false, error: e.message }, 409);
    throw e;
  }
});

// kbdb/src/storage/write-buffer-do.ts
var COLS = "seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, state TEXT NOT NULL, method TEXT NOT NULL, url TEXT NOT NULL, body TEXT NOT NULL, owner TEXT NOT NULL, caller TEXT NOT NULL, record_ids TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, last_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL";
var MAKE_QUEUE = `CREATE TABLE IF NOT EXISTS wb (${COLS})`;
var IDENTITY_STALE_GRACE_MS = 24 * 36e5;
var MAKE_META = "CREATE TABLE IF NOT EXISTS wbm (k TEXT PRIMARY KEY, v INTEGER NOT NULL)";
var MAKE_IDC = "CREATE TABLE IF NOT EXISTS idc (k TEXT PRIMARY KEY, ns TEXT NOT NULL, login TEXT NOT NULL, role TEXT NOT NULL, admin INTEGER NOT NULL, exp INTEGER NOT NULL)";
var MAKE_ACCT_RS = "CREATE TABLE IF NOT EXISTS acct_rs (cid TEXT PRIMARY KEY, ok_n INTEGER NOT NULL, fail_n INTEGER NOT NULL, last_status TEXT NOT NULL, last_at INTEGER NOT NULL, first_at INTEGER NOT NULL)";
var MAKE_ACCT_OUT = "CREATE TABLE IF NOT EXISTS acct_out (slot INTEGER PRIMARY KEY CHECK(slot=1), batch_id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, items TEXT NOT NULL, n INTEGER NOT NULL, total INTEGER NOT NULL, created_at INTEGER NOT NULL)";
var MAKE_ACCT_EX = "CREATE TABLE IF NOT EXISTS acct_ex (seq INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, created_at INTEGER NOT NULL)";
var view = (r, withBody = false) => ({
  id: String(r.id),
  state: r.state,
  method: String(r.method),
  url: String(r.url),
  owner: String(r.owner),
  record_ids: JSON.parse(String(r.record_ids || "[]")),
  attempts: Number(r.attempts),
  last_error: r.last_error == null ? null : String(r.last_error),
  created_at: Number(r.created_at),
  updated_at: Number(r.updated_at),
  ...withBody ? { body: String(r.body) } : {}
});
var WriteBufferCore = class {
  constructor(st, env, now = Date.now) {
    this.st = st;
    this.env = env;
    this.now = now;
    this.q(MAKE_QUEUE);
    this.q("CREATE INDEX IF NOT EXISTS wb_state_seq ON wb(state, seq)");
    this.q(MAKE_IDC);
    this.q(MAKE_META);
    this.q("CREATE TABLE IF NOT EXISTS stage_claim_auth (ns TEXT NOT NULL,key_hash TEXT NOT NULL,generation TEXT NOT NULL,proof_hash TEXT NOT NULL,principal_hash TEXT NOT NULL,state TEXT NOT NULL,record_id TEXT NOT NULL,exp INTEGER NOT NULL,PRIMARY KEY(ns,key_hash))");
    this.q(MAKE_ACCT_RS);
    this.q(MAKE_ACCT_EX);
    this.q(MAKE_ACCT_OUT);
    this.q("CREATE TABLE IF NOT EXISTS stage_claim_auth (ns TEXT NOT NULL,key_hash TEXT NOT NULL,generation TEXT NOT NULL,proof_hash TEXT NOT NULL,principal_hash TEXT NOT NULL,state TEXT NOT NULL,record_id TEXT NOT NULL,exp INTEGER NOT NULL,PRIMARY KEY(ns,key_hash))");
    if (!this.q("PRAGMA table_info(wb)").some((c) => c.name === "uid")) {
      try {
        this.q("ALTER TABLE wb ADD COLUMN uid INTEGER");
      } catch (e) {
        if (!/duplicate column/i.test(String(e))) throw e;
      }
    }
  }
  st;
  env;
  now;
  /** 這一列發出去的編號起點。 */
  uidOf(r) {
    return r.uid == null ? appUid(Number(r.created_at), Number(r.seq)) : Number(r.uid);
  }
  /**
   * 第十五輪：編號起點的配號器。單調遞增、永不回頭、永不重發：
   *   uid ＝ max(現在毫秒×1000, 上一個發出的 uid 之後的下一個整千)，發了就記在 wbm（不是從現存的列推——列被刪、被清掉，配號紀錄還在）。
   * 第十六輪：步距從 100 改成 1000，發出去的 uid 一律是 1000 的倍數，範圍只用該毫秒區塊的前半（尾數 0～499，APP_UID_SLOTS 以內）；
   * 後半（尾數 500～999）留給「完全沒有配號可用」時工作流自己造的備用編號（prelude newNumId），兩邊在結構上不可能相交。
   * 所以任何兩件登記（不論先後、同一毫秒、中間夾幾筆別的寫入、重送被刪掉重登、時鐘倒退）拿到的範圍都不重疊，
   * 也與沒登記的寫入（Portal 人按、佇列沒綁）向這裡要的 uid（allocateUid）不重疊——全站只有這一個發號來源。
   * 只有一顆佇列 DO（名字固定 main），配號就是這一個地方；沒有別的路徑能發 uid。
   */
  allocUid(t) {
    let last = Number(this.q("SELECT v FROM wbm WHERE k = 'last_uid'")[0]?.v ?? 0);
    if (!last) last = Number(this.q("SELECT MAX(created_at) AS m FROM wb WHERE method = ?", APP_METHOD)[0]?.m ?? 0) * 1e3 + 1e3;
    const uid4 = Math.max(Math.floor(t) * 1e3, (Math.floor(last / APP_UID_STRIDE) + 1) * APP_UID_STRIDE);
    this.q("INSERT OR REPLACE INTO wbm (k, v) VALUES ('last_uid', ?)", uid4);
    return uid4;
  }
  /** 一輪處理完後，把鬧鐘對準「隊首」與「記帳下一趟」中較早的那個。 */
  async rearm() {
    await this.schedule();
  }
  /** 沒登記的寫入（Portal 人按、佇列沒綁、舊呼叫端）向同一個配號器要一段編號起點；不留任何列，只推進配號紀錄。 */
  allocateUid() {
    return { uid: this.allocUid(this.now()) };
  }
  /** 本檔唯一的 SQL 出口。 */
  q(query, ...b) {
    return this.st.sql.exec(query, ...b).toArray();
  }
  /** Synchronous DO command: no await exists between read and conditional write. Expiry denies;
   * explicit revocation required before a new generation. The record itself remains in KBDB. */
  stageClaimAuthority(c) {
    const bad = (error) => ({ ok: false, error });
    const hash2 = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
    if (!c || typeof c.ns !== "string" || !c.ns || c.ns.length > 160) return bad("invalid_tenant");
    if (c.op === "revoke_all") {
      this.q("UPDATE stage_claim_auth SET state='revoked' WHERE ns=? AND state<>'revoked'", c.ns);
      return { ok: true };
    }
    if (!hash2(c.key_hash)) return bad("invalid_key");
    const read = () => this.q("SELECT * FROM stage_claim_auth WHERE ns=? AND key_hash=?", c.ns, c.key_hash)[0];
    const a = read();
    if (c.op === "get") return { ok: true, authority: a };
    if (typeof c.generation !== "string" || !c.generation || c.generation.length > 80) return bad("invalid_generation");
    if (c.op === "begin") {
      if (!hash2(c.proof_hash) || !hash2(c.principal_hash) || !Number.isSafeInteger(c.exp) || c.exp <= this.now() || c.exp > this.now() + 24 * 36e5) return bad("invalid_proof");
      if (a && a.state !== "revoked") return bad("claim_active_or_pending");
      if (a?.generation === c.generation) return bad("stale_generation");
      this.q("INSERT INTO stage_claim_auth(ns,key_hash,generation,proof_hash,principal_hash,state,record_id,exp) VALUES(?,?,?,?,?,'pending','',?) ON CONFLICT(ns,key_hash) DO UPDATE SET generation=excluded.generation,proof_hash=excluded.proof_hash,principal_hash=excluded.principal_hash,state='pending',record_id='',exp=excluded.exp WHERE stage_claim_auth.state='revoked'", c.ns, c.key_hash, c.generation, c.proof_hash, c.principal_hash, c.exp);
      return { ok: true, authority: read() };
    }
    if (!a || a.generation !== c.generation) return bad("stale_generation");
    if (c.op === "revoke") {
      this.q("UPDATE stage_claim_auth SET state='revoked' WHERE ns=? AND key_hash=? AND generation=?", c.ns, c.key_hash, c.generation);
      return { ok: true, authority: read() };
    }
    if (c.op === "activate") {
      if (a.state !== "pending" || a.exp <= this.now() || a.proof_hash !== c.proof_hash || typeof c.record_id !== "string" || !c.record_id || c.record_id.length > 160) return bad("invalid_activation");
      this.q("UPDATE stage_claim_auth SET state='active',record_id=? WHERE ns=? AND key_hash=? AND generation=? AND state='pending' AND proof_hash=? AND exp>?", c.record_id, c.ns, c.key_hash, c.generation, c.proof_hash, this.now());
      return { ok: true, authority: read() };
    }
    return bad("invalid_operation");
  }
  async enqueue(e) {
    const t = this.now();
    const existing = this.q("SELECT seq, state FROM wb WHERE id = ?", e.id)[0];
    const queuedCount = Number(this.q("SELECT COUNT(*) AS n FROM wb WHERE state = 'queued'")[0]?.n ?? 0);
    if (existing) {
      const ahead = existing.state === "queued" ? Number(this.q("SELECT COUNT(*) AS n FROM wb WHERE state = 'queued' AND seq < ?", existing.seq)[0]?.n ?? 0) : 0;
      return { id: e.id, state: existing.state, ahead, deduplicated: true, queued_total: queuedCount };
    }
    if (queuedCount >= MAX_QUEUED) return { error: "buffer_full" };
    this.q(
      "INSERT INTO wb (id, state, method, url, body, owner, caller, record_ids, attempts, next_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?,?)",
      e.id,
      "queued",
      e.method,
      e.url,
      e.body,
      e.owner,
      e.caller,
      JSON.stringify(e.record_ids),
      t,
      t,
      t
    );
    await this.schedule(t);
    return { id: e.id, state: "queued", ahead: queuedCount, deduplicated: false, queued_total: queuedCount + 1 };
  }
  status(id) {
    const r = this.q("SELECT * FROM wb WHERE id = ?", id)[0];
    return r ? { found: true, item: view(r) } : { found: false };
  }
  /** 還在排隊（或寫失敗）的、帶這個 record_id 的那筆（讓讀得到「自己剛送出、還在排隊」的資料；寫失敗的讓送的人看得到原因）。 */
  pendingRecord(recordId, owner) {
    const like = `%${JSON.stringify(recordId).slice(1, -1)}%`;
    const rows = owner ? this.q("SELECT * FROM wb WHERE state IN ('queued','failed') AND owner = ? AND record_ids LIKE ? ORDER BY seq DESC LIMIT 20", owner, like) : this.q("SELECT * FROM wb WHERE state IN ('queued','failed') AND record_ids LIKE ? ORDER BY seq DESC LIMIT 20", like);
    const hit = rows.find((r) => (!owner || r.owner === owner) && JSON.parse(String(r.record_ids)).includes(recordId));
    return hit ? { found: true, item: view(hit, true) } : { found: false };
  }
  summary(owner) {
    const t = this.now();
    const own = owner ? " AND owner = ?" : "";
    const b = owner ? [owner] : [];
    const n2 = (s) => Number(this.q(`SELECT COUNT(*) AS n FROM wb WHERE state = '${s}'${own}`, ...b)[0]?.n ?? 0);
    const oldest = this.q(`SELECT MIN(created_at) AS m FROM wb WHERE state = 'queued'${own}`, ...b)[0]?.m;
    const failed = this.q(`SELECT * FROM wb WHERE state = 'failed'${own} ORDER BY seq DESC LIMIT 20`, ...b).map((r) => view(r));
    return {
      queued: n2("queued"),
      failed: n2("failed"),
      done_recent: n2("done"),
      oldest_queued_age_ms: oldest == null ? null : t - Number(oldest),
      failed_items: failed,
      ...!owner ? { accounting_pending: (() => {
        const p = this.acctPending();
        return { recipe_stats: p.rs, execution_logs: p.ex };
      })() } : {}
    };
  }
  /** 鬧鐘對準「隊首那筆」與「記帳下一趟」中較早的那個；已經對準就不再寫（每次 setAlarm 都算一列寫入）。 */
  async schedule(_hint) {
    const n2 = this.q("SELECT next_at AS n FROM wb WHERE state = 'queued' AND method <> 'APP' ORDER BY seq LIMIT 1")[0]?.n;
    const ats = [];
    if (n2 != null) ats.push(Math.max(Number(n2), this.now()));
    const a = this.acctDueAt();
    if (a != null) ats.push(Math.max(a, this.now()));
    if (!ats.length) return;
    const at = Math.min(...ats);
    const cur = await this.st.getAlarm();
    if (cur !== at) await this.st.setAlarm(at);
  }
  // ── 記帳批次（inkstone/Arcrun#873 第 1 項）──────────────────────────────────────────────────
  flushMs() {
    const n2 = Number(this.env.ACCOUNTING_FLUSH_MS);
    return Number.isFinite(n2) && n2 >= 0 ? n2 : ACCT_FLUSH_MS;
  }
  meta(k) {
    return Number(this.q("SELECT v FROM wbm WHERE k = ?", k)[0]?.v ?? 0);
  }
  setMeta(k, v) {
    this.q("INSERT OR REPLACE INTO wbm (k, v) VALUES (?, ?)", k, v);
  }
  acctPending() {
    const frozen = this.q("SELECT kind, n FROM acct_out WHERE slot=1")[0];
    return {
      rs: Number(this.q("SELECT COUNT(*) AS n FROM acct_rs")[0]?.n ?? 0) + (frozen?.kind === "recipe_stat" ? Number(frozen.n) : 0),
      ex: Number(this.q("SELECT COUNT(*) AS n FROM acct_ex")[0]?.n ?? 0) + (frozen?.kind === "exec_log" ? Number(frozen.n) : 0)
    };
  }
  acctDueAt() {
    const p = this.acctPending();
    if (p.rs + p.ex === 0) return null;
    const frozen = this.q("SELECT created_at FROM acct_out WHERE slot=1")[0];
    const oldest = Math.min(
      Number(this.q("SELECT MIN(first_at) AS m FROM acct_rs")[0]?.m ?? Infinity),
      Number(this.q("SELECT MIN(created_at) AS m FROM acct_ex")[0]?.m ?? Infinity)
    );
    const due = frozen || p.rs + p.ex >= ACCT_FLUSH_EARLY ? this.now() : oldest + this.flushMs();
    return Math.max(due, this.meta("acct_hold_until"));
  }
  /** Admission of a new row is bounded, including already frozen rows. */
  async acctAdd(kind, payload) {
    const t = this.now();
    if (!this.st.transactionSync) return { error: "acct_storage_unavailable" };
    const previous = await this.st.getAlarm(), recovery = t + Math.max(1e3, this.flushMs());
    if (previous === null || previous <= this.now()) await this.st.setAlarm(recovery);
    const result = this.st.transactionSync(() => {
      const count = this.acctPending();
      const pending2 = count.rs + count.ex;
      if (kind === "recipe_stat") {
        const p = payload;
        if (typeof p?.canonical_id !== "string" || !p.canonical_id || typeof p.ok !== "boolean") return { error: "bad_payload" };
        if (pending2 >= ACCT_MAX_PENDING && !this.q("SELECT cid FROM acct_rs WHERE cid=?", p.canonical_id).length) return { error: "acct_full" };
        const at = typeof p.at === "number" && Number.isFinite(p.at) ? p.at : 0;
        const st = p.ok ? "success" : "failure";
        this.q(
          `INSERT INTO acct_rs (cid, ok_n, fail_n, last_status, last_at, first_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(cid) DO UPDATE SET ok_n = ok_n + excluded.ok_n, fail_n = fail_n + excluded.fail_n,
             last_status = CASE WHEN excluded.last_at >= last_at THEN excluded.last_status ELSE last_status END,
             last_at = MAX(last_at, excluded.last_at)`,
          p.canonical_id,
          p.ok ? 1 : 0,
          p.ok ? 0 : 1,
          st,
          at,
          t
        );
      } else if (kind === "exec_log") {
        const p = payload;
        if (typeof p?.workflow_id !== "string" || !p.workflow_id || p.verdict !== "success" && p.verdict !== "failed") return { error: "bad_payload" };
        if (pending2 >= ACCT_MAX_PENDING) return { error: "acct_full" };
        this.q("INSERT INTO acct_ex (payload, created_at) VALUES (?, ?)", JSON.stringify({ ...p, accounting_at_ms: t }), t);
      } else return { error: "bad_kind" };
      const accepted = this.acctPending();
      return { ok: true, pending: accepted.rs + accepted.ex };
    });
    if ("error" in result) return result;
    await this.schedule(t);
    return result;
  }
  acctFlight = null;
  /** A single persisted frozen batch survives isolate recreation. All network
   * IO is after atomic movement; new admissions cannot mutate frozen content.
   * The promise joins same-isolate alarm/GET requests; it is not the durability fence.
   */
  flushAcct() {
    if (this.acctFlight) return this.acctFlight;
    const flight = this.flushAcctOnce().finally(() => {
      if (this.acctFlight === flight) this.acctFlight = null;
    });
    this.acctFlight = flight;
    return flight;
  }
  freezeAcct() {
    if (!this.st.transactionSync) return void 0;
    return this.st.transactionSync(() => {
      const frozen = this.q("SELECT * FROM acct_out WHERE slot=1")[0];
      if (frozen) return frozen;
      const firstRs = Number(this.q("SELECT MIN(first_at) AS m FROM acct_rs")[0]?.m ?? Infinity);
      const firstEx = Number(this.q("SELECT MIN(created_at) AS m FROM acct_ex")[0]?.m ?? Infinity);
      const rs = firstRs <= firstEx ? this.q("SELECT * FROM acct_rs ORDER BY first_at,cid LIMIT ?", ACCT_FLUSH_CHUNK) : [];
      const ex = rs.length ? [] : this.q("SELECT seq,payload,created_at FROM acct_ex ORDER BY seq LIMIT ?", ACCT_FLUSH_CHUNK);
      if (!rs.length && !ex.length) return void 0;
      const kind = rs.length ? "recipe_stat" : "exec_log";
      const items = rs.length ? rs.map((x) => ({ canonical_id: String(x.cid), ok: Number(x.ok_n), fail: Number(x.fail_n), last_status: String(x.last_status), last_at: Number(x.last_at) })) : ex.map((x) => ({ ...JSON.parse(String(x.payload)), accounting_at_ms: Number(x.created_at) }));
      const total = rs.length ? rs.reduce((a, x) => a + Number(x.ok_n) + Number(x.fail_n), 0) : ex.length;
      this.q("INSERT INTO acct_out(slot,batch_id,kind,items,n,total,created_at) VALUES(1,?,?,?,?,?,?)", crypto.randomUUID(), kind, JSON.stringify(items), items.length, total, this.now());
      if (rs.length) for (const x of rs) this.q("DELETE FROM acct_rs WHERE cid=?", x.cid);
      else this.q("DELETE FROM acct_ex WHERE seq <= ?", Number(ex[ex.length - 1].seq));
      return this.q("SELECT * FROM acct_out WHERE slot=1")[0];
    });
  }
  async flushAcctOnce() {
    const pend = () => {
      const p = this.acctPending();
      return p.rs + p.ex;
    };
    const handler = getReplayHandler();
    if (!handler || !this.st.transactionSync || !pend() || this.meta("acct_hold_until") > this.now()) return { flushed: 0, pending: pend() };
    let flushed = 0;
    for (let round = 0; round < 10 && pend() > 0; round++) {
      const row = this.freezeAcct();
      if (!row) break;
      const kind = row.kind, items = JSON.parse(String(row.items)), batchId = String(row.batch_id);
      this.setMeta("acct_hold_until", this.now() + 6e4);
      await this.schedule();
      const digest2 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ kind, items }))))).map((x) => x.toString(16).padStart(2, "0")).join("");
      const status = await this.postAcct(handler, kind, items, batchId, digest2);
      if (status === "ok") {
        this.st.transactionSync(() => {
          this.q("DELETE FROM acct_out WHERE slot=1 AND batch_id=?", batchId);
          this.setMeta("acct_fail", 0);
          this.setMeta("acct_hold_until", 0);
        });
        flushed += Number(row.total);
        continue;
      }
      const n2 = this.meta("acct_fail") + 1;
      this.st.transactionSync(() => {
        this.setMeta("acct_fail", n2);
        this.setMeta("acct_hold_until", this.now() + (status === "hold" ? HOLD_RETRY_MS : ACCT_BACKOFF_MS[Math.min(n2 - 1, ACCT_BACKOFF_MS.length - 1)]));
      });
      break;
    }
    return { flushed, pending: pend() };
  }
  async postAcct(handler, kind, items, batchId, digest2) {
    const token = this.env.KBDB_INTERNAL_TOKEN;
    const headers = { "content-type": "application/json", [REPLAY_HEADER]: `acct-${kind}`, "x-arcrun-priority": "background", "x-arcrun-caller": "write-buffer:accounting" };
    if (token) headers.authorization = `Bearer ${token}`;
    try {
      const res = await handler(markAccountingReplay(new Request("https://kbdb.internal/accounting/flush", { method: "POST", headers, body: JSON.stringify({ kind, items, batch_id: batchId, digest: digest2 }) })), this.env);
      if (res.status === 429) return "hold";
      if (!res.ok) return "later";
      const ack = await res.json();
      return ack?.success === true && ack.batch_id === batchId && ack.digest === digest2 ? "ok" : "later";
    } catch {
      return "later";
    }
  }
  /**
   * 重放一輪：從最舊的開始，一筆一筆；遇到「忙」就停（保持順序），排下一次鬧鐘。
   */
  async drain(maxItems = 20) {
    const handler = getReplayHandler();
    let done = 0, failed = 0, busy = false;
    if (!handler) {
      await this.st.setAlarm(this.now() + 5e3);
      return { done, failed, busy: true };
    }
    for (let i = 0; i < maxItems; i++) {
      const t = this.now();
      const r = this.q("SELECT * FROM wb WHERE state = 'queued' AND method <> 'APP' ORDER BY seq LIMIT 1")[0];
      if (!r) break;
      if (Number(r.next_at) > t) {
        await this.schedule(Number(r.next_at));
        busy = true;
        break;
      }
      const outcome = await this.replay(handler, r);
      const attempts = Number(r.attempts) + 1;
      if (outcome.kind === "held") {
        if (this.now() - Number(r.created_at) >= HOLD_MAX_AGE_MS) {
          this.q("UPDATE wb SET state='failed', last_error=?, updated_at=? WHERE id=?", `\u984D\u5EA6\u66AB\u6263\u8D85\u904E ${Math.round(HOLD_MAX_AGE_MS / 36e5)} \u5C0F\u6642\u4ECD\u672A\u6062\u5FA9\uFF1A${outcome.reason}`.slice(0, 500), this.now(), r.id);
          failed++;
          continue;
        }
        const next = this.now() + HOLD_RETRY_MS;
        this.q("UPDATE wb SET last_error=?, next_at=?, updated_at=? WHERE id=?", `\u984D\u5EA6\u66AB\u6263\uFF0C\u7B49\u6062\u5FA9\u5F8C\u5BEB\u5165\uFF1A${outcome.reason}`.slice(0, 500), next, this.now(), r.id);
        await this.schedule(next);
        busy = true;
        break;
      }
      if (outcome.kind === "done") {
        this.q("UPDATE wb SET state='done', attempts=?, last_error=NULL, body='', updated_at=? WHERE id=?", attempts, this.now(), r.id);
        done++;
      } else if (outcome.kind === "failed" || attempts >= MAX_ATTEMPTS) {
        const why = outcome.kind === "failed" ? outcome.reason : `\u91CD\u8A66 ${attempts} \u6B21\u4ECD\u5FD9\uFF1A${outcome.reason}`;
        this.q("UPDATE wb SET state='failed', attempts=?, last_error=?, updated_at=? WHERE id=?", attempts, why.slice(0, 500), this.now(), r.id);
        failed++;
      } else {
        const wait = DRAIN_BACKOFF_MS[Math.min(attempts - 1, DRAIN_BACKOFF_MS.length - 1)];
        const next = this.now() + wait;
        this.q("UPDATE wb SET attempts=?, last_error=?, next_at=?, updated_at=? WHERE id=?", attempts, outcome.reason.slice(0, 500), next, this.now(), r.id);
        await this.schedule(next);
        busy = true;
        break;
      }
    }
    this.purge();
    if (!busy && Number(this.q("SELECT COUNT(*) AS n FROM wb WHERE state = 'queued' AND method <> 'APP'")[0]?.n ?? 0) > 0) await this.schedule(this.now() + 100);
    return { done, failed, busy };
  }
  // ── AHub 寫入路由的整個請求（第七輪）：登記、取件、回報結果 ───────────────────────────────────
  /** 登記一件 AHub 寫入。已有同一件事就不再登記，回它現在的狀態（同一個呼叫方重送同一件事，結果只有一筆）。 */
  intakeApp(e) {
    const t = this.now();
    const ex = this.q("SELECT * FROM wb WHERE id = ? AND method = ?", e.id, APP_METHOD)[0];
    if (ex) {
      const stale = !!e.window_ms && t - Number(ex.created_at) > e.window_ms;
      const retryable = ex.state === "failed";
      if (!stale && !retryable) {
        const ahead = ex.state === "queued" ? Number(this.q("SELECT COUNT(*) AS n FROM wb WHERE state = 'queued' AND seq < ?", ex.seq)[0]?.n ?? 0) : 0;
        return { id: e.id, state: ex.state, deduplicated: true, inflight: ex.state === "queued" && Number(ex.attempts) === 0 && Number(ex.next_at) > t && ex.last_error == null, result: ex.last_error == null ? null : String(ex.last_error), ahead, uid: this.uidOf(ex) };
      }
      this.q("DELETE FROM wb WHERE id = ?", e.id);
    }
    const queued = Number(this.q("SELECT COUNT(*) AS n FROM wb WHERE state = 'queued'")[0]?.n ?? 0);
    if (queued >= MAX_QUEUED) return { error: "buffer_full" };
    const uid4 = this.allocUid(t);
    this.q(
      "INSERT INTO wb (id, state, method, url, body, owner, caller, record_ids, attempts, next_at, created_at, updated_at, uid) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?)",
      e.id,
      "queued",
      APP_METHOD,
      e.name,
      e.payload,
      "",
      "ahub",
      "[]",
      t + APP_INFLIGHT_LEASE_MS,
      t,
      t,
      uid4
    );
    return { id: e.id, state: "new", deduplicated: false, inflight: true, result: null, ahead: queued, uid: uid4 };
  }
  /** 直接跑的人（或排程重跑的人）回報結果。 */
  finishApp(id, o) {
    const r = this.q("SELECT * FROM wb WHERE id = ? AND method = ?", id, APP_METHOD)[0];
    if (!r) return { ok: false };
    const t = this.now();
    const note = (o.note ?? "").slice(0, 500);
    if (o.kind === "done") this.q("UPDATE wb SET state='done', body='', last_error=?, updated_at=? WHERE id=?", note || "\u5DF2\u5BEB\u5165", t, id);
    else if (o.kind === "drop") this.q("DELETE FROM wb WHERE id = ?", id);
    else if (o.kind === "failed") this.q("UPDATE wb SET state='failed', body='', last_error=?, updated_at=? WHERE id=?", note || "\u5BEB\u5165\u88AB\u62D2\u7D55", t, id);
    else if (o.kind === "held") {
      if (t - Number(r.created_at) >= HOLD_MAX_AGE_MS) this.q("UPDATE wb SET state='failed', body='', last_error=?, updated_at=? WHERE id=?", `\u984D\u5EA6\u66AB\u6263\u8D85\u904E ${Math.round(HOLD_MAX_AGE_MS / 36e5)} \u5C0F\u6642\u4ECD\u672A\u6062\u5FA9\uFF1A${note}`.slice(0, 500), t, id);
      else this.q("UPDATE wb SET last_error=?, next_at=?, updated_at=? WHERE id=?", note || "\u984D\u5EA6\u66AB\u6263", t + HOLD_RETRY_MS, t, id);
    } else if (o.kind === "requeue") this.q("UPDATE wb SET last_error=?, next_at=?, updated_at=? WHERE id=?", note || "\u77E5\u8B58\u5EAB\u5FD9\uFF0C\u5DF2\u6392\u968A", t, t, id);
    else {
      const attempts = Number(r.attempts) + 1;
      if (attempts >= MAX_ATTEMPTS) this.q("UPDATE wb SET state='failed', body='', attempts=?, last_error=?, updated_at=? WHERE id=?", attempts, `\u91CD\u8A66 ${attempts} \u6B21\u4ECD\u5FD9\uFF1A${note}`.slice(0, 500), t, id);
      else this.q("UPDATE wb SET attempts=?, last_error=?, next_at=?, updated_at=? WHERE id=?", attempts, note || "\u77E5\u8B58\u5EAB\u5FD9", t + DRAIN_BACKOFF_MS[Math.min(attempts - 1, DRAIN_BACKOFF_MS.length - 1)], t, id);
    }
    return { ok: true };
  }
  /** 排程取件：最舊的、到期的幾件，各給一段租約（沒回報就當它掛了、之後可再取）。 */
  claimApp(max = 1) {
    const t = this.now();
    const rows = this.q("SELECT * FROM wb WHERE state = 'queued' AND method = ? AND next_at <= ? ORDER BY attempts, seq LIMIT ?", APP_METHOD, t, Math.max(1, Math.min(max, 10)));
    const items = [];
    for (const r of rows) {
      this.q("UPDATE wb SET next_at = ?, updated_at = ? WHERE id = ?", t + APP_CLAIM_LEASE_MS, t, r.id);
      items.push({ id: String(r.id), name: String(r.url), payload: String(r.body), attempts: Number(r.attempts), uid: this.uidOf(r) });
    }
    return { items };
  }
  // ── 認人快取（第八輪）：KBDB 忙時收件仍認得出人 ─────────────────────────────────────────────
  // 鍵是 HMAC(KBDB_INTERNAL_TOKEN, ns+token)（引擎算好才送來）；值只有 login／role／admin。沒有 token 原文、也沒有它的 sha256。
  // 過了 exp（新鮮期）不刪：再留 IDENTITY_STALE_GRACE_MS 當「KBDB 忙、重驗不到」時的備用身分（stale:true）。撤銷照樣當場刪（idcPurge／idcDel）。
  idcGet(k) {
    const r = this.q("SELECT * FROM idc WHERE k = ?", k)[0];
    if (!r) return { hit: false };
    const t = this.now();
    if (Number(r.exp) + IDENTITY_STALE_GRACE_MS <= t) {
      this.q("DELETE FROM idc WHERE k = ?", k);
      return { hit: false };
    }
    return { hit: true, stale: Number(r.exp) <= t, login: String(r.login), role: String(r.role), admin: Number(r.admin) === 1 };
  }
  idcPut(e) {
    const t = this.now();
    this.q("DELETE FROM idc WHERE exp <= ?", t - IDENTITY_STALE_GRACE_MS);
    this.q("INSERT OR REPLACE INTO idc (k, ns, login, role, admin, exp) VALUES (?,?,?,?,?,?)", e.k, e.ns, e.login, e.role, e.admin ? 1 : 0, t + Math.max(1e3, e.ttl_ms));
    return { ok: true };
  }
  idcDel(k) {
    this.q("DELETE FROM idc WHERE k = ?", k);
    return { ok: true };
  }
  /** 撤銷：這個租戶下 login 本人與 `login.` 開頭的子代理；login 空＝整個租戶。 */
  idcPurge(ns, login) {
    const before = Number(this.q("SELECT COUNT(*) AS n FROM idc WHERE ns = ?", ns)[0]?.n ?? 0);
    if (!login) this.q("DELETE FROM idc WHERE ns = ?", ns);
    else this.q("DELETE FROM idc WHERE ns = ? AND (login = ? OR substr(login, 1, ?) = ?)", ns, login, login.length + 1, login + ".");
    return { purged: before - Number(this.q("SELECT COUNT(*) AS n FROM idc WHERE ns = ?", ns)[0]?.n ?? 0) };
  }
  async replay(handler, r) {
    const token = this.env.KBDB_INTERNAL_TOKEN;
    const headers = { "content-type": "application/json", [REPLAY_HEADER]: String(r.id), "x-arcrun-priority": "background", "x-arcrun-caller": `write-buffer:${String(r.caller || "unknown")}` };
    if (token) headers.authorization = `Bearer ${token}`;
    const url = new URL(`https://kbdb.internal${String(r.url)}`);
    const caller = String(r.caller || "");
    if ((caller === "cypher-kbdb-proxy" || caller.startsWith("cypher-kbdb-proxy/")) && (r.method === "PATCH" && /^\/records\/[^/]+$/.test(url.pathname) || r.method === "POST" && url.pathname === "/records/batch-write")) {
      const owner = String(r.owner || "");
      const scope = url.searchParams.get("owner_id");
      if (!owner || owner.startsWith("studio_draft_private_v1:") || scope !== null && scope !== owner) return { kind: "failed", reason: "owner_scope_required: \u820A\u6392\u968A\u5BEB\u5165\u7F3A\u79DF\u6236\u8B49\u660E\u6216\u6B78\u5C6C\u77DB\u76FE\uFF1B\u8ACB\u9A57\u8B49\u5148\u524D\u7D50\u679C\u518D\u4EE5\u5DF2\u6388\u6B0A\u79DF\u6236\u91CD\u9001\u3002" };
      url.searchParams.set("owner_id", owner);
    }
    let res;
    try {
      res = await handler(new Request(url.toString(), { method: String(r.method), headers, body: String(r.body) }), this.env);
    } catch (e) {
      return { kind: "busy", reason: `replay threw: ${e instanceof Error ? e.message : String(e)}` };
    }
    const text = await res.text().catch(() => "");
    if (res.status >= 200 && res.status < 300) return { kind: "done" };
    if (res.status === 409 && /record_exists/.test(text)) return { kind: "done" };
    if (res.status === 429) return { kind: "held", reason: `HTTP 429 ${text.slice(0, 200)}` };
    if (res.status === 503 || res.status >= 500 || res.status === 408) return { kind: "busy", reason: `HTTP ${res.status} ${text.slice(0, 200)}` };
    return { kind: "failed", reason: `HTTP ${res.status} ${text.slice(0, 300)}` };
  }
  purge() {
    const t = this.now();
    this.q("DELETE FROM wb WHERE state='done' AND updated_at < ?", t - DONE_KEEP_MS);
    this.q("DELETE FROM wb WHERE state='failed' AND updated_at < ?", t - FAILED_KEEP_MS);
  }
};
var WriteBuffer = class {
  core;
  constructor(state, env) {
    this.core = new WriteBufferCore(state.storage, env);
  }
  async fetch(req) {
    const u = new URL(req.url);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (u.pathname === "/enqueue" && req.method === "POST") {
      const r = await this.core.enqueue(await req.json());
      return "error" in r ? json(r, 507) : json(r);
    }
    if (u.pathname.startsWith("/status/")) return json(this.core.status(decodeURIComponent(u.pathname.slice("/status/".length))));
    if (u.pathname === "/summary") return json(this.core.summary(u.searchParams.get("owner") || void 0));
    if (u.pathname === "/pending-record") return json(this.core.pendingRecord(u.searchParams.get("record_id") || "", u.searchParams.get("owner") || ""));
    if (u.pathname === "/stage-claim-authority" && req.method === "POST") return json(this.core.stageClaimAuthority(await req.json()));
    if (u.pathname === "/app-intake" && req.method === "POST") {
      const r = this.core.intakeApp(await req.json());
      return "error" in r ? json(r, 507) : json(r);
    }
    if (u.pathname === "/app-uid" && req.method === "POST") return json(this.core.allocateUid());
    if (u.pathname === "/app-finish" && req.method === "POST") {
      const b = await req.json();
      return json(this.core.finishApp(b.id, b));
    }
    if (u.pathname === "/app-claim" && req.method === "POST") return json(this.core.claimApp(Number((await req.json().catch(() => ({}))).max ?? 1)));
    if (u.pathname === "/idc-get" && req.method === "POST") return json(this.core.idcGet((await req.json()).k));
    if (u.pathname === "/idc-put" && req.method === "POST") return json(this.core.idcPut(await req.json()));
    if (u.pathname === "/idc-del" && req.method === "POST") return json(this.core.idcDel((await req.json()).k));
    if (u.pathname === "/idc-purge" && req.method === "POST") {
      const b = await req.json();
      return json(this.core.idcPurge(b.ns, b.login));
    }
    if (u.pathname === "/acct-add" && req.method === "POST") {
      const b = await req.json();
      const r = await this.core.acctAdd(b.kind, b.payload);
      return "error" in r ? json(r, 507) : json(r);
    }
    if (u.pathname === "/acct-status" && req.method === "GET") return json(this.core.acctPending());
    if (u.pathname === "/acct-flush" && req.method === "POST") {
      const r = await this.core.flushAcct();
      await this.core.rearm();
      return json(r);
    }
    if (u.pathname === "/drain" && req.method === "POST") return json(await this.core.drain());
    return json({ error: "not_found" }, 404);
  }
  async alarm() {
    await this.core.drain();
    await this.core.flushAcct();
    await this.core.rearm();
  }
};

// kbdb/src/actions/stage-online-receiver.ts
init_d1();
init_field_index();
init_graph_query();

// shared/stage-receipt/index.ts
var sha = /^[a-f0-9]{40}$/;
var hex64 = /^[a-f0-9]{64}$/;
var issue = /^[\w.-]+\/[\w.-]+#\d+$/;
var version = /^\d+\.\d+\.\d+$/;
var enc = new TextEncoder();
var domain = "arcrun-stage-legacy-receipt-v1\n";
var digestHex = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", typeof s === "string" ? enc.encode(s) : s)), (n2) => n2.toString(16).padStart(2, "0")).join("");
function parseLegacyReceiptPolicy(raw2, now = Date.now()) {
  if (typeof raw2 !== "string" || raw2.length > 6e3) return null;
  try {
    const p = JSON.parse(raw2);
    const keys = ["target", "tenant", "ledgerIssue", "claimIssue", "principal", "station", "requestId", "signId", "artifactRepo", "artifactCommit", "artifactPath", "receiptSha256", "repo", "commit", "version", "previousCommit", "previousVersion", "shippedAt", "healthUrl", "expiresAt"];
    if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).length !== keys.length || keys.some((k) => !Object.prototype.hasOwnProperty.call(p, k) || k !== "expiresAt" && typeof p[k] !== "string") || p.target !== "stage" || !/^[-\w.]{1,120}$/.test(p.tenant) || !issue.test(p.ledgerIssue) || !issue.test(p.claimIssue) || !/^[-\w]+(?:\.[-\w]+){1,2}$/.test(p.principal) || !/^[-\w.]{1,80}$/.test(p.station) || !/^\d{1,20}$/.test(p.requestId) || !/^\d{1,20}$/.test(p.signId) || !/^[-\w.]{1,100}$/.test(p.artifactRepo) || !sha.test(p.artifactCommit) || !/^docs\/evidence\/[\w./-]+\/stage-record\.pending\.json$/.test(p.artifactPath) || p.artifactPath.split("/").some((s) => s === "." || s === "..") || !hex64.test(p.receiptSha256) || !/^[-\w.]+\/[-\w.]+$/.test(p.repo) || !sha.test(p.commit) || !sha.test(p.previousCommit) || p.commit === p.previousCommit || !version.test(p.version) || !version.test(p.previousVersion) || !Number.isFinite(Date.parse(p.shippedAt)) || !Number.isSafeInteger(p.expiresAt) || p.expiresAt <= now || p.expiresAt > now + 24 * 36e5) return null;
    const u = new URL(p.healthUrl);
    if (u.protocol !== "https:" || u.username || u.password || u.pathname !== "/health" || u.search || u.hash || u.port) return null;
    return p;
  } catch {
    return null;
  }
}
async function openLegacyReceipt(secret, body, sig, p, policyRaw, now = Date.now()) {
  if (!secret || body.length > 23e4 || !sig || !hex64.test(sig) || p.expiresAt <= now) return null;
  try {
    const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const a = Uint8Array.from(sig.match(/../g), (x) => parseInt(x, 16));
    if (!await crypto.subtle.verify("HMAC", k, a, enc.encode(domain + body))) return null;
    const e = JSON.parse(body);
    if (!e || Array.isArray(e) || Object.keys(e).length !== 8 || ["policySha256", "principal", "station", "requestId", "signId", "generation", "receiptBase64"].some((k2) => typeof e[k2] !== "string") || e.policySha256 !== await digestHex(policyRaw) || e.principal !== p.principal || e.station !== p.station || e.requestId !== p.requestId || e.signId !== p.signId || !/^[-\w.]{1,120}$/.test(e.generation) || !Number.isSafeInteger(e.iat) || e.iat > now || now - e.iat > 6e4 || typeof e.receiptBase64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(e.receiptBase64)) return null;
    const bytes = Uint8Array.from(atob(e.receiptBase64), (c) => c.charCodeAt(0));
    if (!bytes.length || bytes.length > 16e4 || await digestHex(bytes) !== p.receiptSha256) return null;
    return { envelope: e, bytes };
  } catch {
    return null;
  }
}

// kbdb/src/actions/stage-record-atomic.ts
init_record_crud();
init_field_index();

// kbdb/src/actions/stage-write-fence.ts
var TABLE = "stage_ledger_write_fence";
var tableSql = `CREATE TABLE IF NOT EXISTS ${TABLE} (owner_id TEXT PRIMARY KEY, template_id TEXT NOT NULL UNIQUE, nonce TEXT)`;
function protects(r, insert = false) {
  const keyField = `('fld_' || f.template_id || '_key')`, kindField = `('fld_' || f.template_id || '_kind')`;
  const role = (field, value) => `((${field}=${keyField} AND (${value} IN ('current','stage-lease') OR ${value} LIKE 'h~%')) OR (${field}=${kindField} AND ${value} IN ('current','history','lease')))`;
  const hasStageRole = (x) => `EXISTS (SELECT 1 FROM entries sr JOIN entries sv ON sv.id=sr.dst_id WHERE sr.src_id=${x} AND ${role("sr.rel_id", "sv.content")})`;
  const belongs = (x) => `EXISTS (SELECT 1 FROM entries b WHERE b.src_id=${x} AND b.rel_id='sys_belongs' AND b.dst_id=f.template_id AND (b.owner_id=f.owner_id OR EXISTS (SELECT 1 FROM entries root WHERE root.id=b.src_id AND root.owner_id=f.owner_id) OR (${r}.id=b.src_id AND ${r}.owner_id=f.owner_id)))`;
  const rootOf2 = (x) => `(${belongs(x)} AND ${hasStageRole(x)})`;
  const assignsStageRole = `(${belongs(`${r}.src_id`)} AND EXISTS (SELECT 1 FROM entries sv WHERE sv.id=${r}.dst_id AND ${role(`${r}.rel_id`, "sv.content")}))`;
  const assignsStageValue = `EXISTS (SELECT 1 FROM entries cell WHERE cell.dst_id=${r}.id AND ${belongs("cell.src_id")} AND ${role("cell.rel_id", `${r}.content`)})`;
  const schema = `(${r}.id=f.template_id OR (${r}.src_id=f.template_id AND ${r}.rel_id='sys_belongs') OR (${r}.rel_id='sys_field_of' AND ${r}.dst_id=f.template_id) OR EXISTS (SELECT 1 FROM entries field WHERE field.rel_id='sys_field_of' AND field.dst_id=f.template_id AND (field.src_id=${r}.id OR field.id=${r}.id)))`;
  const exact = insert ? ` AND NOT EXISTS (SELECT 1 FROM entries old WHERE old.id=${r}.id ${["content", "owner_id", "src_id", "rel_id", "dst_id", "tpl_id", "fmt", "props", "parent_id", "page_name", "metadata_json", "refs_json", "tags_json", "task_status", "created_by", "perm_class", "sort_key", "origin"].map((k) => `AND old.${k} IS ${r}.${k}`).join(" ")})` : "";
  return `EXISTS (SELECT 1 FROM ${TABLE} f WHERE f.nonce IS NULL AND (
 (${schema}${exact}) OR (${r}.tpl_id=f.template_id AND ${r}.owner_id=f.owner_id)
 OR (${r}.rel_id='sys_belongs' AND ${r}.dst_id=f.template_id AND (${r}.owner_id=f.owner_id OR EXISTS (SELECT 1 FROM entries root WHERE root.id=${r}.src_id AND root.owner_id=f.owner_id)) AND ${hasStageRole(`${r}.src_id`)})
 OR ${assignsStageRole} OR ${assignsStageValue}
 OR ${rootOf2(`${r}.id`)} OR ${rootOf2(`${r}.src_id`)}
 OR EXISTS (SELECT 1 FROM entries cell WHERE cell.dst_id=${r}.id AND cell.src_id IS NOT NULL AND ${rootOf2("cell.src_id")})
 ))`;
}
function protectsTemplate(r) {
  return `EXISTS (SELECT 1 FROM ${TABLE} f WHERE f.nonce IS NULL AND f.template_id=${r}.id)`;
}
var trigger = (name, table, event, when) => `CREATE TRIGGER IF NOT EXISTS ${name} BEFORE ${event} ON ${table} WHEN ${when} BEGIN SELECT RAISE(ABORT,'stage_ledger_fenced'); END`;
var definitions = [
  ["stage_ledger_entry_insert", trigger("stage_ledger_entry_insert", "entries", "INSERT", protects("NEW", true))],
  ["stage_ledger_entry_update", trigger("stage_ledger_entry_update", "entries", "UPDATE", `${protects("OLD")} OR ${protects("NEW")}`)],
  ["stage_ledger_entry_delete", trigger("stage_ledger_entry_delete", "entries", "DELETE", protects("OLD"))],
  ["stage_ledger_template_insert", trigger("stage_ledger_template_insert", "templates", "INSERT", protectsTemplate("NEW"))],
  ["stage_ledger_template_update", trigger("stage_ledger_template_update", "templates", "UPDATE", `${protectsTemplate("OLD")} OR ${protectsTemplate("NEW")}`)],
  ["stage_ledger_template_delete", trigger("stage_ledger_template_delete", "templates", "DELETE", protectsTemplate("OLD"))]
];
var normalize = (s) => s.replace(/\bIF NOT EXISTS\b/gi, "").replace(/\s+/g, " ").replace(/;\s*$/, "").trim();
var assertSql = (expression, params = []) => ({ sql: `SELECT CASE WHEN (${expression}) THEN 1 ELSE json_extract('stage_fence_failed','$') END AS stage_fence`, params });
async function fenceTableExists(db) {
  return !!await db.first(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [TABLE]);
}
async function verifyDefinitions(db) {
  const table = await db.first(`SELECT name,sql FROM sqlite_master WHERE type='table' AND name=?`, [TABLE]);
  if (!table || normalize(table.sql) !== normalize(tableSql)) throw Error("stage_fence_table_mismatch");
  const rows = await db.all(`SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN (${definitions.map(() => "?").join(",")})`, definitions.map(([name]) => name));
  const seen = new Map((rows.results ?? []).map((x) => [x.name, normalize(x.sql)]));
  if (definitions.some(([name, sql]) => seen.get(name) !== normalize(sql))) throw Error("stage_fence_definition_mismatch");
  return [table, ...rows.results ?? []];
}
async function provisionStageWriteFence(db, owner, templateId) {
  if (!owner || !templateId || !["d1", "sqlite-file"].includes(db.info?.driver ?? "")) throw Error("stage_fence_not_supported");
  await db.batch([{ sql: tableSql }, ...definitions.map(([, sql]) => ({ sql }))]);
  await verifyDefinitions(db);
  await db.batch([{ sql: `INSERT OR IGNORE INTO ${TABLE}(owner_id,template_id,nonce) VALUES(?,?,NULL)`, params: [owner, templateId] }, assertSql(`EXISTS(SELECT 1 FROM ${TABLE} WHERE owner_id=? AND template_id=? AND nonce IS NULL)`, [owner, templateId])]);
}
async function stageWriteFenceBatch(db, owner, required = false) {
  if (!await fenceTableExists(db)) {
    if (required) throw Error("stage_write_fence_not_provisioned");
    return { head: [], tail: [] };
  }
  const row = await db.first(`SELECT template_id,nonce FROM ${TABLE} WHERE owner_id=?`, [owner]);
  if (!row) {
    if (required) throw Error("stage_write_fence_not_provisioned");
    return { head: [], tail: [] };
  }
  if (!row.template_id || row.nonce !== null) throw Error("stage_write_fence_invalid");
  const schema = await verifyDefinitions(db);
  const nonce = crypto.randomUUID();
  return { head: [...schema.map((x) => assertSql("EXISTS(SELECT 1 FROM sqlite_master WHERE name=? AND sql=?)", [x.name, x.sql])), { sql: `UPDATE ${TABLE} SET nonce=? WHERE owner_id=? AND template_id=? AND nonce IS NULL`, params: [nonce, owner, row.template_id] }, assertSql(`EXISTS(SELECT 1 FROM ${TABLE} WHERE owner_id=? AND template_id=? AND nonce=?)`, [owner, row.template_id, nonce])], tail: [assertSql(`EXISTS(SELECT 1 FROM ${TABLE} WHERE owner_id=? AND template_id=? AND nonce=?)`, [owner, row.template_id, nonce]), { sql: `UPDATE ${TABLE} SET nonce=NULL WHERE owner_id=? AND template_id=? AND nonce=?`, params: [owner, row.template_id, nonce] }, assertSql(`EXISTS(SELECT 1 FROM ${TABLE} WHERE owner_id=? AND template_id=? AND nonce IS NULL)`, [owner, row.template_id])] };
}

// kbdb/src/actions/stage-record-atomic.ts
var TEMPLATE = "ahub_stage";
var KEY = "stage-lease";
var SHA = /^[a-f0-9]{40}$/;
var VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
var STAGE_LEASE_SLOTS = ["lease_id", "lease_fence", "lease_expires_ms", "lease_state", "grant_id", "claim_ref", "signoff_ref", "lease_prev_commit", "lease_prev_version"];
var StageStoreConflict = class extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
    this.name = "StageStoreConflict";
  }
  reason;
};
var conflict = (r) => {
  throw new StageStoreConflict(r);
};
var idValid = (s) => typeof s === "string" && s.length > 0 && s.length <= 160;
async function hash(s) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function setup(db, owner) {
  if (!idValid(owner) || !["d1", "sqlite-file"].includes(db.info?.driver ?? "")) return conflict("stage_store_not_configured");
  const t = await getTemplate(db, TEMPLATE);
  if (!t || t.card_format === 1) return conflict("stage_template_not_supported");
  const slots = JSON.parse(t.slots_json);
  if (!Array.isArray(slots) || STAGE_LEASE_SLOTS.some((s) => !slots.includes(s))) return conflict("stage_template_not_configured");
  if (!await fieldIndexReady(db, ["key", "version"].map((s) => fieldEntryId(t.id, s)))) return conflict("stage_indexes_not_ready");
  return t;
}
function assertSql2(expression, params = []) {
  return { sql: `SELECT CASE WHEN (${expression}) THEN 1 ELSE json_extract('stage_guard_failed', '$') END AS stage_guard`, params };
}
function indexedKeyGuard(t, owner, key, id) {
  const f = fieldEntryId(t.id, "key");
  return assertSql2(`EXISTS (SELECT 1 FROM field_value_index_spec WHERE rel_id=? AND state='ready') AND (SELECT COUNT(*) FROM field_value_index WHERE rel_id=? AND value=? AND owner=?)=?${id ? " AND EXISTS (SELECT 1 FROM field_value_index WHERE rel_id=? AND value=? AND owner=? AND record_id=?)" : ""}`, [f, f, key, owner, id ? 1 : 0, ...id ? [f, key, owner, id] : []]);
}
function absent(id) {
  return assertSql2("NOT EXISTS (SELECT 1 FROM entries WHERE id=?)", [id]);
}
function fieldValueSql() {
  return "(SELECT CASE WHEN COUNT(*)=1 THEN MIN(v.content) END FROM entries r JOIN entries v ON v.id=r.dst_id WHERE r.src_id=? AND r.rel_id=? AND r.owner_id=?)";
}
function equalsRecord(t, owner, rid, expected) {
  const head = assertSql2(`EXISTS (SELECT 1 FROM entries WHERE id=? AND owner_id=?) AND (SELECT COUNT(*) FROM entries WHERE src_id=? AND rel_id=? AND dst_id=? AND owner_id=?)=1`, [rid, owner, rid, SYS_BELONGS, t.id, owner]);
  return [head, ...Object.entries(expected).map(([s, v]) => assertSql2(`${fieldValueSql()}=?`, [rid, fieldEntryId(t.id, s), owner, v]))];
}
function slotSubset(v, keys) {
  const p = {};
  for (const k of keys) {
    if (typeof v[k] !== "string" || v[k] === "") return conflict("lease_or_record_corrupt");
    p[k] = v[k];
  }
  return p;
}
async function keyRecord(db, t, owner, key) {
  const found = await fieldIndexRecordIds(db, [fieldEntryId(t.id, "key")], key, owner, 2);
  if (!found.exhausted || found.ids.length > 1) return conflict("stage_duplicate_key");
  if (!found.ids.length) return null;
  const r = await getRecord(db, found.ids[0]);
  if (!r || r.template_id !== t.id || r.owner_id !== owner || r.values.key !== key) return conflict("stage_record_mismatch");
  return r;
}
async function transactional(db, owner, ops, guards, requireFence = false) {
  const fence = await stageWriteFenceBatch(db, owner, requireFence);
  const r = await applyRecordBatch(db, ops, { ownerId: owner, transactionGuards: [...guards, ...fence.head], transactionTail: fence.tail });
  if (!r.ok) throw new Error(`stage batch refused: ${r.error}`);
}
var BOUND = ["key", "kind", "by", "commit", "version", "lease_id", "lease_fence", "lease_expires_ms", "lease_state", "grant_id", "claim_ref", "signoff_ref", "lease_prev_commit", "lease_prev_version"];
var leaseSubset = (r) => slotSubset(r.values, BOUND);
async function activateStageLedgerWriteFence(db, owner) {
  const t = await setup(db, owner);
  const current = await keyRecord(db, t, owner, "current");
  const lease = await keyRecord(db, t, owner, KEY);
  if (!current || !SHA.test(current.values.commit) || !VERSION.test(current.values.version) || lease && lease.values.lease_state !== "released") return conflict("stage_fence_activation_requires_reconciliation");
  await provisionStageWriteFence(db, owner, t.id);
}
async function peekStageStore(db, owner) {
  const t = await setup(db, owner), cur = await keyRecord(db, t, owner, "current"), r = await keyRecord(db, t, owner, KEY);
  if (!cur || !SHA.test(cur.values.commit) || !VERSION.test(cur.values.version)) return conflict("stage_current_not_initialized");
  let lease = null;
  if (r) {
    const v = leaseSubset(r);
    if (!Number.isSafeInteger(Number(v.lease_expires_ms)) || !Number.isSafeInteger(Number(v.lease_fence)) || !["active", "recorded", "released", "revoked"].includes(v.lease_state)) return conflict("lease_corrupt");
    lease = { owner, principal: v.by, commit: v.commit, version: v.version, grantId: v.grant_id, leaseId: v.lease_id, fence: v.lease_fence, claimRef: v.claim_ref, signoffRef: v.signoff_ref, expiresMs: Number(v.lease_expires_ms), previousCommit: v.lease_prev_commit, previousVersion: v.lease_prev_version, state: v.lease_state };
  }
  return { current: { commit: cur.values.commit, version: cur.values.version }, lease };
}
function payloadOk(p, h) {
  return typeof p.repo === "string" && /^[\w.-]+\/[\w.-]+$/.test(p.repo) && p.commit === h.commit && p.version === h.version && p.expectedPrevious === h.previousCommit && p.expectedPreviousVersion === h.previousVersion && SHA.test(p.expectedPrevious) && VERSION.test(p.expectedPreviousVersion) && Array.isArray(p.commits) && p.commits.length > 0 && p.commits.length <= 300 && p.commits[0] === p.commit.slice(0, 10) && p.commits.every((x) => /^[a-f0-9]{10}$/.test(x)) && new Set(p.commits).size === p.commits.length && Array.isArray(p.tickets) && p.tickets.length <= 400 && p.tickets.every((x) => /^[\w.-]+\/[\w.-]+#\d+$/.test(x)) && new Set(p.tickets).size === p.tickets.length;
}
function same(d, fields) {
  return !!d && Object.entries(fields).every(([k, v]) => d.values[k] === v);
}
var numericRelease = (v) => /^\d+\.\d+\.\d+$/.test(v) && v.split(".").every((n2) => Number.isSafeInteger(Number(n2)));
function forwardRelease(from, to) {
  if (!numericRelease(from) || !numericRelease(to)) return false;
  const a = from.split(".").map(Number), b = to.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] > a[i];
  return false;
}
async function reconcileLegacyStageReceiptAtomically(db, r, claim) {
  const p = r.evidence;
  if (!idValid(r.owner) || !idValid(r.principal) || !/^[a-f0-9]{64}$/.test(r.receiptSha256) || !p || "target" in p && p.target !== "stage" || !forwardRelease(p.expectedPreviousVersion, p.version) || !SHA.test(p.expectedPrevious) || !SHA.test(p.commit) || p.commit === p.expectedPrevious || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(r.shippedAt) || !Number.isFinite(Date.parse(r.shippedAt))) return conflict("invalid_verified_legacy_receipt");
  if (!/^[a-f0-9]{12,40}$/.test(r.observedLiveCommit) || !p.commit.startsWith(r.observedLiveCommit) || r.observedLiveVersion !== p.version) return conflict("receipt_not_live_stage");
  const immutableEvidence = { commit: p.commit, version: p.version, previousCommit: p.expectedPrevious, previousVersion: p.expectedPreviousVersion };
  if (!payloadOk(p, immutableEvidence)) return conflict("invalid_shipment_evidence");
  const t = await setup(db, r.owner), cur = await keyRecord(db, t, r.owner, "current"), lease = await keyRecord(db, t, r.owner, KEY);
  if (!cur) return conflict("stage_current_not_initialized");
  const historyId = "rec_stage_history_" + await hash(r.owner + "\n" + p.version + "\n" + p.commit), history = await getRecord(db, historyId);
  const note = ("verified legacy receipt sha256=" + r.receiptSha256 + "; " + String(p.note ?? "")).slice(0, 500);
  const evidence = { commit: p.commit, version: p.version, repo: p.repo, by: r.principal, prev_commit: p.expectedPrevious, commits: p.commits.join(","), commits_n: String(p.commits.length), tickets: p.tickets.join(","), tickets_n: String(p.tickets.length), window: String(p.commits.length), shipped_at: r.shippedAt, note };
  if (same(cur, { ...evidence, key: "current", kind: "current" }) && history?.owner_id === r.owner && history.template_id === t.id && same(history, { ...evidence, kind: "history" })) return "already_recorded";
  if (cur.values.commit !== p.expectedPrevious || cur.values.version !== p.expectedPreviousVersion || history) return conflict("stale_current_or_version_taken");
  if (cur.values.shipped_at && (!Number.isFinite(Date.parse(cur.values.shipped_at)) || Date.parse(r.shippedAt) <= Date.parse(cur.values.shipped_at))) return conflict("receipt_time_not_forward");
  if (lease && lease.values.lease_state !== "released") return conflict("stage_train_requires_reconciliation");
  const versionIndex = fieldEntryId(t.id, "version");
  const versionGuard = assertSql2("EXISTS (SELECT 1 FROM field_value_index_spec WHERE rel_id=? AND state='ready') AND NOT EXISTS (SELECT 1 FROM field_value_index WHERE rel_id=? AND value=? AND owner=?)", [versionIndex, versionIndex, p.version, r.owner]);
  const guards = [indexedKeyGuard(t, r.owner, KEY, lease?.record_id ?? null), ...lease ? equalsRecord(t, r.owner, lease.record_id, leaseSubset(lease)) : [], indexedKeyGuard(t, r.owner, "current", cur.record_id), ...equalsRecord(t, r.owner, cur.record_id, slotSubset(cur.values, ["key", "kind", "commit", "version"])), versionGuard, absent(historyId)];
  if (claim) {
    const ct = await getTemplate(db, "ahub_claim");
    if (!ct || ct.card_format === 1 || !await fieldIndexReady(db, [fieldEntryId(ct.id, "key")]) || claim.principal !== r.principal) return conflict("stage_claim_guard_not_ready");
    guards.push(indexedKeyGuard(ct, r.owner, claim.key, claim.recordId), ...equalsRecord(ct, r.owner, claim.recordId, { key: claim.key, station: claim.station, state: "doing", managed_principal: claim.principal, managed_generation: claim.generation, managed_receipt: claim.proof }));
  }
  await transactional(db, r.owner, [{ op: "post", template: TEMPLATE, record_id: historyId, values: { ...evidence, key: "h~" + p.version + "~" + p.commit.slice(0, 10), kind: "history" } }, { op: "patch", id: cur.record_id, values: { ...evidence, key: "current", kind: "current" } }], guards, true);
  const [row, hist] = await Promise.all([getRecord(db, cur.record_id), getRecord(db, historyId)]);
  if (!same(row, { ...evidence, key: "current" }) || !same(hist, { ...evidence, kind: "history" })) return conflict("stage_record_readback_pending");
  return "confirmed";
}
async function verifyLegacyStageReceiptBytes(bytes, expected, live) {
  if (bytes.byteLength > 16e4 || bytes.byteLength === 0 || !idValid(expected.owner) || !idValid(expected.principal) || !idValid(expected.station) || !SHA.test(expected.commit) || !SHA.test(expected.previousCommit) || !forwardRelease(expected.previousVersion, expected.version)) return conflict("invalid_receipt_expectation");
  const decoded = new TextDecoder().decode(bytes), encoded = new TextEncoder().encode(decoded);
  if (encoded.length !== bytes.length || encoded.some((n2, i) => n2 !== bytes[i]) || await hash(decoded) !== expected.receiptSha256) return conflict("receipt_checksum_mismatch");
  let p;
  try {
    p = JSON.parse(decoded);
  } catch {
    return conflict("receipt_invalid_json");
  }
  if (!p || typeof p !== "object" || Array.isArray(p)) return conflict("receipt_invalid_schema");
  const v = p, allowed = ["commit", "commits", "tickets", "window", "repo", "version", "by", "note"];
  if (Object.keys(v).some((k) => !allowed.includes(k)) || v.repo !== expected.repo || v.commit !== expected.commit || v.version !== expected.version || v.by !== expected.station || typeof v.note !== "string" || v.note.length > 500 || !Array.isArray(v.commits) || v.window !== v.commits.length || !Array.isArray(v.tickets)) return conflict("receipt_scope_mismatch");
  if (live.ok !== true || typeof live.bundle_commit !== "string" || !/^[a-f0-9]{12,40}$/.test(live.bundle_commit) || !expected.commit.startsWith(live.bundle_commit) || live.bundle_version !== expected.version) return conflict("receipt_not_live_stage");
  const evidence = { repo: expected.repo, commit: expected.commit, version: expected.version, expectedPrevious: expected.previousCommit, expectedPreviousVersion: expected.previousVersion, commits: v.commits, tickets: v.tickets, note: v.note };
  if (!payloadOk(evidence, { commit: expected.commit, version: expected.version, previousCommit: expected.previousCommit, previousVersion: expected.previousVersion })) return conflict("invalid_shipment_evidence");
  return { owner: expected.owner, principal: expected.principal, receiptSha256: expected.receiptSha256, observedLiveCommit: live.bundle_commit, observedLiveVersion: expected.version, shippedAt: expected.shippedAt, evidence };
}

// kbdb/src/actions/stage-online-receiver.ts
async function receiveOnlineLegacyStageReceipt(env, raw2, signature) {
  const policyRaw = env.STAGE_ONLINE_LEGACY_POLICY, p = parseLegacyReceiptPolicy(policyRaw);
  const fail = (status, error) => ({ status, body: { success: false, error } });
  if (!p || !policyRaw) return fail(403, "stage_receipt_policy_not_configured");
  const opened = await openLegacyReceipt(env.KBDB_INTERNAL_TOKEN, raw2, signature, p, policyRaw);
  if (!opened) return fail(403, "stage_receipt_envelope_denied");
  const { envelope: e, bytes } = opened, key_hash = await digestHex(p.claimIssue), principal_hash = await digestHex(p.principal);
  const db = dbOf(env);
  const active = async () => {
    const a = await stageClaimAuthority(env, { op: "get", ns: p.tenant, key_hash });
    const x = a?.authority;
    if (!(a?.ok === true && x?.state === "active" && x.ns === p.tenant && x.key_hash === key_hash && x.principal_hash === principal_hash && x.generation === e.generation && x.exp > Date.now() && p.expiresAt > Date.now())) return null;
    const found = await recordsByFieldValuePage(db, "ahub_claim", "key", p.claimIssue, p.tenant, 2, 0, true);
    const row = found?.records[0], v = row?.values;
    if (!found || found.totalExact !== true || found.total !== 1 || found.records.length !== 1 || !row || row.owner_id !== p.tenant || row.record_id !== x.record_id || !v || v.key !== p.claimIssue || v.station !== p.station || v.managed_principal !== p.principal || v.managed_generation !== e.generation || v.state !== "doing" || typeof v.managed_receipt !== "string" || await digestHex(v.managed_receipt) !== x.proof_hash) return null;
    return { recordId: row.record_id, key: p.claimIssue, station: p.station, principal: p.principal, generation: e.generation, proof: v.managed_receipt };
  };
  try {
    if (!await active()) return fail(403, "stage_claim_no_longer_active");
    const response = await fetch(p.healthUrl, { headers: { "Cache-Control": "no-cache, no-store" }, redirect: "manual", signal: AbortSignal.timeout(1e4) });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return fail(503, "stage_health_redirect_denied");
    }
    if (!response.ok) {
      await response.body?.cancel();
      return fail(503, "stage_health_unavailable");
    }
    const live = await response.json();
    const r = await verifyLegacyStageReceiptBytes(bytes, { owner: p.tenant, principal: p.principal, station: p.station, receiptSha256: p.receiptSha256, repo: p.repo, commit: p.commit, version: p.version, previousCommit: p.previousCommit, previousVersion: p.previousVersion, shippedAt: p.shippedAt }, live);
    if (!await active()) return fail(403, "stage_claim_no_longer_active");
    const stageIndex = await enableFieldIndex(db, "ahub_stage", ["key", "version"]);
    const claimIndex = await enableFieldIndex(db, "ahub_claim", ["key"]);
    if (stageIndex?.ready !== true || claimIndex?.ready !== true) return fail(503, "stage_required_index_backfill_pending_no_ledger_write");
    const s = await peekStageStore(db, p.tenant);
    if (s.current.commit !== p.previousCommit || s.current.version !== p.previousVersion) {
      if (s.current.commit === p.commit && s.current.version === p.version) {
        try {
          const prior = await reconcileLegacyStageReceiptAtomically(db, r);
          if (prior === "already_recorded") return { status: 200, body: { success: true, record_state: prior, commit: p.commit, version: p.version, receipt_sha256: p.receiptSha256 } };
        } catch {
        }
        return fail(409, "already_current_readback_required");
      }
      return fail(409, "stage_current_changed");
    }
    if (!await active()) return fail(403, "stage_claim_no_longer_active");
    await activateStageLedgerWriteFence(db, p.tenant);
    const claim = await active();
    if (!claim) return fail(403, "stage_claim_no_longer_active");
    const result = await reconcileLegacyStageReceiptAtomically(db, r, claim);
    return { status: 201, body: { success: true, record_state: result, commit: p.commit, version: p.version, receipt_sha256: p.receiptSha256, commits_count: r.evidence.commits.length, tickets_count: r.evidence.tickets.length } };
  } catch {
    return fail(503, "stage_receipt_reconcile_or_readback_required");
  }
}

// kbdb/src/index.ts
var app = new Hono2();
app.use("*", async (c, next) => {
  const t0 = Date.now();
  await next();
  try {
    c.res.headers.append("Server-Timing", `kbdb_in;dur=${Date.now() - t0}`);
    const colo = c.req.raw.cf?.colo;
    if (typeof colo === "string" && /^[A-Z]{3,4}$/.test(colo)) c.res.headers.set("X-KBDB-Colo", colo);
  } catch {
  }
});
app.use("*", async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (path === "/" || path === "/health") return next();
  const token = c.env.KBDB_INTERNAL_TOKEN;
  if (!token) {
    console.warn("[kbdb] KBDB_INTERNAL_TOKEN \u672A\u8A2D\u5B9A\u2014\u2014\u5168\u90E8\u8ACB\u6C42\u62D2\u7D55\uFF0C\u8ACB\u91CD\u8DD1\u5B89\u88DD\u5668\u4EE5\u6CE8\u5165\u91D1\u9470");
    return c.json({ error: "Unauthorized", detail: "kbdb \u5C1A\u672A\u8A2D\u5B9A\u5167\u90E8\u91D1\u9470\uFF0C\u8ACB\u91CD\u8DD1\u5B89\u88DD\u5668" }, 401);
  }
  const auth = c.req.header("Authorization");
  if (!auth || auth !== `Bearer ${token}`) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  return next();
});
app.get("/write-buffer", async (c) => {
  const s = await bufferSummary(c.env, c.req.query("owner_id") || void 0);
  if (!s) return c.json({ success: true, enabled: false, message: "\u9019\u500B\u5BE6\u4F8B\u6C92\u6709\u7D81\u5BEB\u5165\u7DE9\u885D\uFF08WRITE_BUFFER\uFF09\uFF0C\u5BEB\u5165\u5FD9\u6642\u7167\u820A\u56DE 503\u3002" });
  return c.json({ success: true, enabled: true, ...s });
});
app.post("/write-buffer/app/stage-claim-authority", async (c) => {
  const r = await stageClaimAuthority(c.env, await c.req.json());
  return r ? c.json(r, 200) : c.json({ ok: false, error: "protected_authority_unavailable" }, 503);
});
app.post("/write-buffer/app/intake", async (c) => {
  const r = await appIntake(c.env, await c.req.json());
  return r ? c.json({ success: !("error" in r), ...r }, "error" in r ? 507 : 200) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/uid", async (c) => {
  const r = await appUidAlloc(c.env);
  return r ? c.json({ success: true, ...r }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/finish", async (c) => {
  const b = await c.req.json();
  const r = await appFinish(c.env, b.id, b);
  return r ? c.json({ success: r.ok }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/claim", async (c) => {
  const r = await appClaim(c.env, Number((await c.req.json().catch(() => ({}))).max ?? 1));
  return r ? c.json({ success: true, ...r }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/idc-get", async (c) => {
  const r = await identityGet(c.env, (await c.req.json()).k);
  return r ? c.json({ success: true, ...r }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/idc-put", async (c) => {
  const r = await identityPut(c.env, await c.req.json());
  return r ? c.json({ success: r.ok }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/idc-del", async (c) => {
  const r = await identityDel(c.env, (await c.req.json()).k);
  return r ? c.json({ success: r.ok }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/write-buffer/app/idc-purge", async (c) => {
  const b = await c.req.json();
  const r = await identityPurge(c.env, b.ns, b.login ?? "");
  return r ? c.json({ success: true, ...r }) : c.json({ success: false, enabled: false }, 503);
});
app.post("/recipe-stats/record", accountingIntake("recipe_stat"));
app.post("/execution-log/record", accountingIntake("exec_log"));
app.use("/execution-log/*", accountingFlushBeforeRead);
app.use("/execution-log", accountingFlushBeforeRead);
app.use("/recipe-stats/*", accountingFlushBeforeRead);
app.get("/write-buffer/:id", async (c) => {
  const s = await bufferStatus(c.env, c.req.param("id"));
  if (!s) return c.json({ success: false, enabled: false }, 404);
  return c.json({ success: s.found, ...s }, s.found ? 200 : 404);
});
app.use("*", writeBuffer);
app.use("*", replicaSession);
app.use("*", frontDoor);
app.use("*", speedometer);
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  if (err instanceof LimitExceededError) return c.json(err.body, 422);
  if (err instanceof FullReadForbiddenError) return c.json(err.body, 422);
  if (isTransientD1Error(err)) {
    console.warn("[kbdb] transient D1 error \u2192 503", err instanceof Error ? err.message : err);
    c.header("Retry-After", "2");
    return c.json({
      success: false,
      error: "kbdb_busy",
      reason: err instanceof GateTimeoutError ? "queue_timeout" : /overloaded|too many resources/i.test(err instanceof Error ? err.message : String(err)) ? "d1_overloaded" : "transient",
      retryable: true,
      message: "\u77E5\u8B58\u5EAB\u7684\u8CC7\u6599\u5EAB\u9019\u4E00\u523B\u592A\u5FD9\uFF0C\u66AB\u6642\u8B80\u5BEB\u4E0D\u5230\u3002\u9019\u4E0D\u662F\u8CC7\u6599\u4E0D\u5B58\u5728\uFF0C\u4E5F\u4E0D\u662F\u767B\u5165\u904E\u671F\uFF1B\u8ACB\u5E7E\u79D2\u5F8C\u518D\u8A66\u3002"
    }, 503);
  }
  console.error("[kbdb] unhandled error", err);
  return c.json({ success: false, error: "internal_error", message: err instanceof Error ? err.message : String(err) }, 500);
});
app.post("/internal/stage/reconcile", async (c) => {
  const raw2 = await c.req.text();
  const r = await receiveOnlineLegacyStageReceipt(c.env, raw2, c.req.header("X-Arcrun-Stage-Receipt-Signature"));
  return c.json(r.body, r.status);
});
app.get("/", (c) => c.json({ service: "arcrun-kbdb", tier: "base", status: "ok" }));
var HEALTH_CACHE_MS = 1e4;
var healthCache = null;
app.get("/health", async (c) => {
  const now = Date.now();
  if (!healthCache || now - healthCache.at > HEALTH_CACHE_MS) {
    healthCache = {
      at: now,
      report: await probeDataLayer(dbOf(c.env)),
      // 執行紀錄住在另一顆庫（inkstone/Arcrun#222）：那顆庫沒建／表沒套，寫入端吞錯、讀取端 500——
      // 同 Arcrun#159，「伺服器活著」不等於「這台能用」，所以 /health 也要量它。
      execLog: await probeExecLogDb(() => execLogDbOf(c.env))
    };
  }
  const dataLayer = healthCache.report;
  const execLog = healthCache.execLog;
  const healthy = dataLayer.ok && execLog.ok;
  const i = dbOf(c.env).info;
  const info = { driver: i?.driver ?? "d1", billing: i?.billing ?? "metered", ...i?.engine_version ? { engine_version: i.engine_version } : {} };
  return c.json(
    // write_buffer.bound：這台有沒有綁到寫入緩衝的 Durable Object（inkstone/Arcrun#670 第十輪）。沒綁＝忙時寫入沒有「先收下」可用，
    // 只能回 503；stage 曾因此整整一天看起來一切正常卻一次都沒收下過（部署把 DO binding 洗掉了）。只回有沒有，不影響 ok／status。
    { ok: healthy, status: healthy ? "ok" : "degraded", storage: info, data_layer: dataLayer, exec_log: execLog, write_buffer: { bound: !!c.env.WRITE_BUFFER && typeof c.env.WRITE_BUFFER.idFromName === "function" } },
    healthy ? 200 : 503
  );
});
app.get("/maintenance/relation-orphans", async (c) => {
  const { scanRelationOrphans: scanRelationOrphans2 } = await Promise.resolve().then(() => (init_relation_orphans(), relation_orphans_exports));
  const limit = Number(c.req.query("limit") ?? "200");
  const report2 = await scanRelationOrphans2(dbOf(c.env), Number.isFinite(limit) ? limit : 200);
  return c.json({ success: true, ...report2 });
});
app.post("/maintenance/accelerator-indexes", async (c) => {
  const { buildAcceleratorIndexes: buildAcceleratorIndexes2 } = await Promise.resolve().then(() => (init_accelerator_indexes(), accelerator_indexes_exports));
  const body = await c.req.json().catch(() => null);
  const report2 = await buildAcceleratorIndexes2(dbOf(c.env), { confirm: body?.confirm === true });
  healthCache = null;
  return c.json({ success: !report2.items.some((i) => i.state === "failed"), ...report2 });
});
app.get("/maintenance/kind-orphans", async (c) => {
  const { scanKindOrphans: scanKindOrphans2 } = await Promise.resolve().then(() => (init_kind_orphans(), kind_orphans_exports));
  const limit = Number(c.req.query("limit") ?? "200");
  const report2 = await scanKindOrphans2(dbOf(c.env), {
    owner_id: c.req.query("owner_id") || void 0,
    limit: Number.isFinite(limit) ? limit : 200
  });
  return c.json({ success: true, ...report2 });
});
app.post("/maintenance/kind-orphans/purge", async (c) => {
  const { purgeKindOrphans: purgeKindOrphans2, PurgeInputError: PurgeInputError2 } = await Promise.resolve().then(() => (init_orphan_purge(), orphan_purge_exports));
  const body = await c.req.json().catch(() => null);
  if (!body || !Array.isArray(body.ids) || !body.ids.every((x) => typeof x === "string")) {
    return c.json({ success: false, error: "ids \u5FC5\u586B\uFF0C\u4E14\u8981\u662F\u5B57\u4E32\u9663\u5217\uFF08\u5148\u7528 GET /maintenance/kind-orphans \u5DE1\u6AA2\u518D\u5E36\u9032\u4F86\uFF09" }, 400);
  }
  try {
    const report2 = await purgeKindOrphans2(dbOf(c.env), {
      ids: body.ids,
      owner_id: typeof body.owner_id === "string" && body.owner_id ? body.owner_id : void 0,
      confirm: body.confirm === true,
      include_content: body.include_content === true
    });
    let vectors_deleted = 0;
    const embeddedIds = report2.items.filter((i) => i.verdict === "deleted" && i.was_embedded).map((i) => i.id);
    if (embeddedIds.length > 0) {
      const { embedEnabled: embedEnabled2 } = await Promise.resolve().then(() => (init_embed(), embed_exports));
      const { vectorsOf: vectorsOf2 } = await Promise.resolve().then(() => (init_select(), select_exports));
      if (embedEnabled2(c.env)) {
        try {
          await vectorsOf2(c.env).deleteByIds(embeddedIds);
          vectors_deleted = embeddedIds.length;
        } catch {
        }
      }
    }
    return c.json({ success: true, ...report2, vectors_deleted });
  } catch (e) {
    if (e instanceof PurgeInputError2) return c.json({ success: false, error: e.message }, 400);
    throw e;
  }
});
app.post("/maintenance/card-format", async (c) => {
  const { runCardFormat: runCardFormat2, CardFormatError: CardFormatError2 } = await Promise.resolve().then(() => (init_card_migrate(), card_migrate_exports));
  const { withWriteTally: withWriteTally2 } = await Promise.resolve().then(() => (init_maintenance_quota(), maintenance_quota_exports));
  const body = await c.req.json().catch(() => null);
  const actions = ["status", "copy", "verify", "switch", "abort", "cleanup"];
  if (!body || typeof body.template !== "string" || !body.template || typeof body.action !== "string" || !actions.includes(body.action)) {
    return c.json({ success: false, error: `template\uFF08\u5B57\u4E32\uFF09\u8207 action\uFF08${actions.join("\uFF0F")}\uFF09\u5FC5\u586B` }, 400);
  }
  const tally = { rowsWritten: 0 };
  try {
    const rep = await runCardFormat2(withWriteTally2(dbOf(c.env), tally), body.action, body.template, {
      batch: typeof body.batch === "number" ? body.batch : void 0,
      count: body.count === true,
      retention_days: typeof body.retention_days === "number" ? body.retention_days : void 0
    });
    return c.json({ success: true, ...rep, rows_written: tally.rowsWritten });
  } catch (e) {
    if (e instanceof CardFormatError2) return c.json({ success: false, error: e.message }, e.status);
    throw e;
  }
});
app.route("/entries", entryRoutes);
app.route("/templates", templateRoutes);
app.route("/sheets", templateRoutes);
app.route("/records", recordRoutes);
app.route("/recipe-stats", recipeStatRoutes);
app.route("/accounting", accountingRoutes);
app.route("/sequences", sequenceRoutes);
app.route("/execution-log", executionLogRoutes);
app.route("/embed", embedRoutes);
app.route("/entities", entityRoutes);
app.route("/map", mapRoutes);
app.route("/graph", graphRoutes);
app.route("/retrieve", retrieveRoutes);
app.route("/usage-brakes", usageBrakeRoutes);
setReplayHandler((req, env, ctx) => app.fetch(req, env, ctx));
var index_default = app;
export {
  WriteBuffer,
  index_default as default,
  isTransientD1Error
};
