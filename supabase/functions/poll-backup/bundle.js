// supabase/functions/poll-backup/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// lib/cron-auth.ts
import { createHash, timingSafeEqual } from "node:crypto";
function isAuthorizedCron(authHeader, secret = process.env.CRON_SECRET) {
  if (!secret || !authHeader) return false;
  const digest = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(authHeader), digest(`Bearer ${secret}`));
}
async function isAuthorizedPoll(authHeader, checkDbToken, secret = process.env.CRON_SECRET) {
  if (isAuthorizedCron(authHeader, secret)) return true;
  const m = /^Bearer ([0-9a-f]{64})$/.exec(authHeader ?? "");
  if (!m) return false;
  try {
    return await checkDbToken(m[1]);
  } catch (err) {
    console.warn("Poll token check failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

// lib/nps.ts
var NPS_ALERTS_URL = "https://developer.nps.gov/api/v1/alerts";
var PAGE_SIZE = 500;
var MAX_PAGES = 40;
async function fetchAllNpsAlerts(apiKey, fetchFn = fetch) {
  const alerts = [];
  let total = -1;
  let start = 0;
  let pages = 0;
  while (total < 0 || start < total) {
    if (pages >= MAX_PAGES) {
      throw new Error(`NPS feed exceeded ${MAX_PAGES} pages (total=${total})`);
    }
    const url = `${NPS_ALERTS_URL}?limit=${PAGE_SIZE}&start=${start}`;
    const res = await fetchFn(url, { cache: "no-store", headers: { "X-Api-Key": apiKey } });
    if (!res.ok) {
      throw new Error(`NPS API error: HTTP ${res.status} at start=${start}`);
    }
    let body;
    try {
      body = await res.json();
    } catch {
      throw new Error(`NPS API returned invalid JSON at start=${start}`);
    }
    if (!body || !Array.isArray(body.data)) {
      throw new Error(`NPS API response has no data array at start=${start}`);
    }
    const pageTotal = Number.parseInt(body.total ?? "", 10);
    if (!Number.isFinite(pageTotal) || pageTotal < 0) {
      throw new Error(`NPS API response has no valid total at start=${start}`);
    }
    if (total >= 0 && pageTotal !== total) {
      throw new Error(`NPS total changed between pages (${total} -> ${pageTotal})`);
    }
    total = pageTotal;
    alerts.push(...body.data);
    pages++;
    if (body.data.length === 0) break;
    start += PAGE_SIZE;
  }
  if (alerts.length !== total) {
    throw new Error(`NPS feed incomplete: received ${alerts.length} of ${total} alerts`);
  }
  if (total === 0) {
    throw new Error('NPS feed is empty; refusing to treat that as "no alerts anywhere"');
  }
  return { alerts, total, pages };
}

// lib/alert-hash.ts
import { createHash as createHash2 } from "node:crypto";
function normalizeText(value) {
  return (value ?? "").replace(/\r\n?/g, "\n").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").trim();
}
function contentHash(a) {
  const parts = [a.title, a.description, a.category, a.url].map(normalizeText);
  return createHash2("sha256").update(JSON.stringify(parts)).digest("hex");
}
function npsDate(value) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? "");
  return m ? m[1] : null;
}

// lib/diff-snapshot.ts
var alertKey = (parkCode, npsAlertId) => `${parkCode}:${npsAlertId}`;
function toVersion(a) {
  return {
    content_hash: contentHash(a),
    title: a.title ?? "",
    description: a.description ?? "",
    category: a.category ?? "",
    url: a.url ?? "",
    nps_date: npsDate(a.lastIndexedDate),
    raw: a
  };
}
function diffSnapshot(known, feed, opts) {
  const minRatio = opts.minFeedRatio ?? 0.8;
  const diff = {
    appeared: [],
    edited: [],
    reappeared: [],
    seen: [],
    missed: [],
    removed: [],
    removals_skipped: false,
    duplicates: 0
  };
  const knownByKey = new Map(known.map((k) => [alertKey(k.park_code, k.nps_alert_id), k]));
  const present = /* @__PURE__ */ new Set();
  for (const a of feed) {
    const key = alertKey(a.parkCode, a.id);
    if (present.has(key)) {
      diff.duplicates++;
      continue;
    }
    present.add(key);
    const prev = knownByKey.get(key);
    const version = toVersion(a);
    if (!prev) {
      diff.appeared.push({ park_code: a.parkCode, nps_alert_id: a.id, version });
    } else if (!prev.is_current) {
      diff.reappeared.push({
        alert_id: prev.alert_id,
        version: version.content_hash === prev.content_hash ? null : version
      });
    } else if (version.content_hash !== prev.content_hash) {
      diff.edited.push({ alert_id: prev.alert_id, version });
    } else {
      diff.seen.push({ alert_id: prev.alert_id, nps_date: version.nps_date });
    }
  }
  diff.removals_skipped = opts.previousFeedSize !== null && present.size < opts.previousFeedSize * minRatio;
  if (!diff.removals_skipped) {
    for (const k of known) {
      if (!k.is_current || present.has(alertKey(k.park_code, k.nps_alert_id))) continue;
      if (k.missed_at) diff.removed.push(k.alert_id);
      else diff.missed.push(k.alert_id);
    }
  }
  return diff;
}

// lib/poller.ts
async function runPoll(store, fetchFeed, parkInfo, trigger) {
  const run = await store.startRun(trigger);
  try {
    if (await store.otherRunInProgress(run.id)) {
      await store.finishRun(run.id, "skipped", "another run in progress");
      return { status: "skipped", runId: run.id, reason: "another run in progress" };
    }
    const base = await store.latestOkRun();
    const current = await store.loadCurrent();
    const feed = await fetchFeed();
    const currentKeys = new Set(current.map((k) => alertKey(k.park_code, k.nps_alert_id)));
    const others = feed.alerts.filter((a) => !currentKeys.has(alertKey(a.parkCode, a.id))).map((a) => a.id);
    const past = others.length > 0 ? await store.loadByNpsId([...new Set(others)]) : [];
    const known = [...current, ...past.filter((k) => !currentKeys.has(alertKey(k.park_code, k.nps_alert_id)))];
    const diff = diffSnapshot(known, feed.alerts, { previousFeedSize: base?.fetched ?? null });
    const parks = Array.from(new Set(feed.alerts.map((a) => a.parkCode))).map(parkInfo);
    const counts = await store.applyPoll({
      runId: run.id,
      baseRunId: base?.id ?? null,
      diff,
      parks,
      npsTotal: feed.total
    });
    return { status: "ok", runId: run.id, counts, removalsSkipped: diff.removals_skipped, duplicates: diff.duplicates };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await store.finishRun(run.id, "failed", message).catch(() => {
    });
    return { status: "failed", runId: run.id, error: message };
  }
}

// lib/poll-backup.ts
var BACKUP_AFTER_MINUTES = 20;
var TRIAL_KEY = "DEMO_KEY";
async function backupPoll(opts) {
  const age = opts.lastOkAt ? ((opts.now ?? Date.now()) - Date.parse(opts.lastOkAt)) / 6e4 : Infinity;
  if (!opts.force && age < BACKUP_AFTER_MINUTES) return { status: "not_needed", ageMinutes: Math.round(age) };
  return runPoll(
    opts.store,
    opts.fetchFeed,
    // Parks are seeded, so a park new to the database is rare; it is stored under its code.
    (code) => ({ park_code: code, ...opts.parkName?.(code) ?? { name: code, designation: null } }),
    opts.trigger
  );
}

// lib/supabase-paging.ts
var PAGE_SIZE2 = 1e3;
async function fetchAllRows(buildPage) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE2) {
    const { data, error } = await buildPage(from, from + PAGE_SIZE2 - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE2) return rows;
  }
}

