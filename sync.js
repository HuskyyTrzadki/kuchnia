/* Stan wspólny dla telefonu i Maca.
   KuchniaDoc: dokument + scalanie (każde pole ma czas zmiany, wygrywa nowsze).
   KuchniaSync: zapis/odczyt pliku stan.json w prywatnym repo GitHub. */
(function (root) {
  "use strict";

  const TOMBSTONE_MS = 90 * 24 * 3600 * 1000;
  const SAFE_KEY = /^[\w:.\-]{1,120}$/;
  const isObj = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
  const time = (t) => (Number.isFinite(t) && t > 0 ? t : 0);
  const okKey = (k) => SAFE_KEY.test(k) && k !== "__proto__" && k !== "constructor" && k !== "prototype";

  function stable(value) {
    if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
    if (isObj(value)) {
      return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined)
        .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
    }
    return JSON.stringify(value === undefined ? null : value);
  }

  function empty() {
    return { v: 1, sel: { v: null, t: 0 }, day: { v: 0, t: 0 }, resetAt: 0, checks: {}, custom: {} };
  }

  function sanitize(raw) {
    const doc = empty();
    if (!isObj(raw)) return doc;
    if (isObj(raw.sel) && isObj(raw.sel.v)) doc.sel = { v: raw.sel.v, t: time(raw.sel.t) };
    if (isObj(raw.day) && [0, 1, 2, 3].includes(raw.day.v)) doc.day = { v: raw.day.v, t: time(raw.day.t) };
    doc.resetAt = time(raw.resetAt);
    for (const [k, c] of Object.entries(isObj(raw.checks) ? raw.checks : {})) {
      if (okKey(k) && isObj(c) && time(c.t) > doc.resetAt) doc.checks[k] = { v: Boolean(c.v), t: time(c.t) };
    }
    for (const [k, c] of Object.entries(isObj(raw.custom) ? raw.custom : {})) {
      if (!okKey(k) || !isObj(c)) continue;
      if (c.del) {
        doc.custom[k] = { del: true, t: time(c.t) };
      } else if (typeof c.name === "string" && c.name.trim()) {
        doc.custom[k] = {
          name: c.name.trim().slice(0, 200),
          amount: typeof c.amount === "string" ? c.amount.trim().slice(0, 80) : "",
          checked: Boolean(c.checked),
          at: time(c.at),
          t: time(c.t)
        };
      }
    }
    return doc;
  }

  // Remis czasu rozstrzyga treść, żeby oba urządzenia doszły do tego samego wyniku.
  function newer(a, b) {
    if (!a) return b;
    if (!b) return a;
    if (a.t !== b.t) return a.t > b.t ? a : b;
    return stable(a) >= stable(b) ? a : b;
  }

  function merge(rawA, rawB) {
    const a = sanitize(rawA);
    const b = sanitize(rawB);
    const out = empty();
    out.sel = newer(a.sel, b.sel);
    out.day = newer(a.day, b.day);
    out.resetAt = Math.max(a.resetAt, b.resetAt);
    for (const k of new Set([...Object.keys(a.checks), ...Object.keys(b.checks)])) {
      const c = newer(a.checks[k], b.checks[k]);
      if (c.t > out.resetAt) out.checks[k] = c;
    }
    for (const k of new Set([...Object.keys(a.custom), ...Object.keys(b.custom)])) {
      out.custom[k] = newer(a.custom[k], b.custom[k]);
    }
    return out;
  }

  function prune(doc, now) {
    for (const [k, c] of Object.entries(doc.custom)) {
      if (c.del && c.t < now - TOMBSTONE_MS) delete doc.custom[k];
    }
    return doc;
  }

  function maxTime(doc) {
    return Math.max(doc.sel.t, doc.day.t, doc.resetAt,
      ...Object.values(doc.checks).map((c) => c.t), ...Object.values(doc.custom).map((c) => c.t));
  }

  const same = (a, b) => stable(a) === stable(b);
  root.KuchniaDoc = { empty, sanitize, merge, prune, maxTime, same };

  // ---------- Transport ----------
  const REPO = "HuskyyTrzadki/kuchnia-dane";
  const FILE = "stan.json";
  const API = `https://api.github.com/repos/${REPO}`;
  const KEY = "kuchnia_sync_token";
  const POLL_MS = 10000;

  const encode = (text) => {
    let bin = "";
    for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
    return btoa(bin);
  };
  const decode = (b64) =>
    new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

  class SyncError extends Error {
    constructor(kind, message) {
      super(message);
      this.kind = kind;
    }
  }

  function readToken() {
    try { return localStorage.getItem(KEY) || ""; } catch { return ""; }
  }

  // Przyjmuje sam kod albo cały link do połączenia.
  function parseCode(input) {
    const match = String(input || "").match(/(github_pat_[A-Za-z0-9_]+|gh[a-z]_[A-Za-z0-9]+)/);
    return match ? match[1] : "";
  }

  function create({ getDoc, applyDoc, onStatus }) {
    let token = readToken();
    let status = { kind: token ? "syncing" : "off", message: "" };
    let sha = null;
    let etag = null;
    let remote = null;
    let running = null;
    let again = false;
    let pushTimer = 0;
    let pollTimer = 0;
    let blockedUntil = 0;

    function setStatus(kind, message = "") {
      if (status.kind === kind && status.message === message) return;
      status = { kind, message };
      onStatus(status);
    }

    async function request(method, path, { body, headers, keepalive, auth = token } = {}) {
      let res;
      try {
        res = await fetch(API + path, {
          method,
          cache: "no-store",
          keepalive: Boolean(keepalive),
          signal: AbortSignal.timeout(15000),
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${auth}`,
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...headers
          },
          body: body ? JSON.stringify(body) : undefined
        });
      } catch {
        throw new SyncError("offline", "Brak połączenia. Zmiany są zapisane na tym urządzeniu.");
      }
      if (res.status === 401) throw new SyncError("auth", "Kod wygasł albo jest błędny. Połącz to urządzenie ponownie.");
      if (res.status === 429 || (res.status === 403 && (res.headers.get("retry-after") || res.headers.get("x-ratelimit-remaining") === "0"))) {
        blockedUntil = Date.now() + Math.max(60, Number(res.headers.get("retry-after")) || 0) * 1000;
        throw new SyncError("offline", "GitHub chwilowo ogranicza zapytania. Spróbuję ponownie za chwilę.");
      }
      if (res.status === 403) throw new SyncError("auth", "Ten kod nie ma prawa zapisu. Utwórz go z uprawnieniem „Contents: Read and write”.");
      if (res.status >= 500) throw new SyncError("offline", "GitHub nie odpowiada. Spróbuję ponownie za chwilę.");
      return res;
    }

    async function pull() {
      const res = await request("GET", `/contents/${FILE}`, { headers: etag ? { "If-None-Match": etag } : {} });
      if (res.status === 304) return;
      if (res.status === 404) {
        sha = null;
        etag = null;
        remote = null;
        return;
      }
      if (!res.ok) throw new SyncError("error", `Nie udało się odczytać danych (${res.status}).`);
      const json = await res.json();
      let parsed;
      try {
        parsed = JSON.parse(decode(json.content || ""));
      } catch {
        throw new SyncError("error", "Plik stan.json w repozytorium jest uszkodzony. Usuń go, a zostanie utworzony od nowa.");
      }
      sha = json.sha;
      etag = res.headers.get("etag");
      remote = root.KuchniaDoc.sanitize(parsed);
    }

    // Zwraca false przy konflikcie: ktoś zapisał w międzyczasie, trzeba pobrać i scalić.
    async function push(doc, keepalive) {
      const res = await request("PUT", `/contents/${FILE}`, {
        keepalive,
        body: { message: "Stan panelu", content: encode(JSON.stringify(doc)), ...(sha ? { sha } : {}) }
      });
      if (res.status === 409 || res.status === 422) {
        etag = null;
        return false;
      }
      if (res.status === 404) throw new SyncError("auth", "Ten kod nie ma dostępu do repozytorium kuchnia-dane.");
      if (!res.ok) throw new SyncError("error", `Nie udało się zapisać danych (${res.status}).`);
      sha = (await res.json()).content.sha;
      etag = null;
      remote = doc;
      return true;
    }

    function absorb() {
      if (!remote) return;
      const local = getDoc();
      const merged = merge(local, remote);
      if (!same(local, merged)) applyDoc(merged);
    }

    async function cycle(leaving) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        if (!(leaving && sha && attempt === 0)) await pull();
        absorb();
        const doc = prune(root.KuchniaDoc.sanitize(getDoc()), Date.now());
        if (remote && same(doc, remote)) return;
        setStatus("syncing");
        if (await push(doc, leaving)) return;
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1) + Math.random() * 250));
      }
      throw new SyncError("offline", "Drugie urządzenie właśnie zapisuje. Spróbuję ponownie za chwilę.");
    }

    function run({ leaving = false } = {}) {
      if (!token) return Promise.resolve();
      if (running) {
        again = true;
        return running;
      }
      if (Date.now() < blockedUntil) return Promise.resolve();
      clearTimeout(pushTimer);
      const usedToken = token;
      running = cycle(leaving)
        .then(() => { if (token === usedToken) setStatus("ok"); })
        .catch((err) => {
          if (token !== usedToken) return;
          setStatus(err.kind || "error", err.kind ? err.message : "Synchronizacja nie zadziałała. Spróbuj ponownie.");
        })
        .finally(() => {
          running = null;
          if (again) {
            again = false;
            changed();
          }
        });
      return running;
    }

    function changed() {
      if (!token || status.kind === "auth") return;
      setStatus("syncing");
      clearTimeout(pushTimer);
      pushTimer = setTimeout(run, 700);
    }

    function forget() {
      token = "";
      sha = etag = remote = null;
      clearTimeout(pushTimer);
      try { localStorage.removeItem(KEY); } catch { /* brak dostępu do pamięci */ }
    }

    async function connect(input) {
      const code = parseCode(input);
      if (!code) throw new SyncError("auth", "To nie wygląda na kod GitHub. Powinien zaczynać się od github_pat_.");
      const res = await request("GET", "", { auth: code });
      if (res.status === 404) throw new SyncError("auth", "Ten kod nie widzi repozytorium kuchnia-dane. Zaznacz je przy tworzeniu kodu.");
      if (!res.ok) throw new SyncError("error", `GitHub odpowiedział błędem ${res.status}.`);
      if (running) await running;
      forget();
      token = code;
      blockedUntil = 0;
      try { localStorage.setItem(KEY, code); } catch { /* zadziała do zamknięcia karty */ }
      setStatus("syncing");
      await run();
      if (status.kind === "auth") {
        const message = status.message;
        disconnect();
        throw new SyncError("auth", message);
      }
    }

    function disconnect() {
      forget();
      setStatus("off");
    }

    function start() {
      const visible = () => document.visibilityState === "visible";
      document.addEventListener("visibilitychange", () => {
        if (visible()) run();
        else if (status.kind === "syncing" && !running) run({ leaving: true });
      });
      window.addEventListener("online", () => run());
      window.addEventListener("focus", () => run());
      window.addEventListener("storage", (e) => {
        if (e.key !== KEY) return;
        token = readToken();
        sha = etag = remote = null;
        setStatus(token ? "syncing" : "off");
        run();
      });
      pollTimer = pollTimer || setInterval(() => {
        if (visible() && status.kind !== "auth") run();
      }, POLL_MS);
      run();
    }

    return {
      start, run, changed, connect, disconnect,
      get status() { return status; },
      get token() { return token; }
    };
  }

  root.KuchniaSync = {
    create,
    parseCode,
    repo: REPO,
    tokenUrl: "https://github.com/settings/personal-access-tokens/new?name=Zdrowie&description=Synchronizacja+panelu&target_name=HuskyyTrzadki&expires_in=366&contents=write"
  };
})(typeof window !== "undefined" ? window : globalThis);
