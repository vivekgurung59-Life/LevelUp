'use strict';
/* LevelUp – offline-first. State = replay of an append-only event log (safe against double taps / double entry).
   Events sync to a Google Sheet through an Apps Script web app (Code.gs). */

// ---------- helpers ----------
const LS = 'levelup_v1', DAY = 864e5;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const fmt = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const diff = (a, b) => Math.round((parse(a) - parse(b)) / DAY);
const today = () => fmt(new Date());
const dow = s => parse(s).getDay();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// ---------- BS (Bikram Sambat) calendar: month lengths verified against nepali-date-converter; 2083/1/1 = 2026-04-14 ----------
const BSM=['Baisakh','Jestha','Ashadh','Shrawan','Bhadra','Ashwin','Kartik','Mangsir','Poush','Magh','Falgun','Chaitra'];
const BST={"2083":[31,31,32,31,31,31,30,29,30,29,30,30],"2084":[31,31,32,31,31,30,30,30,29,30,30,30],"2085":[31,32,31,32,30,31,30,30,29,30,30,30]};
function toBS(ad){let n=diff(ad,'2026-04-14');if(n<0)return null;for(const y of Object.keys(BST)){const L=BST[y];for(let m=0;m<12;m++){if(n<L[m])return{y:+y,m:m,d:n+1};n-=L[m];}}return null;}
const bsTxt=ad=>{if(!ad)return '';const b=toBS(ad);return b?`${b.d} ${BSM[b.m]} ${b.y} BS`:'';};
const nice = s => { const d = parse(s), b = toBS(s); return DAYN[d.getDay()] + ' ' + (b ? b.d + ' ' + BSM[b.m] + ' (' : '') + d.getDate() + ' ' + d.toLocaleString('en', { month: 'short' }) + (b ? ')' : ''); };
const first = (set, from) => { let i = from; while (set.has(i)) i++; return i; };

// ---------- plan data ----------
const WEEK = { run: [0], push: [1], pull: [3], walk: [2, 4, 5, 6] }; // Sun=0 … Sat=6. One exercise per day, Saturday = walk.
const NAME = { run: 'Running', push: 'Pushups', pull: 'Pullups', walk: 'Walking', edu: 'Study' };
const ICON = { run: '🏃', push: '💪', pull: '🧗', walk: '🚶', edu: '📚' };
const FIT = ['run', 'push', 'pull', 'walk'];
const RUN = [
  ['4 × 500 m run, 2 min walk between each', 'Pace about 6:00/km. The walk breaks are part of the plan.'],
  ['3 × 800 m run, 90 s walk between', 'Same pace. You should still be able to speak short sentences.'],
  ['2 × 1.2 km run, 2 min walk between', 'Start slower than you think you need to.'],
  ['1.5 km nonstop, 2 min walk, then 1 km run', 'First nonstop run: slow beats fast.'],
  ['2 km nonstop, 2 min walk, then 1 km run', 'Keep the pace even.'],
  ['2.5 km nonstop', 'Hold 6:00–6:30/km.'],
  ['3 km nonstop', 'Hold 6:00–6:30/km.'],
  ['3.5 km nonstop', 'Hold 6:00–6:15/km.'],
  ['4 km nonstop', 'Hold 6:00/km.'],
  ['4.5 km nonstop', 'Hold 6:00/km.'],
  ['5 km nonstop in 30:00 or less 🎯', 'Target session. Checkpoints: 6:00 / 12:00 / 18:00 / 24:00 / 30:00.']
];
const PUSH = ['Standard', 'Knuckle', 'Archer', 'Mike Tyson', 'Diamond', 'Decline / feet-elevated', 'Pike', 'Inclined', 'Deficit (deep)', 'Reverse-grip'].map(n => [n, 15]);
const PULL = [['Standard Pull-Up', 5], ['Standard Chin-Up', 5], ['Close Neutral Grip-Up', 5], ['Wide Neutral Grip Pull-Up', 5], ['Inclined Pull-Up', 15], ['Inclined Chin-Up', 15], ['Dips', 15], ['Neutral Grip Hang', 30, 's']];
const LAD = { run: RUN.length, push: 10, pull: 10 };            // sessions from beginner to full target
const LEVEL_OFF = { beginner: 0, intermediate: 5 };
const pct = k => Math.min(100, 25 + 7.5 * (k + 1));