// lib/poll-store-supabase.ts
var STALE_RUN_MS = 5 * 60 * 1e3;
function supabasePollStore(db2) {
  return {
    async startRun(trigger) {
      const { data, error } = await db2.from("poll_runs").insert({ trigger, status: "running" }).select("id, started_at").single();
      if (error) throw error;
      return data;
    },
    async otherRunInProgress(runId) {
      const since = new Date(Date.now() - STALE_RUN_MS).toISOString();
      const { count, error } = await db2.from("poll_runs").select("id", { count: "exact", head: true }).eq("status", "running").lt("id", runId).gte("started_at", since);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    async latestOkRun() {
      const { data, error } = await db2.from("poll_runs").select("id, fetched").eq("status", "ok").order("started_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    async loadCurrent() {
      return fetchAllRows(
        (from, to) => db2.from("alert_poll_state").select("*").eq("is_current", true).order("alert_id").range(from, to)
      );
    },
    async loadByNpsId(npsAlertIds) {
      const known = [];
      for (let i = 0; i < npsAlertIds.length; i += 100) {
        const ids = npsAlertIds.slice(i, i + 100);
        known.push(
          ...await fetchAllRows(
            (from, to) => db2.from("alert_poll_state").select("*").in("nps_alert_id", ids).order("alert_id").range(from, to)
          )
        );
      }
      return known;
    },
    async applyPoll({ runId, baseRunId, diff, parks, npsTotal }) {
      const { data, error } = await db2.rpc("apply_poll", {
        p_run_id: runId,
        p_base_run_id: baseRunId,
        p_diff: diff,
        p_parks: parks,
        p_nps_total: npsTotal
      });
      if (error) throw new Error(`apply_poll: ${error.message}`);
      return data;
    },
    async finishRun(runId, status, message) {
      const { error } = await db2.from("poll_runs").update({ status, error: message, finished_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", runId);
      if (error) throw error;
    }
  };
}

// supabase/functions/poll-backup/index.ts
var db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false }
});
Deno.serve(async (req) => {
  const checkToken = async (token) => {
    const { data: data2, error: error2 } = await db.rpc("check_poll_token", { p_token: token });
    if (error2) throw error2;
    return data2 === true;
  };
  if (!await isAuthorizedPoll(req.headers.get("authorization"), checkToken, "")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data, error } = await db.from("poll_runs").select("started_at").eq("status", "ok").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return Response.json({ status: "failed", error: "database" }, { status: 500 });
  const result = await backupPoll({
    store: supabasePollStore(db),
    lastOkAt: data?.started_at ?? null,
    fetchFeed: () => fetchAllNpsAlerts(Deno.env.get("NPS_API_KEY") || TRIAL_KEY),
    trigger: "supabase_backup",
    force: new URL(req.url).searchParams.get("force") === "1"
  });
  console.log(JSON.stringify(result));
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
});
