// Lidhja me Supabase: hyrja me email, familja dhe sinkronizimi i të dhënave.
(function () {
  const cfg = window.APP_CONFIG || {};
  const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !/YOUR-/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY));
  const sb = configured ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  const fail = (error) => { if (error) throw new Error(error.message || String(error)); };

  function makeDb(h) {
    const cache = {};          // col -> { id: data }
    const subs = {};           // col -> [fn]
    let loaded = false;
    const col = (c) => (cache[c] = cache[c] || {});
    const fire = (c) => (subs[c] || []).forEach((f) => f());
    const apply = (r) => { if (r.deleted) delete col(r.col)[r.id]; else col(r.col)[r.id] = r.data; };

    async function load() {
      const fresh = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("docs").select("col,id,data,deleted").eq("household_id", h).order("col").order("id").range(from, from + 999);
        fail(error);
        for (const r of data) if (!r.deleted) (fresh[r.col] = fresh[r.col] || {})[r.id] = r.data;
        if (data.length < 1000) break;
      }
      for (const c of Object.keys(cache)) delete cache[c];
      Object.assign(cache, fresh);
      loaded = true;
      new Set([...Object.keys(subs), ...Object.keys(cache)]).forEach(fire);
    }

    const channel = sb.channel("docs-" + h)
      .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "household_id=eq." + h }, (p) => {
        if (p.new && p.new.col) { apply(p.new); if (loaded) fire(p.new.col); }
      })
      .subscribe();
    const onVisible = () => { if (document.visibilityState === "visible") load().catch(() => {}); };
    document.addEventListener("visibilitychange", onVisible);

    async function write(c, id, data, deleted) {
      apply({ col: c, id, data, deleted });
      fire(c);
      const { error } = await sb.from("docs").upsert({ household_id: h, col: c, id, data: deleted ? {} : data, deleted, updated_at: new Date().toISOString() });
      if (error) { load().catch(() => {}); fail(error); }
    }
    const watch = (c, f) => { (subs[c] = subs[c] || []).push(f); if (loaded) f(); };
    const docRef = (c, id) => ({
      onSnapshot: (cb) => watch(c, () => cb({ exists: id in col(c), data: () => col(c)[id], metadata: { fromCache: false } })),
      set: (data) => write(c, id, data, false),
      delete: () => write(c, id, {}, true),
    });
    return {
      ready: load(),
      doc: (path) => { const [c, id] = path.split("/"); return docRef(c, id); },
      collection: (c) => ({
        onSnapshot: (cb) => watch(c, () => cb({ docs: Object.entries(col(c)).map(([id, d]) => ({ id, data: () => d })) })),
        doc: (id) => docRef(c, id),
      }),
      close: () => { sb.removeChannel(channel); document.removeEventListener("visibilitychange", onVisible); },
    };
  }

  window.Backend = {
    configured,
    async session() { const { data, error } = await sb.auth.getSession(); fail(error); return data.session; },
    // Thirret jashtë callback-ut të Supabase, që thirrjet e tjera të mos bllokohen.
    onAuth(fn) { sb.auth.onAuthStateChange((ev) => setTimeout(() => fn(ev), 0)); },
    async sendCode(email) { const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }); fail(error); },
    async verify(email, token) { const { error } = await sb.auth.verifyOtp({ email, token, type: "email" }); fail(error); },
    async signIn(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); fail(error); },
    async setPassword(password) { const { error } = await sb.auth.updateUser({ password }); fail(error); },
    async signOut() { const { error } = await sb.auth.signOut(); fail(error); },
    async household(uid) {
      const { data: m, error } = await sb.from("members").select("household_id").eq("user_id", uid).maybeSingle(); fail(error);
      if (!m) return null;
      const { data: hh, error: e2 } = await sb.from("households").select("id,invite_code").eq("id", m.household_id).single(); fail(e2);
      return hh;
    },
    async create(me, partner) { const { error } = await sb.rpc("create_household", { p_me: me, p_partner: partner }); fail(error); },
    async join(code) { const { error } = await sb.rpc("join_household", { p_code: code }); fail(error); },
    db: makeDb,
  };
})();