function detail(c, step) {
  if (c === 'run') { const r = RUN[Math.min(step, RUN.length - 1)]; return { title: r[0], tip: r[1], lines: ['Warm-up: 5 min brisk walk', 'Main set as above', 'Cool-down: 5 min walk + light stretch'] }; }
  if (c === 'walk') {
    const w = Math.floor(step / 4), warm = Math.min(5, 3 + Math.floor(w / 3)), brisk = Math.min(25, 15 + w), cool = Math.min(5, 2 + Math.floor(w / 3));
    return { title: `Walk ${warm + brisk + cool} min`, tip: 'Brisk = breathing deeper, talking takes effort, no gasping.', lines: [`Warm-up: ${warm} min easy`, `Brisk walk: ${brisk}${brisk >= 25 ? '+' : ''} min`, `Cool-down: ${cool} min + light stretches`] };
  }
  const p = pct(step), P = c === 'push' ? PUSH : PULL;
  const lines = P.map(([n, b, u], i) => { const v = u ? Math.max(5, Math.round(b * p / 100 / 5) * 5) : Math.max(1, Math.round(b * p / 100)); return `${i + 1}. ${n}: 4 × ${v}${u ? ' s' : ''}`; });
  return { title: `${Math.round(p)}% of the full routine`, tip: 'Rest 60–90 s between sets. Stop a set if form breaks; the task counts when you finish the listed work.', lines };
}

// Education: 75 days × 2 h, ordered by marks/hours (Set 6, Trig 13, Algebra 16, Calculus 22, Coordinate 15, Revision 3).
const UN = [
  ['Set, Functions & Graphs', 'Book Ch3', [
    'Sets & set operations|pp172–179|Notation, types, subsets, power set, union/intersection/complement, set-algebra laws',
    'Cardinality, Venn diagrams, De Morgan|pp180–184|n(A∪B) problems, De Morgan’s laws',
    'Real numbers, intervals, absolute value|pp185–193|Number system, intervals, |x| equations/inequalities',
    'Relations & functions|pp194–198|Relation, mapping, domain, range, types of functions',
    'Algebraic, exponential & log graphs|pp199–203|Graphs of simple, exponential and logarithmic functions',
    'Domain & range + Unit test|pp204–212|Finding domain/range; then closed-book test']],
  ['Trigonometry', 'Book Ch1', [
    'Trig ratios & basic formulae|pp1–3|Ratios, basic formulae',
    'Identities, conditional identities, height & distance|pp4–5|Conditional identities (A+B+C=π). Height & distance is in the syllabus: if the book lacks it, use another reference',
    'Trig equations: general solutions|pp6–12|Periodicity, sin x=k, cos x=k, tan x=k',
    'Trig equations practice|pp13–19|Mixed equations, solve in given interval',
    'Inverse circular functions: domain & graphs|pp20–25|Domain, range, graphs',
    'Inverse circular formulae|pp26–31|Formulae involving inverse functions',
    'Inverse identities & equations|pp32–37|Simple identities and equations',
    'Sine & cosine laws (with proofs)|pp38–43|Learn both proofs',
    'Projection law (with proof)|pp44–48|Proof + applications',
    'Half-angle formulae & tangent laws|pp49–54|Learn formulae (no proofs needed)',
    'Area of a triangle|pp55–59|Area formulae',
    'Solution of triangles|pp60–63|Simple cases',
    'Trigonometry test + fix weak points|pp1–63|Closed-book test, redo mistakes']],
  ['Algebra', 'Book Ch4 §4.3–4.6', [
    'Arithmetic progression (AP)|§4.3|nth term, sum',
    'AP problems|§4.3|Word problems, three-term tricks',
    'Geometric progression & infinite GP|§4.3|nth term, sum, infinite sum',
    'Harmonic progression; Σn, Σn², Σn³|§4.3|HP, sums of natural numbers/squares/cubes',
    'Progressions mixed practice|§4.3|AP/GP/HP mixed',
    'Counting principle & factorial|§4.4|Addition/multiplication principle',
    'Permutations & types|§4.4|nPr, repetition, restrictions',
    'Permutation problems|§4.4|Word arrangements, digits',
    'Combinations & properties|§4.4|nCr, properties',
    'P & C mixed practice|§4.4|Choose between P and C',
    'Binomial theorem (positive index)|§4.5|Expansion',
    'General term & middle term|§4.5|Tr+1, middle terms',
    'Term free from variable + problems|§4.5|Independent term, coefficient problems',
    'Binomial theorem for any index|§4.5|Expansion for negative/fractional index',
    'Exponential & logarithmic series|§4.6|Expansions of e^x, a^x, log(1+x)',
    'Algebra test|§4.3–4.6|Closed-book test']],
  ['Calculus', 'Book Ch5 §5.1–5.6', [
    'Limits: idea & value of a function|§5.1–5.2|Limit notion, substitution',
    'Indeterminate form 0/0|§5.2|Factorise, rationalise',
    'Forms ∞/∞ and ∞−∞|§5.2|Divide by highest power, rationalise',
    'Limit properties & standard limits|§5.3|Algebraic properties, theorems',
    'Continuity & discontinuity|§5.4|Types of discontinuity',
    'Derivative: definition & meanings|§5.5|Geometric and physical meaning',
    'First principle: xⁿ, (ax+b)ⁿ|§5.5|Derive from definition',
    'First principle: sin(ax+b), e^ax, a^x, log x|§5.5|Derive from definition',
    'Sum, difference, product, quotient rules|§5.5|Practice all four',
    'Chain rule|§5.5|Composite functions',
    'Derivatives of trigonometric functions|§5.5|All six trig derivatives',
    'Parametric functions|§5.5|dy/dx from x(t), y(t)',
    'Implicit functions|§5.5|Differentiate implicitly',
    'Higher-order derivatives|§5.5|Second, third order',
    'Derivatives mixed practice + mini test|§5.5|Timed 30 min',
    'Anti-derivatives: definition & rules|§5.6|Basic rules',
    'Fundamental integrals|§5.6|Standard integral table',
    'Integration by substitution|§5.6|Method',
    'Substitution practice|§5.6|Trig/algebraic substitutions',
    'Integration by parts|§5.6|ILATE rule',
    'Definite integrals|§5.6|Evaluate with limits',
    'Calculus test|§5.1–5.6|Limits + derivatives + integrals, closed book']],
  ['Coordinate Geometry', 'Book Ch2', [
    'Cartesian coordinates & basic formulae|pp65–72|Distance, section, area',
    'Straight line: standard forms|pp73–80|Slope-intercept, intercept, normal forms',
    'General form & line through intersection|pp81–88|ax+by+c=0, family of lines',
    'Concurrency & area of triangle|pp89–96|Concurrent lines, triangle area',
    'Angle, bisector, perpendicular distance|pp97–106|Angle between lines, bisectors, length of perpendicular',
    'Straight lines mixed practice|pp68–106|Mixed set',
    'Homogeneous 2nd-degree equation|pp107–113|Pair of lines through origin',
    'General 2nd-degree pair of lines|pp114–120|Condition, angle between pair',
    'Bisectors; lines joining origin to intersection|pp121–125|Method',
    'Circle: standard & central forms|pp126–132|Equation from centre/radius',
    'Circle: general & diameter forms|pp133–139|Centre/radius from general form',
    'Tangent & normal to a circle|pp140–146|Equations',
    'Condition of tangency|pp147–151|c² = r²(1+m²)',
    'Circle mixed practice|pp126–151|Mixed set',
    'Coordinate geometry test|pp65–151|Closed-book test']],
  ['Revision', 'All units', [
    'Formula sheet + past questions: Sets, Trig, Algebra|all|One-page formula sheet; CTEVT questions',
    'Past questions: Calculus & Coordinate|all|CTEVT questions, timed',
    'Full mock exam (80 marks, 3 h)|all|14 × 2 marks + 13 × 4 marks; mark yourself']]
];
const EDU = []; UN.forEach(([unit, book, items]) => items.forEach(s => { const [title, ref, what] = s.split('|'); EDU.push({ d: EDU.length + 1, unit, book, title, ref, what, test: /test|mock|mini test/i.test(title) }); }));
const EDU_N = EDU.length; // 75

