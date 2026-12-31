/* Offline mode.
   Sits between the pages and Supabase: keeps a copy of the signed in user's data on this
   device, answers reads from it with no connection, and holds logged days until they can be sent.
   Only daily_entries can be changed offline. Everything else needs a connection. */
(function () {
  const AUTH_KEY = 'sb-zfdxwqwzhzgcdorppcsi-auth-token';
  const TABLES = ['activities', 'daily_entries', 'user_settings'];
  const net = window.fetch.bind(window);
  let client = null, api = null, apiKey = null, flushing = null, refreshedAt = 0, bar = null;

  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } };
  const session = () => { const s = read(AUTH_KEY, null); return s && s.user ? s : null; };
  const uid = () => session()?.user.id || null;
  const copyKey = id => 'cease_offline_' + id;
  const queueKey = id => 'cease_queue_' + id;
  const queue = () => (uid() ? read(queueKey(uid()), {}) : {});
  const pending = () => Object.keys(queue()).length;
  const online = () => navigator.onLine;

  /* ── The local copy ── */
  const copy = () => (uid() ? read(copyKey(uid()), null) : null);
  const saveCopy = data => { if (uid()) write(copyKey(uid()), data); };

  // What the server last told us, with any unsent days laid over it
  function withPending(data) {
    const days = data.daily_entries || [];
    Object.values(queue()).forEach(({ row }) => putDay(days, row));
    data.daily_entries = days;
    return data;
  }
  function putDay(days, row) {
    const i = days.findIndex(d => d.entry_date === row.entry_date);
    if (i >= 0) days[i] = { ...days[i], ...row };
    else days.push({ id: 'offline-' + row.entry_date, ...row });
  }

  async function headers(extra) {
    let token = session()?.access_token;
    if (client) { try { token = (await client.auth.getSession()).data.session?.access_token || token; } catch (e) {} }
    return { apikey: apiKey, Authorization: 'Bearer ' + token, ...extra };
  }

  async function fetchAll(table, id) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const res = await net(`${api}/rest/v1/${table}?select=*&user_id=eq.${id}&order=${table === 'daily_entries' ? 'entry_date' : 'user_id'}.asc&offset=${from}&limit=1000`, { headers: await headers() });
      if (!res.ok) throw new Error('copy failed');
      const page = await res.json();
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }

  async function refresh(force) {
    const id = uid();
    if (!id || !api || !online() || (!force && Date.now() - refreshedAt < 30000)) return;
    refreshedAt = Date.now();
    try {
      const [activities, daily_entries, user_settings] = await Promise.all(TABLES.map(t => fetchAll(t, id)));
      if (id === uid()) saveCopy(withPending({ activities, daily_entries, user_settings }));
    } catch (e) { refreshedAt = 0; }
  }

  /* ── Answering a read from the copy ── */
  function matches(row, column, expression) {
    const dot = expression.indexOf('.'), op = expression.slice(0, dot), value = expression.slice(dot + 1);
    const actual = String(row[column]);
    if (op === 'eq') return actual === value;
    if (op === 'neq') return actual !== value;
    if (op === 'gte') return actual >= value;
    if (op === 'lte') return actual <= value;
    if (op === 'gt') return actual > value;
    if (op === 'lt') return actual < value;
    if (op === 'in') return value.replace(/^\(|\)$/g, '').split(',').map(v => v.replace(/^"|"$/g, '')).includes(actual);
    return true;
  }

  function answer(table, url, method, accept) {
    const data = copy();
    if (!data) return null;
    let rows = (data[table] || []).slice(), limit = null, offset = 0, order = null, columns = null;
    url.searchParams.forEach((value, name) => {
      if (name === 'select') columns = value === '*' ? null : value.split(',').map(c => c.trim());
      else if (name === 'order') order = value;
      else if (name === 'limit') limit = Number(value);
      else if (name === 'offset') offset = Number(value);
      else if (name !== 'on_conflict' && name !== 'columns') rows = rows.filter(r => matches(r, name, value));
    });
    if (order) {
      const [column, direction] = order.split(',')[0].split('.');
      rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (direction === 'desc' ? -1 : 1));
    }
    const total = rows.length;
    rows = rows.slice(offset, limit === null ? undefined : offset + limit);
    if (columns) rows = rows.map(r => Object.fromEntries(columns.map(c => [c, r[c] ?? null])));
    return reply(rows, method, accept, 200, total);
  }

  function reply(rows, method, accept, status, total) {
    const head = { 'content-type': 'application/json', 'content-range': `0-${Math.max(0, rows.length - 1)}/${total ?? rows.length}` };
    if (method === 'HEAD') return new Response(null, { status, headers: head });
    if (accept.includes('vnd.pgrst.object')) {
      if (rows.length !== 1) return new Response(JSON.stringify({ code: 'PGRST116', details: 'Results contain ' + rows.length + ' rows', message: 'Not one row' }), { status: 406, headers: head });
      return new Response(JSON.stringify(rows[0]), { status, headers: head });
    }
    return new Response(JSON.stringify(rows), { status, headers: head });
  }

  /* ── Holding days logged with no connection ── */
  function hold(body) {
    const id = uid(), data = copy() || { activities: [], daily_entries: [], user_settings: [] };
    const held = queue(), saved = [];
    [].concat(body).forEach(row => {
      const before = data.daily_entries.find(d => d.entry_date === row.entry_date) || null;
      const earlier = held[row.entry_date];
      held[row.entry_date] = {
        row: { ...(earlier ? earlier.row : {}), ...row },
        base: earlier ? earlier.base : before,       // what the day looked like before going offline
        stamp: Date.now() + Math.random(),
      };
      putDay(data.daily_entries, row);
      saved.push(data.daily_entries.find(d => d.entry_date === row.entry_date));
    });
    if (!write(queueKey(id), held)) throw new TypeError('No room to save on this device');
    saveCopy(data);
    showStatus();
    return saved;
  }

  // Keep what changed here, and keep what changed elsewhere in everything else
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  function merge(base, mine, theirs) {
    if (!theirs) return mine;
    const out = { ...mine };
    if ('activity_hours' in mine) {
      const was = base?.activity_hours || {}, now = mine.activity_hours || {}, server = theirs.activity_hours || {};
      const hours = { ...server };
      new Set([...Object.keys(was), ...Object.keys(now)]).forEach(key => {
        if ((parseFloat(was[key]) || 0) === (parseFloat(now[key]) || 0)) return;   // 0 and not logged are the same
        if (now[key] === undefined) delete hours[key]; else hours[key] = now[key];
      });
      out.activity_hours = hours;
      out.total_hrs = Math.round(Object.values(hours).reduce((s, v) => s + (parseFloat(v) || 0), 0) * 10) / 10;
    }
    ['notes', 'sleep_hrs'].forEach(field => { if (field in mine && same(base?.[field], mine[field])) out[field] = theirs[field]; });
    return out;
  }

  async function send() {
    const id = uid();
    if (!id || !api || !online()) return false;
    let refused = 0;
    for (const date of Object.keys(queue())) {
      const item = queue()[date];
      if (!item || id !== uid()) continue;
      const found = await net(`${api}/rest/v1/daily_entries?select=*&user_id=eq.${id}&entry_date=eq.${date}`, { headers: await headers() });
      if (!found.ok) return false;
      const row = merge(item.base, item.row, (await found.json())[0]);
      const res = await net(`${api}/rest/v1/daily_entries?on_conflict=user_id,entry_date`, {
        method: 'POST',
        headers: await headers({ 'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(row),
      });
      if (!res.ok) { refused++; continue; }
      const held = queue();
      if (held[date] && held[date].stamp === item.stamp) { delete held[date]; write(queueKey(id), held); }
    }
    return refused === 0;
  }

  // One sender at a time, across tabs where the browser can manage it
  function flush() {
    if (!pending() || !online()) return Promise.resolve(!pending());
    if (flushing) return flushing;
    const run = () => send().catch(() => false);
    flushing = (navigator.locks ? navigator.locks.request('cease-offline-send', run) : run()).then(ok => {
      flushing = null;
      if (!pending()) { showStatus('Offline changes sent.'); refresh(true); }
      else showStatus();
      return ok;
    });
    return flushing;
  }

  /* ── The fetch handed to Supabase ── */
  const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));
  function patient(promise) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new TypeError('Timed out')), 8000);
      promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
  }

  async function offlineFetch(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input));
    const table = url.pathname.startsWith('/rest/v1/') ? url.pathname.slice(9) : null;
    if (!TABLES.includes(table)) return online() ? net(input, init) : unreachable();

    api = url.origin;
    const given = new Headers(init.headers || {});
    apiKey = given.get('apikey') || apiKey;
    const method = (init.method || 'GET').toUpperCase(), accept = given.get('accept') || '';

    if (method === 'GET' || method === 'HEAD') {
      if (online()) {
        if (pending()) await flush();
        if (!pending()) {
          try {
            const res = await (copy() ? patient(net(input, init)) : net(input, init));
            refresh();
            return res;
          } catch (e) { if (e.name === 'AbortError') throw e; }
        }
      }
      return answer(table, url, method, accept) || unreachable();
    }

    const canHold = table === 'daily_entries' && method === 'POST' && uid();
    if (online() && !(canHold && pending())) {
      try {
        const res = await net(input, init);
        if (res.ok) refresh(true);
        return res;
      } catch (e) { if (!canHold || e.name === 'AbortError') throw e; }
    }
    if (!canHold) return unreachable();
    const saved = hold(JSON.parse(init.body));
    if (online()) flush();
    return reply(saved, method, accept, 201);
  }

  /* ── Sign in state with no connection ── */
  function attach(supabaseClient) {
    client = supabaseClient;
    const auth = client.auth;
    const getSession = auth.getSession?.bind(auth), signOut = auth.signOut?.bind(auth);
    if (getSession) auth.getSession = async (...args) => {
      const stored = session();
      if (!online() && stored) return { data: { session: stored }, error: null };
      const result = await getSession(...args);
      if (!result.data?.session && stored && /fetch|network|timed out/i.test(result.error?.message || '')) return { data: { session: stored }, error: null };
      return result;
    };
    if (signOut) auth.signOut = async (...args) => {
      const id = uid();
      if (!online() && !window.confirm('You are offline and cannot sign back in until you have a connection. Sign out anyway?')) {
        return { error: new Error('Sign out cancelled') };
      }
      await flush();
      // Supabase keeps the sign in when it cannot reach the server, so forget it here
      if (!online()) localStorage.removeItem(AUTH_KEY);
      const result = online() ? await signOut(...args) : { error: null };
      if (!result?.error && id) localStorage.removeItem(copyKey(id));   // unsent days stay for the next sign in
      return result;
    };
    const start = () => { showStatus(); flush().then(() => refresh()); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }

  /* ── Telling the person what is happening ── */
  let hideTimer;
  function showStatus(done) {
    if (!document.body) return;
    const count = pending();
    const text = !online() ? 'Offline. ' + (count ? `${count} day${count === 1 ? '' : 's'} saved on this device.` : 'Changes are saved on this device.')
      : count ? `${count} day${count === 1 ? '' : 's'} waiting to be sent.` : done || '';
    clearTimeout(hideTimer);
    if (!text) { if (bar) bar.hidden = true; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'offlineBar';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:74px;z-index:350;max-width:calc(100% - 24px);padding:7px 14px;border-radius:999px;background:#1a1a1a;color:#fff;border:1px solid #f5a742;font:12px/1.4 sans-serif;text-align:center;pointer-events:none;';
      document.body.appendChild(bar);
    }
    bar.textContent = text;
    bar.hidden = false;
    if (online() && !count) hideTimer = setTimeout(() => { bar.hidden = true; }, 3000);
  }

  window.addEventListener('online', () => { showStatus(); flush().then(() => refresh(true)); });
  window.addEventListener('offline', () => showStatus());

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  window.ddOffline = { fetch: offlineFetch, attach, flush, pending };
})();
