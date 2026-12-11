// Logjika e aplikacionit, e kopjuar nga public/index.html (monthSplits, balance, salState, golat).
// Nëse ndryshon rregulli i ndarjes në aplikacion, ndryshoje edhe këtu.
// deno-lint-ignore-file no-explicit-any

export type Doc = Record<string, any>;
export interface State {
  config: Doc;
  incomes: Doc[];
  moves: Doc[];
  goals: Doc[];
  checkins: Doc[];
}

export const KINDS: Record<string, string> = { rroge: "Rrogë", bonus: "Bonus", divident: "Dividend", tjeter: "E ardhur tjetër" };
export const DEFCATS = ["Ushqim", "Transport", "Shtëpi", "Fatura", "Shëndet", "Veshje", "Argëtim", "Udhëtime", "Investime", "Dhurata", "Tjetër"];
export const MNP = ["Jan", "Shk", "Mar", "Pri", "Maj", "Qer", "Kor", "Gus", "Sht", "Tet", "Nën", "Dhj"];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Data e sotme në Tiranë, YYYY-MM-DD. */
export function todayTirane(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Tirane", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
const parse = (d: string) => new Date(d + "T00:00:00Z");
const addDays = (d: string, n: number) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function weekStart(today: string): string { const k = (parse(today).getUTCDay() + 6) % 7; return addDays(today, -k); }
const lastDay = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
const monthsBetween = (a: string, b: string) => Math.max(0, (parse(b).getTime() - parse(a).getTime()) / (864e5 * 30.44));

export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export class Model {
  s: State;
  today: string;
  constructor(s: State, today: string) { this.s = s; this.today = today; }

  people(): Doc[] { return this.s.config?.people || []; }
  accounts(): Doc[] { return this.s.config?.accounts || []; }
  fixed(): Doc[] { return this.s.config?.fixed || []; }
  cats(): string[] { return this.s.config?.cats?.length ? this.s.config.cats : DEFCATS; }
  allAcc() { return [...this.fixed().map((f) => ({ id: "fx_" + f.id, name: f.name, fixed: true, shared: true })), ...this.accounts()]; }
  accName(id: string) { return this.allAcc().find((a) => a.id === id)?.name || "(llogari e fshirë)"; }
  pName(id: string) { return id === "shared" ? "Të përbashkët" : (this.people().find((p) => p.id === id)?.name || id); }
  owners(o: string) { return o === "shared" ? this.people().map((p) => p.id) : [o]; }
  isShared(acc: string) { if (String(acc).startsWith("fx_")) return true; return !!this.accounts().find((a) => a.id === acc)?.shared; }
  isSal(i: Doc) { return !i.kind || i.kind === "rroge"; }
  /** Si mvWho te aplikacioni: shpenzimi nga një llogari e përbashkët ose fikse nuk i takon një personi. */
  mvWho(m: Doc): string { return this.isShared(m.account) ? "shared" : m.person; }
  /** Si catOf te aplikacioni: pagesa e një fiksi merr kategorinë e fiksit, përndryshe "Fikse". */
  catOf(m: Doc): string | null { return m.cat || (String(m.account).startsWith("fx_") ? (this.fixed().find((f) => "fx_" + f.id === m.account)?.cat || "Fikse") : null); }
  inMonth(ym: string, skip?: string) { return this.s.incomes.filter((i) => String(i.date).slice(0, 7) === ym && i.id !== skip); }

  fixedShare(f: Doc, pid: string) {
    const pp = this.people();
    if (f.mode === "half") return f.amount / pp.length;
    if (f.mode === pid) return f.amount;
    if (f.mode !== "prop") return 0;
    const tot = pp.reduce((s, p) => s + (+p.income || 0), 0);
    const me = pp.find((p) => p.id === pid);
    return tot ? f.amount * (me?.income || 0) / tot : 0;
  }

  monthSplits(list: Doc[]) {
    const pp = this.people(); const act: Record<string, number> = {}, basis: Record<string, number> = {};
    pp.forEach((p) => { act[p.id] = list.filter((i) => i.person === p.id && this.isSal(i)).reduce((s, i) => s + i.amount, 0); basis[p.id] = Math.max(act[p.id], +p.income || 0); });
    const tot = pp.reduce((s, p) => s + basis[p.id], 0);
    const share = (f: Doc, pid: string) => f.mode === "half" ? f.amount / pp.length : f.mode === pid ? f.amount : f.mode === "prop" && tot ? f.amount * basis[pid] / tot : 0;
    const splits: Record<string, Record<string, number>> = {}; const acc = this.accounts();
    for (const p of pp) {
      const due: Record<string, number> = {}; this.fixed().forEach((f) => due[f.id] = Math.round(share(f, p.id)));
      for (const i of list.filter((x) => x.person === p.id).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id))) {
        const out: Record<string, number> = {}; let left = i.amount;
        if (!this.isSal(i) && i.to && acc.some((a) => a.id === i.to)) { out[i.to] = i.amount; splits[i.id] = out; continue; }
        if (this.isSal(i)) for (const f of this.fixed()) { const v = Math.max(0, Math.min(left, due[f.id])); if (v) { out["fx_" + f.id] = v; left -= v; due[f.id] -= v; } }
        let used = 0; acc.forEach((a, k) => { const v = k === acc.length - 1 ? left - used : Math.round(left * a.pct / 100); out[a.id] = v; used += v; }); splits[i.id] = out;
      }
    }
    return { splits };
  }

  /** Si saveIncome në aplikacion: kthen dokumentet e të ardhurave që duhen shkruar. */
  planIncome(rec: Doc): Doc[] {
    const ym = rec.date.slice(0, 7), list = [...this.inMonth(ym, rec.id), rec];
    const { splits } = this.monthSplits(list);
    const out: Doc[] = [{ ...rec, split: splits[rec.id] }];
    for (const i of list) {
      if (i.id === rec.id) continue;
      if (JSON.stringify(i.split) !== JSON.stringify(splits[i.id])) out.push({ ...i, split: splits[i.id] });
    }
    return out;
  }
  /** Pas fshirjes së një të ardhure: rindan të tjerat e muajit. */
  planResplit(ym: string, skip: string): Doc[] {
    const list = this.inMonth(ym, skip); const { splits } = this.monthSplits(list);
    return list.filter((i) => JSON.stringify(i.split) !== JSON.stringify(splits[i.id])).map((i) => ({ ...i, split: splits[i.id] }));
  }

  opening(acc: string, ownerList?: string[]) {
    const a = this.accounts().find((x) => x.id === acc); if (!a) return 0;
    if (a.shared) return +a.open || 0;
    return (ownerList || this.people().map((p) => p.id)).reduce((s, p) => s + (+(a.openBy || {})[p] || 0), 0);
  }
  balance(acc: string, ownerList: string[], from?: string) {
    let t = 0; if (this.isShared(acc)) ownerList = this.people().map((p) => p.id);
    if (!from) t += this.opening(acc, ownerList);
    for (const i of this.s.incomes) { if (!ownerList.includes(i.person)) continue; if (from && i.date < from) continue; t += (i.split?.[acc] || 0); }
    for (const m of this.s.moves) { if (m.account !== acc || !ownerList.includes(m.person)) continue; if (from && m.date < from) continue; t -= m.amount; }
    return t;
  }
  freeOf(p: Doc) { return Math.max(0, p.income - this.fixed().reduce((s, f) => s + this.fixedShare(f, p.id), 0)); }
  monthlyInto(acc: string, ownerList: string[]) {
    const a = this.accounts().find((x) => x.id === acc); if (!a) return 0;
    if (a.shared) ownerList = this.people().map((p) => p.id);
    return this.people().filter((p) => ownerList.includes(p.id)).reduce((s, p) => s + this.freeOf(p) * a.pct / 100, 0);
  }

  fxPaid(f: Doc, ym: string) { return this.s.moves.filter((m) => m.account === "fx_" + f.id && String(m.date).slice(0, 7) === ym); }

  salState(p: Doc, ym?: string) {
    ym = ym || this.today.slice(0, 7);
    const got = this.s.incomes.filter((i) => i.person === p.id && this.isSal(i) && String(i.date).slice(0, 7) === ym).reduce((t, i) => t + i.amount, 0);
    const exp = +p.income || 0, left = Math.max(0, exp - got);
    const day = Math.min(+p.payDay || 0, lastDay(ym)), due = day ? ym + "-" + String(day).padStart(2, "0") : "";
    const st = !exp ? "none" : left <= 0 ? "done" : got > 0 ? "part" : !day ? "open" : this.today < due ? "wait" : this.today === due ? "today" : "late";
    return { got, exp, left, day, due, st };
  }

  // ---------- pamjet për Claude ----------
  accountsView() {
    const pp = this.people(), all = pp.map((p) => p.id);
    const rows: Doc[] = this.fixed().map((f) => ({ id: "fx_" + f.id, name: f.name, type: "fikse", balance: Math.round(this.balance("fx_" + f.id, all)) }));
    for (const a of this.accounts()) {
      if (a.shared) rows.push({ id: a.id, name: a.name, type: "e përbashkët", pct: a.pct, bank: a.bank, balance: Math.round(this.balance(a.id, all)) });
      else rows.push({ id: a.id, name: a.name, type: "personale", pct: a.pct, bank: a.bank, balance_by_person: Object.fromEntries(pp.map((p) => [p.name, Math.round(this.balance(a.id, [p.id]))])) });
    }
    return rows;
  }

  salariesView(ym?: string) {
    return this.people().filter((p) => +p.income > 0).map((p) => {
      const s = this.salState(p, ym);
      const txt: Record<string, string> = { done: "e marrë e plotë", part: `marrë ${s.got}, mbeten ${s.left}`, wait: `pritet më ${s.due}`, today: "pritet sot", late: `duhej më ${s.due}, ende pa konfirmuar`, open: "pa ditë fikse rroge", none: "" };
      return { person: p.name, person_id: p.id, expected: s.exp, received: s.got, remaining: s.left, pay_day: s.day || null, status: s.st, note: txt[s.st] };
    });
  }

  fixedView(ym?: string) {
    ym = ym || this.today.slice(0, 7);
    return this.fixed().map((f) => {
      const ms = this.fxPaid(f, ym!); const paid = ms.reduce((t, m) => t + m.amount, 0);
      return { id: f.id, name: f.name, amount: f.amount, split_mode: f.mode, paid, remaining: Math.max(0, f.amount - paid), done: paid >= f.amount && paid > 0, payments: ms.map((m) => ({ date: m.date, amount: m.amount, by: this.pName(m.person) })) };
    });
  }

  goalView(g: Doc) {
    const own = this.owners(g.owner); const base = { id: g.id, title: g.title, owner: this.pName(g.owner), kind: g.kind === "money" ? "financiar" : "zakon", start: g.start, deadline: g.deadline || null, steps: (g.tasks || []).map((t: Doc) => ({ id: t.id, text: t.text, done: !!t.done })) };
    if (g.kind === "money") {
      const op0 = this.opening(g.account, own); const cur = this.balance(g.account, own, g.start) + op0; const rem = Math.max(0, g.target - cur);
      const perM = g.monthly || this.monthlyInto(g.account, own);
      let status = "pa afat", need: number | null = null, projected: number | null = null;
      if (cur >= g.target) status = "u arrit";
      else if (g.deadline) { const left = monthsBetween(this.today, g.deadline); projected = cur + perM * left; need = left > 0 ? rem / left : rem; status = projected >= g.target ? "në rrugë" : "pas planit"; }
      return { ...base, account: this.accName(g.account), target: g.target, current: Math.round(cur), pct: Math.round(cur / g.target * 100), remaining: Math.round(rem), monthly_pace: Math.round(perM), needed_per_month: need == null ? null : Math.round(need), projected_at_deadline: projected == null ? null : Math.round(projected), status };
    }
    const ws = weekStart(this.today); const st = g.start || this.today;
    const doneAll = this.s.checkins.filter((c) => c.goal === g.id && own.includes(c.person) && c.date >= st && (!g.deadline || c.date <= g.deadline)).length;
    const week = Object.fromEntries(own.map((pid) => [this.pName(pid), {
      done_this_week: this.s.checkins.filter((c) => c.goal === g.id && c.person === pid && c.date >= ws).length,
      done_today: this.s.checkins.some((c) => c.goal === g.id && c.person === pid && c.date === this.today),
    }]));
    let status = "pa afat", target: number | null = null;
    if (g.deadline) {
      const wk = (a: string, b: string) => Math.max(0, (parse(b).getTime() - parse(a).getTime()) / (864e5 * 7));
      const tw = wk(st, g.deadline), ew = Math.min(tw, wk(st, this.today));
      target = Math.round(g.perWeek * tw * own.length); status = doneAll - g.perWeek * ew * own.length >= 0 ? "në rrugë" : "pas planit";
    }
    return { ...base, per_week: g.perWeek, per_week_note: g.owner === "shared" ? "secili" : undefined, sessions_total: doneAll, sessions_target: target, this_week: week, status };
  }

  missingToday(pid?: string) {
    const out: string[] = []; const ws = weekStart(this.today); const ym = this.today.slice(0, 7);
    const dow = (parse(this.today).getUTCDay() + 6) % 7, dLeft = 7 - dow, dom = +this.today.slice(8);
    for (const p of this.people()) {
      if (pid && p.id !== pid) continue;
      for (const g of this.s.goals.filter((g) => g.kind === "habit" && this.owners(g.owner).includes(p.id))) {
        const on = this.s.checkins.some((c) => c.goal === g.id && c.person === p.id && c.date === this.today);
        const wk = this.s.checkins.filter((c) => c.goal === g.id && c.person === p.id && c.date >= ws).length;
        if (!on) out.push(`${p.name}: "${g.title}" nuk është shënuar sot (${wk}/${g.perWeek} këtë javë, mbeten ${dLeft} ditë).`);
      }
    }
    for (const p of this.people()) {
      const q = this.salState(p);
      if (q.st === "today" || q.st === "late" || q.st === "part" || (q.st === "open" && dom >= 3)) out.push(`Rroga e ${p.name}: ${q.st === "part" ? "mbeten " + q.left + " Lek" : q.st === "today" ? "pritet sot, " + q.exp + " Lek" : q.st === "late" ? "duhej më " + q.due + ", " + q.exp + " Lek" : "nuk është futur ende"}.`);
    }
    if (dom >= 5) for (const f of this.fixed()) { const paid = this.fxPaid(f, ym).reduce((t, m) => t + m.amount, 0); if (paid < f.amount) out.push(`Fiksi "${f.name}" nuk është paguar plotësisht këtë muaj (paguar ${paid} nga ${f.amount} Lek).`); }
    return out;
  }

  monthView(ym: string) {
    const pp = this.people(); const inc = this.s.incomes.filter((i) => String(i.date).slice(0, 7) === ym), mv = this.s.moves.filter((m) => String(m.date).slice(0, 7) === ym);
    const catOf = (m: Doc) => this.catOf(m) || "Pa kategori";
    const byCat = (list: Doc[]) => { const o: Record<string, number> = {}; for (const m of list) o[catOf(m)] = (o[catOf(m)] || 0) + m.amount; return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };
    const income = inc.reduce((s, i) => s + i.amount, 0), out = mv.reduce((s, m) => s + m.amount, 0);
    return {
      month: ym, income_total: income, expenses_total: out, left: income - out,
      income_by_person: Object.fromEntries(pp.map((p) => [p.name, inc.filter((i) => i.person === p.id).reduce((s, i) => s + i.amount, 0)])),
      expenses_by_category: byCat(mv),
      // Vetëm llogaritë personale i takojnë një personi; të përbashkëtat dhe fikset dalin veç.
      expenses_by_category_per_person: Object.fromEntries([...pp.map((p) => [p.name, byCat(mv.filter((m) => this.mvWho(m) === p.id))]), ["Të përbashkëta", byCat(mv.filter((m) => this.mvWho(m) === "shared"))]]),
      spent_by_person: Object.fromEntries([...pp.map((p) => [p.name, mv.filter((m) => this.mvWho(m) === p.id).reduce((s, m) => s + m.amount, 0)]), ["Të përbashkëta", mv.filter((m) => this.mvWho(m) === "shared").reduce((s, m) => s + m.amount, 0)]]),
      by_account: this.allAcc().map((a) => { const i = inc.reduce((s, x) => s + (x.split?.[a.id] || 0), 0), o = mv.filter((m) => m.account === a.id).reduce((s, m) => s + m.amount, 0); return { account: a.name, in: i, out: o, net: i - o }; }),
    };
  }

  incomeView(i: Doc) { return { id: i.id, type: "income", date: i.date, person: this.pName(i.person), amount: i.amount, kind: KINDS[i.kind || "rroge"], note: i.note || "", split: Object.fromEntries(Object.entries(i.split || {}).map(([k, v]) => [this.accName(k), v])) }; }
  moveView(m: Doc) { const sh = this.mvWho(m) === "shared"; return { id: m.id, type: "expense", date: m.date, person: sh ? "Të përbashkët" : this.pName(m.person), recorded_by: sh ? this.pName(m.person) : undefined, amount: m.amount, account: this.accName(m.account), category: this.catOf(m), note: m.note || "" }; }

  // ---------- gjetja e emrave ----------
  findPerson(q: string | undefined, me?: string): Doc {
    const pp = this.people();
    if (!q) { const p = pp.find((x) => x.id === me); if (p) return p; throw new Error("Nuk e di kush je në aplikacion. Thuaj emrin e personit (" + pp.map((p) => p.name).join(" ose ") + ")."); }
    const n = norm(q);
    if (["une", "unë", "me", "i", "mua"].includes(n) && me) return this.findPerson(undefined, me);
    const p = pp.find((x) => x.id === q) || pp.find((x) => norm(x.name) === n) || pp.find((x) => { const fn = norm(x.name).split(" ")[0]; return norm(x.name).startsWith(n) || n.startsWith(fn) || (n.length >= 4 && fn.slice(0, 4) === n.slice(0, 4)); });
    if (!p) throw new Error(`Nuk gjeta personin "${q}". Njerëzit janë: ${pp.map((p) => p.name).join(", ")}.`);
    return p;
  }
  findAccount(q: string, withFixed = true): Doc {
    const list = withFixed ? this.allAcc() : this.accounts(); const n = norm(q);
    const a = list.find((x) => x.id === q) || list.find((x) => norm(x.name) === n) || list.find((x) => norm(x.name).includes(n) || n.includes(norm(x.name)));
    if (!a) throw new Error(`Nuk gjeta llogarinë "${q}". Llogaritë janë: ${list.map((a) => a.name + " (" + a.id + ")").join(", ")}.`);
    return a;
  }
  findFixed(q: string): Doc {
    const n = norm(q); const id = String(q).replace(/^fx_/, "");
    const f = this.fixed().find((x) => x.id === id) || this.fixed().find((x) => norm(x.name) === n) || this.fixed().find((x) => norm(x.name).includes(n) || n.includes(norm(x.name)));
    if (!f) throw new Error(`Nuk gjeta fiksin "${q}". Fikset janë: ${this.fixed().map((f) => f.name).join(", ") || "asnjë"}.`);
    return f;
  }
  findGoal(q: string, kind?: string): Doc {
    const list = this.s.goals.filter((g) => !kind || g.kind === kind); const n = norm(q);
    const g = list.find((x) => x.id === q) || list.find((x) => norm(x.title) === n) || list.find((x) => norm(x.title).includes(n) || n.includes(norm(x.title)));
    if (!g) throw new Error(`Nuk gjeta golin "${q}". Golat janë: ${list.map((g) => g.title).join(", ") || "asnjë"}.`);
    return g;
  }
  findCat(q?: string): { cat?: string; isNew: boolean } {
    if (!q || !String(q).trim()) return { isNew: false };
    const c = String(q).trim().slice(0, 30); const ex = this.cats().find((x) => norm(x) === norm(c));
    return ex ? { cat: ex, isNew: false } : { cat: c, isNew: true };
  }
}