// ---------- storage / events ----------
function load() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
let DB = load();
DB.events = DB.events || []; DB.cfg = Object.assign({ url: '', token: '', r1: '09:00', r2: '19:00' }, DB.cfg || {}); DB.cursor = DB.cursor || 0; DB.sent = DB.sent || {}; DB.shown = DB.shown || {}; DB.dev = DB.dev || uid();
const save = () => localStorage.setItem(LS, JSON.stringify(DB));
function addEvent(e) { e.id = uid(); e.ts = Date.now(); DB.events.push(e); save(); render(); sync(); }

function reduce() {
  const evs = [...DB.events].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const S = { start: null, exam: null, edu: new Set(), over: {}, cyc: {} };
  for (const e of evs) {
    if (e.type === 'start') { if (!S.start) { S.start = e.date; FIT.forEach(c => S.cyc[c] = { from: e.date, off: 0, set: new Set() }); } }
    else if (e.type === 'exam') S.exam = e.date || null;
    else if (e.type === 'done') { if (e.cat === 'edu') S.edu.add(e.n); else if (S.cyc[e.cat]) S.cyc[e.cat].set.add(e.n); delete S.over[e.cat]; }
    else if (e.type === 'undo') { if (e.cat === 'edu') S.edu.delete(e.n); else if (S.cyc[e.cat]) S.cyc[e.cat].set.delete(e.n); }
    else if (e.type === 'resched') { if (e.date) S.over[e.cat] = { date: e.date, period: e.period }; else delete S.over[e.cat]; }
    else if (e.type === 'reset' && S.cyc[e.cat]) { S.cyc[e.cat] = { from: e.date, off: LEVEL_OFF[e.level] || 0, set: new Set() }; delete S.over[e.cat]; }
  }
  return S;
}
function doneToday(S, cat, T) {
  const L = DB.events.filter(e => e.type === 'done' && e.cat === cat && e.date === T && (cat === 'edu' ? S.edu.has(e.n) : S.cyc[cat] && S.cyc[cat].set.has(e.n)));
  return L.length ? L[L.length - 1] : null;
}

