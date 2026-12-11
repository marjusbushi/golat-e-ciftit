// Udhëzuesi i fillimit: të njëjtat 8 hapa si faqja e ndihmës në aplikacion,
// me gjendjen e secilit hap sipas të dhënave të familjes.
import { type Doc, type Model } from "./logic.ts";

const APP = "https://golat-e-ciftit.pages.dev";
type Step = { step: number; title: string; why: string; status: "gati" | "pjesërisht" | "mungon"; found: string; missing: string[]; where: string; say_to_claude?: string[]; example?: string };

export function setupGuide(m: Model, tasks: Doc[], me?: string) {
  const pp = m.people(), acc = m.accounts(), fx = m.fixed(), goals = m.s.goals;
  const st = (missing: string[], any: boolean): Step["status"] => !missing.length ? "gati" : any ? "pjesërisht" : "mungon";
  const first = (p: Doc) => String(p.name).split(" ")[0];
  const steps: Step[] = [];

  // 1. Familja
  let miss = pp.filter((p) => !p.uid).map((p) => `${first(p)} nuk ka hyrë ende dhe nuk ka zgjedhur kush është.`);
  if (pp.length < 2) miss.push("Duhen dy persona te Rregullat > Familja.");
  steps.push({ step: 1, title: "Familja", why: "Çdo e ardhur, shpenzim dhe zakon lidhet me një person. Pa këtë, shifrat për secilin dalin gabim.", status: st(miss, pp.some((p) => p.uid)), found: pp.map((p) => `${p.name}${p.uid ? " (i lidhur)" : " (pa hyrje)"}`).join(", ") || "asnjë person", missing: miss, where: `${APP} > hyr me email > "Kush je ti?". Personi i dytë hyn me kodin e ftesës.` });

  // 2. Rrogat
  miss = [...pp.filter((p) => !(+p.income > 0)).map((p) => `${first(p)} nuk ka rrogë mujore.`), ...pp.filter((p) => !p.payDay).map((p) => `${first(p)} nuk ka ditë rroge.`)];
  if (!pp.length) miss.push("Nuk ka asnjë person me rrogë.");
  steps.push({ step: 2, title: "Rrogat", why: "Rroga e deklaruar vendos sa paguan secili nga shpenzimet fikse dhe çfarë pret aplikacioni çdo muaj. Dita e rrogës bën që të kujtohesh në kohë.", status: st(miss, pp.some((p) => +p.income > 0)), found: pp.map((p) => `${first(p)}: ${+p.income || 0} Lek${p.payDay ? ", dita " + p.payDay : ""}`).join("; "), missing: miss, where: "Aplikacioni > Rregullat > Familja.", example: "Personi i parë 120,000 Lek më datë 5; personi i dytë 90,000 Lek më datë 10." });

  // 3. Fikset
  miss = fx.length ? [] : ["Nuk ka asnjë shpenzim fiks (qera, parkim, fatura)."];
  steps.push({ step: 3, title: "Shpenzimet fikse", why: "Fikset hiqen të parat nga rroga, para çdo ndarjeje. Kështu qeraja është gjithmonë e mbuluar dhe pjesa tjetër ndahet me përqindje.", status: st(miss, fx.length > 0), found: fx.map((f) => `${f.name} ${f.amount} Lek (${f.mode === "prop" ? "sipas të ardhurave" : f.mode === "half" ? "përgjysmë" : "vetëm " + m.pName(f.mode)})`).join("; ") || "asnjë", missing: miss, where: "Aplikacioni > Rregullat > Fikset.", example: "Qera 60,000 Lek, ndarë sipas të ardhurave: kush fiton më shumë paguan më shumë." });

  // 4. Llogaritë
  const sum = acc.reduce((t, a) => t + (+a.pct || 0), 0);
  miss = []; if (!acc.length) miss.push("Nuk ka asnjë llogari."); else if (Math.abs(sum - 100) > 0.01) miss.push(`Përqindjet bëjnë ${sum}%, duhet 100%.`);
  if (acc.length && !acc.some((a) => +a.open || Object.values(a.openBy || {}).some((v) => +(v as number)))) miss.push("Asnjë llogari nuk ka gjendje hapëse. Nëse keni para të kursyera tani, shkruajini që totalet të jenë të vërteta.");
  steps.push({ step: 4, title: "Llogaritë dhe përqindjet", why: "Pas fikseve, çdo Lek shkon në një llogari sipas përqindjes: kursime, argëtim, ushqim, shpenzime. Kjo është zemra e aplikacionit.", status: st(miss, acc.length > 0 && Math.abs(sum - 100) <= 0.01), found: acc.map((a) => `${a.name} ${a.pct}% (${a.shared ? "e përbashkët" : "personale"})`).join("; ") || "asnjë", missing: miss, where: "Aplikacioni > Rregullat > Llogaritë. Totali duhet 100%.", example: "Kursime 30%, Ushqime 15%, Shpenzime 25%, Qefe afatgjata 10%, Qefe personale 5%, Rezervë 15%." });

  // 5. Kategoritë
  const custom = !!m.s.config?.cats?.length; const mv = m.s.moves.filter((x) => !String(x.account).startsWith("fx_")); const none = mv.filter((x) => !x.cat).length;
  miss = []; if (none) miss.push(`${none} shpenzime nuk kanë kategori.`);
  steps.push({ step: 5, title: "Kategoritë e shpenzimeve", why: "Llogaria tregon nga doli paraja, kategoria tregon për çfarë. Me kategori të sakta e sheh ku ikin paratë çdo muaj.", status: none ? "pjesërisht" : "gati", found: `${m.cats().length} kategori${custom ? "" : " (lista fillestare)"}: ${m.cats().join(", ")}`, missing: miss, where: "Me Claude, ose te aplikacioni kur shton një shpenzim.", say_to_claude: ["Trego kategoritë e mia me shumat.", "Shto kategorinë Kafe.", "Hiqe kategorinë Investime dhe kaloji shpenzimet te Tjetër.", "Kaloje shpenzimin e djeshëm te Transport."] });

  // 6. Golat
  const money = goals.filter((g) => g.kind === "money"), habit = goals.filter((g) => g.kind === "habit");
  miss = []; if (!money.length) miss.push("Nuk ka asnjë gol financiar."); else if (!money.some((g) => g.deadline)) miss.push("Asnjë gol financiar nuk ka afat, ndaj nuk ka parashikim.");
  if (!habit.length) miss.push("Nuk ka asnjë zakon (p.sh. palestër 3 herë në javë).");
  steps.push({ step: 6, title: "Golat", why: "Goli financiar lidhet me një llogari dhe tregon a jeni në rrugë. Zakoni matet me herë në javë. Bashkë japin qëllimin: jetë më e shëndetshme dhe më shumë objektiva të arritura së bashku.", status: st(miss, goals.length > 0), found: goals.map((g) => `${g.title} (${g.kind === "money" ? "financiar" : "zakon"})`).join("; ") || "asnjë", missing: miss, where: "Aplikacioni > Golat, ose me Claude.", say_to_claude: ["Krijo gol të përbashkët: Udhëtim në Japoni, 600,000 Lek nga Qefe afatgjata deri më 2027-09-01.", "Krijo zakon për mua: Palestër 3 herë në javë.", "Shto hapin 'Rezervo biletat' te goli Japoni."], example: "Pesha është gol opsional dhe personal: vendoset vetëm te aplikacioni dhe nuk shfaqet te Claude." });

  // 7. Përditshmëria
  const ym = m.today.slice(0, 7); const incM = m.s.incomes.filter((i) => String(i.date).slice(0, 7) === ym).length, mvM = m.s.moves.filter((x) => String(x.date).slice(0, 7) === ym).length;
  const wk7 = new Date(m.today + "T00:00:00Z"); wk7.setUTCDate(wk7.getUTCDate() - 7); const w = wk7.toISOString().slice(0, 10);
  const chk = m.s.checkins.filter((c) => c.date >= w).length;
  miss = []; if (!incM) miss.push("Këtë muaj nuk është konfirmuar asnjë rrogë."); if (!mvM) miss.push("Këtë muaj nuk është shënuar asnjë shpenzim ose pagesë fiksi."); if (habit.length && !chk) miss.push("Në 7 ditët e fundit nuk është shënuar asnjë zakon.");
  steps.push({ step: 7, title: "Përditshmëria", why: "Rregullat vlejnë vetëm nëse të dhënat futen. Një fjali te Claude mjafton për secilën.", status: st(miss, !!(incM || mvM || chk)), found: `Këtë muaj: ${incM} të ardhura, ${mvM} shpenzime. 7 ditët e fundit: ${chk} zakone të shënuara. Detyra të hapura: ${tasks.filter((t) => !t.done).length}.`, missing: miss, where: "Me Claude ose te aplikacioni (Sot, Paratë, Detyrat).", say_to_claude: ["Mora rrogën.", "Shpenzova 3,000 Lek për ushqim nga Ushqime.", "Pagova qeranë.", "Bëra palestër sot.", "Shto detyrë: paguaj siguracionin deri të premten.", "E kreva detyrën siguracioni."] });

  // 8. Rishikimi
  steps.push({ step: 8, title: "Rishikimi", why: "Një herë në javë shihni çfarë mungon; një herë në muaj shihni ku ikën paratë dhe a janë golat në rrugë. Këtu ndryshohen rregullat nëse nuk përputhen me jetën reale.", status: money.length || habit.length ? "gati" : "mungon", found: m.missingToday().length ? `Sot mungojnë ${m.missingToday().length} gjëra.` : "Sot nuk mungon asgjë.", missing: [], where: "Me Claude, ose te aplikacioni (Sot, Muajt, Golat).", say_to_claude: ["Çfarë mungon sot?", "Si shkoi nëntori? Ku shpenzuam më shumë?", "A jemi në rrugë për golat?"] });

  const next = steps.find((s) => s.status !== "gati");
  return {
    purpose: "Golat e çiftit: një vend ku dy njerëz ndajnë të ardhurat me rregulla të qarta, ndjekin shpenzimet dhe zakonet, dhe arrijnë më shumë objektiva së bashku, me një jetë më të shëndetshme.",
    how_it_works: "Rroga vjen > hiqen fikset > pjesa tjetër ndahet në llogari sipas përqindjeve > shpenzimet dalin nga llogaritë dhe marrin kategori > golat financiarë ushqehen nga llogaritë, zakonet shënohen çdo ditë.",
    help_page: APP + "/#ndihma",
    you: me ? m.pName(me) : null,
    progress: `${steps.filter((s) => s.status === "gati").length} nga ${steps.length} hapa gati`,
    next_step: next ? { step: next.step, title: next.title, do: next.missing[0] || next.why, where: next.where } : { title: "Gjithçka gati", do: "Vazhdo me përditshmërinë dhe rishikimin javor." },
    steps,
    limits: "Rregullat (llogaritë, përqindjet, fikset, rrogat) ndryshohen vetëm te aplikacioni, Rregullat. Claude i lexon dhe të thotë çfarë të vendosësh, por nuk i ndryshon.",
  };
}