// ---------- scheduling ----------
function nthSlot(c, from, n, skip) {
  let d = from, i = 0;
  for (let g = 0; g < 3000; g++) { if (WEEK[c].includes(dow(d)) && !(skip && skip.has(d))) { if (i === n) return d; i++; } d = addDays(d, 1); }
  return d;
}
function fitTask(S, c, T) {
  const cy = S.cyc[c], k = first(cy.set, 0), done = cy.set.size, dt = doneToday(S, c, T);
  const need = c === 'walk' ? Infinity : LAD[c] - cy.off;
  const achieved = c !== 'walk' && done >= need;
  const step = achieved ? LAD[c] - 1 : k + cy.off;
  const planned = nthSlot(c, cy.from, k);
  const occ = new Set(Object.keys(S.over).filter(x => x !== c && S.over[x].date >= T).map(x => S.over[x].date));
  const ov = S.over[c];
  const due = ov && ov.date >= T ? ov.date : nthSlot(c, dt ? addDays(T, 1) : T, 0, occ);
  let behind = 0; if (!achieved) while (behind < 60 && nthSlot(c, cy.from, k + behind) < T) behind++;
  const deadline = c === 'walk' ? null : addDays(cy.from, 74);
  let finish = null, late = 0;
  if (!achieved && c !== 'walk') { const R = need - done; finish = nthSlot(c, due, Math.max(0, R - 1)); late = Math.max(0, diff(finish, deadline)); }
  return { c, k, step, done, need, achieved, planned, due, ov, behind, deadline, finish, late, today: due === T, dt, d: detail(c, step) };
}
function eduTask(S, T) {
  const done = S.edu.size, d = first(S.edu, 1);
  if (d > EDU_N) return { complete: true, done };
  const planned = addDays(S.start, d - 1), ov = S.over.edu, dt = doneToday(S, 'edu', T);
  const future = ov && ov.date > T, avail = !future && planned <= T;
  const deadline = addDays(S.start, EDU_N - 1);
  const startAt = future ? ov.date : (planned <= T ? (dt ? addDays(T, 1) : T) : planned);
  const finish = addDays(startAt, EDU_N - done - 1);
  return { d, item: EDU[d - 1], planned, ov, avail, future, dt, done, deadline, finish, late: Math.max(0, diff(finish, deadline)), behind: Math.max(0, diff(T, planned)) };
}
function alerts(S, T) {
  const A = [], E = eduTask(S, T);
  if (E.complete) A.push({ lvl: 'ok', text: 'Education 100% complete 🎉' });
  else {
    if (E.behind > 0) A.push({ lvl: 'bad', text: `Study is ${E.behind} day(s) behind (Day ${E.d} pending). Finish moves from ${nice(E.deadline)} to ${nice(E.finish)} (+${E.late} days): dangerous for the exam.` });
    else if (E.avail && !E.dt) A.push({ lvl: 'info', text: `Today’s study: Day ${E.d} – ${E.item.title}` });
    if (E.ov && E.ov.date > T) A.push({ lvl: 'warn', text: `Study rescheduled to ${nice(E.ov.date)} (${E.ov.period}). Projected finish ${nice(E.finish)} (+${E.late} days).` });
    if (S.exam && diff(E.finish, S.exam) > 0) A.push({ lvl: 'bad', text: `At this pace you finish ${diff(E.finish, S.exam)} day(s) AFTER your exam (${nice(S.exam)}).` });
  }
  FIT.forEach(c => {
    const t = fitTask(S, c, T);
    if (t.achieved) return;
    if (t.behind > 0) A.push({ lvl: 'bad', text: `${NAME[c]}: ${t.behind} session(s) missed. Next slot ${nice(t.due)}.` + (t.late ? ` Target now ${t.late} day(s) after the deadline.` : '') });
    else if (t.today && !t.dt) A.push({ lvl: 'info', text: `Today’s workout: ${NAME[c]} – ${t.d.title}` });
    if (t.ov && t.ov.date >= T) A.push({ lvl: 'warn', text: `${NAME[c]} rescheduled to ${nice(t.ov.date)} (${t.ov.period}).` });
  });
  return A;
}

// ---------- views ----------
let TAB = 'today';
const card = (cls, h) => `<section class="card ${cls || ''}">${h}</section>`;
const bar = (p, cls) => `<div class="bar"><i class="${cls || ''}" style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

function welcome() {
  return card('', `<h1>LevelUp</h1><p class="muted">Study · Health · Habits. Your 75-day clock starts on the date you pick; Day 1 is that date.</p>
  <label>First record / Day 1</label><input type="date" id="sd" value="${today()}"><div class="muted" id="sdbs">${bsTxt(today())}</div>
  <button class="btn" data-act="start">Start my 75 days</button>`);
}
function vToday(S, T) {
  const dayN = diff(T, S.start) + 1, left = diff(addDays(S.start, 74), T);
  let h = card('hero', `<div class="row"><div><h1>Day ${Math.max(1, dayN)} <span class="muted">of 75</span></h1><div class="muted">${nice(T)} · ${left >= 0 ? left + ' days to deadline' : 'deadline passed'}</div></div></div>`);
  const E = eduTask(S, T);
  if (E.complete) h += card('ok', `<h2>🎉 Education 100%</h2><p>Course finished. Next: upgrade with skills & self-help books (see Settings).</p>`);
  else {
    const it = E.item;
    let st;
    if (E.dt) st = `<div class="ok">✔ Done today</div><button class="btn ghost" data-act="undo" data-c="edu">Undo</button>`;
    else if (E.avail) st = `<button class="btn" data-act="done" data-c="edu">✔ Mark Day ${E.d} done</button><button class="btn ghost" data-act="resched" data-c="edu">Reschedule</button>`;
    else st = `<div class="muted">🔒 Unlocks ${nice(E.future ? E.ov.date : E.planned)}${E.future ? ' (' + E.ov.period + ')' : ''}</div>${E.future ? '<button class="btn ghost" data-act="clearres" data-c="edu">Cancel reschedule</button>' : ''}`;
    h += card(E.behind > 0 ? 'bad' : '', `<div class="tag">📚 STUDY · Day ${E.d}/75 · ${esc(it.unit)}</div><h2>${esc(it.title)}</h2>
      <div class="muted">${esc(it.book)} · ${esc(it.ref)}</div><p>${esc(it.what)}</p>
      <ol class="steps">${it.test ? '<li>0:00–0:10 Rest & read the formula sheet</li><li>0:10–1:10 Closed-book test (5 short + 3 long)</li><li>1:10–1:50 Mark yourself; redo every mistake</li><li>1:50–2:00 Write 3 lessons learned</li>'
      : '<li>0:00–0:10 Skim topic list; write formulas on one page</li><li>0:10–1:00 Read the pages; rewrite each solved example once</li><li>1:00–1:50 Solve exercise problems (10+, easy → hard)</li><li>1:50–2:00 Close the book; 3 random problems; note mistakes</li>'}</ol>
      ${E.behind > 0 ? `<div class="warn">⚠ ${E.behind} day(s) behind. Finish ${nice(E.deadline)} → ${nice(E.finish)} (+${E.late} days). Catch-up mode: the next task unlocks immediately.</div>` : ''}${st}`);
  }
  // fitness: whichever category is due today
  const due = FIT.map(c => fitTask(S, c, T)).filter(t => t.today || (t.dt && t.dt.date === T));
  if (!due.length) h += card('', `<div class="tag">❤️ HEALTH</div><h2>Free day</h2><p class="muted">No workout is scheduled today.</p>`);
  due.forEach(t => {
    const c = t.c;
    const doneBox = t.dt && t.dt.date === T;
    let st;
    if (doneBox) st = `<div class="ok">✔ Done today</div><button class="btn ghost" data-act="undo" data-c="${c}">Undo</button>`;
    else st = `<button class="btn" data-act="done" data-c="${c}">✔ Mark done</button><button class="btn ghost" data-act="resched" data-c="${c}">Reschedule</button>`;
    const dd = doneBox ? fitTaskPrev(S, c, t.dt.n) : t.d;
    h += card(t.behind > 0 ? 'bad' : '', `<div class="tag">${ICON[c]} ${NAME[c].toUpperCase()}${c === 'walk' && dow(T) === 6 ? ' · Saturday must' : ''}${t.achieved ? ' · target achieved' : ''}</div>
      <h2>${esc(dd.title)}</h2><p class="muted">${esc(dd.tip)}</p><ul>${dd.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      ${t.achieved ? '<div class="ok">🎯 Target reached. This is now maintenance of the final target.</div>' : ''}
      ${t.behind > 0 ? `<div class="warn">⚠ ${t.behind} session(s) behind plan.${t.late ? ' Target now ' + t.late + ' day(s) after the deadline.' : ''}</div>` : ''}${st}`);
  });
  // other fitness pending (not today)
  const nxt = FIT.map(c => fitTask(S, c, T)).filter(t => !due.includes(t)).sort((a, b) => a.due < b.due ? -1 : 1);
  h += card('', `<div class="tag">NEXT WORKOUTS</div>` + nxt.map(t => `<div class="line"><span>${ICON[t.c]} ${NAME[t.c]}</span><span class="muted">${nice(t.due)}${t.ov ? ' (' + t.ov.period + ')' : ''}</span></div>`).join(''));
  return h;
}
function fitTaskPrev(S, c, n) { const cy = S.cyc[c]; return detail(c, c === 'walk' ? n : Math.min(n + cy.off, LAD[c] - 1)); }

function vPlan(S, T) {
  let h = card('', `<h2>Weekly routine (one exercise per day)</h2>` + [0, 1, 2, 3, 4, 5, 6].map(d => { const c = FIT.find(x => WEEK[x].includes(d)); return `<div class="line"><span>${DAYN[d]}</span><span>${ICON[c]} ${NAME[c]}</span></div>`; }).join('') +
    `<p class="muted">Study every day, 2 h. Why this order: pull-ups never follow push-ups on consecutive days, running gets its own day.</p>`);
  const E = eduTask(S, T);
  UN.forEach(([unit, book, items], ui) => {
    const days = EDU.filter(x => x.unit === unit);
    const dn = days.filter(x => S.edu.has(x.d)).length;
    h += `<details class="card"${!E.complete && E.item.unit === unit ? ' open' : ''}><summary><b>${esc(unit)}</b> <span class="muted">${esc(book)} · ${dn}/${days.length}</span></summary>` +
      days.map(x => { const st = S.edu.has(x.d) ? '✔' : (!E.complete && E.d === x.d ? '▶' : '·'); return `<div class="line"><span>${st} D${x.d} ${esc(x.title)}</span><span class="muted">${esc(x.ref)}</span></div>`; }).join('') + `</details>`;
  });
  h += card('muted', `Skipped on purpose (not in EG 1103 SH syllabus): Book §4.1 Polynomial, §4.2 Quadratic equations, §2.6 Parabola (pp152–171), the encircles/ex-circles and the extras after §5.6. Confirm with your college if unsure.`);
  return h;
}
function vRemind(S, T) {
  const A = alerts(S, T);
  let h = card('', `<h2>Reminders</h2>` + (A.length ? A.map(a => `<div class="al ${a.lvl}">${esc(a.text)}</div>`).join('') : '<p class="muted">Nothing pending. 👍</p>'));
  h += card('', `<h2>Reminder times</h2><div class="row2"><div><label>Morning</label><input type="time" id="r1" value="${DB.cfg.r1}"></div><div><label>Evening</label><input type="time" id="r2" value="${DB.cfg.r2}"></div></div>
    <button class="btn ghost" data-act="saveCfg">Save times</button><button class="btn ghost" data-act="notif">Allow notifications</button>
    <p class="muted">The phone app rings twice a day at these times, even when closed. Open the app once a day so the alert text stays current. Keep battery for this app on "Unrestricted" in Android settings.</p>`);
  return h;
}
function vProg(S, T) {
  const E = eduTask(S, T);
  let h = card('', `<h2>📚 Education</h2>${bar(S.edu.size / EDU_N * 100)}<div class="line"><span>${S.edu.size}/${EDU_N} days done</span><span class="muted">${E.complete ? 'Complete 🎉' : 'Finish ' + nice(E.finish)}</span></div>`);
  UN.forEach(([unit]) => { const days = EDU.filter(x => x.unit === unit); const n = days.filter(x => S.edu.has(x.d)).length; h += `<div class="mini"><span>${esc(unit)}</span>${bar(n / days.length * 100, 'b')}</div>`; });
  h = card('', h.replace(/^<section class="card ">|<\/section>$/g, ''));
  FIT.forEach(c => {
    const t = fitTask(S, c, T), cy = S.cyc[c];
    h += card('', `<h2>${ICON[c]} ${NAME[c]}</h2>` + (c === 'walk' ? `<div class="line"><span>${cy.set.size} walks done</span><span class="muted">no target</span></div>`
      : `${bar(Math.min(100, t.done / t.need * 100))}<div class="line"><span>${t.done}/${t.need} sessions</span><span class="muted">${t.achieved ? '🎯 achieved' : 'finish ~' + nice(t.finish) + (t.late ? ' (+' + t.late + 'd)' : '')}</span></div><div class="muted">Deadline ${nice(t.deadline)}</div>`));
  });
  return h;
}
function vSet(S, T) {
  const c = DB.cfg;
  let h = card('', `<h2>Google Sheet sync</h2><p class="muted" id="syncst">${esc(DB.status || 'Not synced yet')}</p>
    <label>Apps Script web-app URL</label><input id="url" value="${esc(c.url)}" placeholder="https://script.google.com/macros/s/…/exec">
    <label>Secret word (same as in Code.gs)</label><input id="tok" value="${esc(c.token)}">
    <button class="btn" data-act="saveCfg">Save & sync</button>`);
  h += card('', `<h2>Exam date (optional)</h2><input type="date" id="ex" value="${S.exam || ''}"><div class="muted" id="exbs">${bsTxt(S.exam)}</div><button class="btn ghost" data-act="exam">Save exam date</button>`);
  h += card('', `<h2>Reset an exercise</h2><p class="muted">After the target is reached (or after losing track) restart a cycle with a fresh 75-day window.</p>` +
    ['run', 'push', 'pull'].map(c => `<div class="line"><span>${ICON[c]} ${NAME[c]}</span><span><button class="sm" data-act="reset" data-c="${c}" data-l="beginner">Beginner</button> <button class="sm" data-act="reset" data-c="${c}" data-l="intermediate">Intermediate</button></span></div>`).join(''));
  h += card('', `<h2>Backup</h2><button class="btn ghost" data-act="export">Download my data (JSON)</button><p class="muted">${DB.events.length} records on this phone.</p>`);
  return h;
}
function render() {
  const S = reduce(), T = today(), app = $('#app');
  if (!S.start) { app.innerHTML = welcome(); $('#nav').style.display = 'none'; return; }
  $('#nav').style.display = '';
  app.innerHTML = ({ today: vToday, plan: vPlan, remind: vRemind, prog: vProg, set: vSet })[TAB](S, T);
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === TAB));
  const nb = $('#badge'); if (nb) { const n = alerts(S, T).filter(a => a.lvl === 'bad' || a.lvl === 'warn').length; nb.textContent = n || ''; }
  schedSoon();
}

// ---------- actions ----------
function modal(html) { const m = $('#modal'); m.innerHTML = html ? `<div class="sheet">${html}<button class="btn ghost" data-act="close">Cancel</button></div>` : ''; m.style.display = html ? 'flex' : 'none'; }
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act],[data-tab]'); if (!b) return;
  if (b.dataset.tab) { TAB = b.dataset.tab; render(); window.scrollTo(0, 0); return; }
  act(b.dataset.act, b.dataset);
});
function act(a, d) {
  const S = reduce(), T = today(), c = d.c;
  if (a === 'start') { addEvent({ type: 'start', date: $('#sd').value || T }); }
  else if (a === 'close') modal('');
  else if (a === 'done') {
    const note = prompt('Optional note (reps done / time / how it felt):', ''); if (note === null) return;
    const n = c === 'edu' ? eduTask(S, T).d : fitTask(S, c, T).k;
    addEvent({ type: 'done', cat: c, n, date: T, note });
  }
  else if (a === 'undo') { const e = doneToday(S, c, T); if (e && confirm('Undo today’s completion?')) addEvent({ type: 'undo', cat: c, n: e.n, date: T }); }
  else if (a === 'resched') {
    const tm = addDays(T, 1);
    modal(`<h3>Reschedule ${NAME[c]}</h3>` + [[T, 'evening', 'Today evening'], [tm, 'morning', 'Tomorrow morning'], [tm, 'evening', 'Tomorrow evening']].map(o => `<button class="btn" data-act="pick" data-c="${c}" data-date="${o[0]}" data-p="${o[1]}">${o[2]}</button>`).join('') + `<button class="btn ghost" data-act="pick" data-c="${c}" data-date="" data-p="">Back to automatic</button>`);
  }
  else if (a === 'clearres') addEvent({ type: 'resched', cat: c, date: '', period: '' });
  else if (a === 'pick') {
    modal('');
    if (c === 'edu' && d.date) {
      const E = eduTask(S, T), left = EDU_N - E.done, nf = addDays(d.date, left - 1), late = diff(nf, E.deadline);
      if (late > 0 && !confirm(`⚠ WARNING\nTarget finish now: ${nice(E.deadline)}\nAfter this reschedule: ${nice(nf)}  (+${late} day${late > 1 ? 's' : ''})\nEvery lost day makes failing the exam more likely.\n\nReschedule anyway?`)) return;
    }
    addEvent({ type: 'resched', cat: c, date: d.date, period: d.p });
  }
  else if (a === 'reset') { if (confirm(`Restart ${NAME[c]} at ${d.l} level with a new 75-day window starting today?`)) addEvent({ type: 'reset', cat: c, level: d.l, date: T }); }
  else if (a === 'exam') addEvent({ type: 'exam', date: $('#ex').value });
  else if (a === 'saveCfg') {
    ['url', 'tok', 'r1', 'r2'].forEach(k => { const el = $('#' + k); if (el) { if (k === 'tok') DB.cfg.token = el.value.trim(); else DB.cfg[k] = el.value.trim(); } });
    save(); sync(true); render();
  }
  else if (a === 'notif') {
    const LN = nativeLN();
    if (LN) LN.requestPermissions().then(r => { alert('Notifications: ' + r.display); schedSoon(); });
    else if ('Notification' in window) Notification.requestPermission().then(p => alert('Notifications: ' + p));
    else alert('Notifications are not supported here.');
  }
  else if (a === 'export') { const u = URL.createObjectURL(new Blob([JSON.stringify(DB.events, null, 1)], { type: 'application/json' })); const l = document.createElement('a'); l.href = u; l.download = 'levelup-' + today() + '.json'; l.click(); }
}

document.addEventListener('change', ev => { const t = ev.target; if (t.id === 'sd' || t.id === 'ex') { const el = $('#' + t.id + 'bs'); if (el) el.textContent = bsTxt(t.value); } });

// ---------- sync ----------
let syncing = false;
async function sync(manual) {
  if (!DB.cfg.url || syncing) return;
  syncing = true;
  try {
    const S = reduce(), T = today();
    const events = DB.events.filter(e => !DB.sent[e.id]);
    const snap = S.start ? { ts: new Date().toISOString(), alerts: alerts(S, T).filter(a => a.lvl !== 'ok').map(a => a.text) } : null;
    const r = await fetch(DB.cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: DB.cfg.token, device: DB.dev, cursor: DB.cursor, events, snapshot: snap }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'server error');
    events.forEach(e => DB.sent[e.id] = 1);
    const have = new Set(DB.events.map(e => e.id));
    (j.events || []).forEach(e => { if (e && e.id && !have.has(e.id)) { DB.events.push(e); have.add(e.id); } DB.sent[e.id] = 1; });
    DB.cursor = j.cursor; DB.status = 'Synced ' + new Date().toLocaleTimeString(); save(); render();
  } catch (err) { DB.status = 'Offline / not synced (' + err.message + '). Will retry.'; save(); if (manual) alert(DB.status); }
  finally { syncing = false; const el = $('#syncst'); if (el) el.textContent = DB.status; }
}
window.addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); sync(); } });

// ---------- in-app reminders ----------
function mins(hm) { const [h, m] = hm.split(':').map(Number); return h * 60 + m; }
const nativeLN = () => (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications) || null;
let schedT = null;
function schedSoon() { clearTimeout(schedT); schedT = setTimeout(scheduleNative, 1200); }
// Native Android alarms: re-planned on every change. Today's text is live; later days get a generic text and are refreshed each time the app opens.
async function scheduleNative() {
  const LN = nativeLN(); if (!LN) return;
  try {
    const S = reduce(); if (!S.start) return;
    let p = await LN.checkPermissions();
    if (p.display !== 'granted') { if (DB.askedPerm) return; DB.askedPerm = 1; save(); p = await LN.requestPermissions(); if (p.display !== 'granted') return; }
    const pend = await LN.getPending(); if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications });
    const T = today(), A = alerts(S, T).filter(a => a.lvl !== 'ok').map(a => a.text), list = []; let id = 1;
    for (let i = 0; i < 10; i++) {
      for (const k of ['r1', 'r2']) {
        const [h, m] = DB.cfg[k].split(':').map(Number), at = parse(addDays(T, i)); at.setHours(h, m, 0, 0);
        if (at <= new Date()) continue;
        if (i === 0 && !A.length) continue;
        list.push({ id: id++, title: 'LevelUp', body: i === 0 ? A.join('\n') : 'Check today’s study, your workout and any missed tasks.', schedule: { at, allowWhileIdle: true } });
      }
    }
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) { }
}
function tick() {
  if (nativeLN()) return;
  const S = reduce(); if (!S.start) return;
  const T = today(), n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
  ['r1', 'r2'].forEach(k => {
    const key = T + k, t = mins(DB.cfg[k]);
    if (nm >= t && nm - t < 180 && !DB.shown[key]) {
      DB.shown[key] = 1; save();
      const A = alerts(S, T).filter(a => a.lvl !== 'ok');
      if (A.length && 'Notification' in window && Notification.permission === 'granted') navigator.serviceWorker.ready.then(r => r.showNotification('LevelUp', { body: A.map(a => a.text).join('\n'), icon: 'icon.svg', tag: key }));
    }
  });
}
setInterval(tick, 30000);

// ---------- boot ----------
if ('serviceWorker' in navigator && !window.Capacitor) navigator.serviceWorker.register('sw.js').catch(() => { });
render(); sync(); tick();
