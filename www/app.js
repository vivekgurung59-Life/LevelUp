'use strict';
/* LevelUp – offline-first. State = replay of an append-only event log (safe against double taps / double entry).
   Events sync to a Google Sheet through an Apps Script web app (Code.gs). */

// ---------- helpers ----------
const LS = 'levelup_v2', DAY = 864e5;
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
  ['4 × 500 m run, 2 min walk between each', 'Pace about 6:00/km. The walk breaks are part of the plan.', 0.5],
  ['3 × 800 m run, 90 s walk between', 'Same pace. You should still be able to speak short sentences.', 0.8],
  ['2 × 1.2 km run, 2 min walk between', 'Start slower than you think you need to.', 1.2],
  ['1.6 km nonstop, 2 min walk, then 1 km run', 'First long nonstop run: slow beats fast.', 1.6],
  ['2.2 km nonstop, 2 min walk, then 1 km run', 'Keep the pace even.', 2.2],
  ['2.8 km nonstop', 'Hold 6:00–6:30/km.', 2.8],
  ['3.4 km nonstop', 'Hold 6:00–6:30/km.', 3.4],
  ['4 km nonstop', 'Hold 6:00/km.', 4],
  ['4.5 km nonstop', 'Hold 6:00/km.', 4.5],
  ['5 km nonstop in 30:00 or less 🎯', 'Target session. 6:00 per km all the way.', 5]
];
const PUSH = ['Standard', 'Knuckle', 'Archer', 'Mike Tyson', 'Diamond', 'Decline / feet-elevated', 'Pike', 'Inclined', 'Deficit (deep)', 'Reverse-grip'].map(n => [n, 15]);
const PULL = [['Standard Pull-Up', 5], ['Standard Chin-Up', 5], ['Close Neutral Grip-Up', 5], ['Wide Neutral Grip Pull-Up', 5], ['Inclined Pull-Up', 15], ['Inclined Chin-Up', 15], ['Dips', 15], ['Neutral Grip Hang', 30, 's']];
const LAD = { run: RUN.length, push: 10, pull: 10 };            // sessions from beginner to full target (10 weekly slots always fit inside 75 days)
const LEVEL_OFF = { beginner: 0, intermediate: 5 };
const pct = k => 25 + 75 * Math.min(Math.max(k, 0), 9) / 9;      // session 1 = your current 25%, session 10 = 100%
const PUSHC = ['Hands shoulder-width, body in one straight line, chest to the floor.', 'Fists on the floor, wrists straight. Lower slowly.', 'Hands wide. Lower toward one hand while the other arm stays straight.', 'Hands close to your head, elbows tucked in. Lower with control.', 'Thumbs and index fingers touch under the chest, making a diamond.', 'Feet on a chair or bed, hands on the floor, body straight.', 'Hips high like an upside-down V. Lower your head toward the floor.', 'Hands on a table or bench. Easier angle, keep the body straight.', 'Hands on two books or blocks so the chest goes deeper than the hands.', 'Fingers point toward your feet, elbows close to the body.'];
const PULLC = ['Overhand grip, a little wider than the shoulders. Chin over the bar.', 'Underhand grip, shoulder-width. Chin over the bar.', 'Palms facing each other, hands close. Chin over the bar.', 'Wide neutral grip. Pull your chest toward the bar.', 'Body angled under a low bar. Pull your chest to the bar.', 'Underhand grip on a low bar. Pull your chest to the bar.', 'Support on parallel bars. Lower until elbows are at 90°, push up.', 'Hang with palms facing each other. Shoulders active, no swinging.'];
const mmss = m => Math.floor(m) + ':' + pad(Math.round((m % 1) * 60));
const TARGET = { run: '5 km nonstop in 30:00', push: 'Full routine: 10 patterns × 4 × 15', pull: 'Full routine: 8 patterns' };
function repsAt(c, step) { const p = pct(step), P = c === 'push' ? PUSH : PULL; return P.map(([n, b, u]) => u ? Math.max(5, Math.round(b * p / 100 / 5) * 5) : Math.max(1, Math.round(b * p / 100))); }

function detail(c, step) {
  const L = LAD[c];
  if (c === 'run') {
    const s = Math.min(step, L - 1), r = RUN[s], nx = RUN[s + 1];
    return { title: r[0], tip: r[1], km: r[2], sess: s + 1, of: L, pct: Math.round(r[2] / 5 * 100), nextTxt: nx ? 'Next session: ' + nx[0] : 'This is the target level 🎯',
      lines: ['Warm-up: 5 min brisk walk', 'Main set: ' + r[0], s === L - 1 ? 'Checkpoints: 6:00 / 12:00 / 18:00 / 24:00 / 30:00' : 'Keep the pace easy and even', 'Cool-down: 5 min walk + light stretch'],
      cues: ['Walk briskly and swing your arms.', s >= 5 ? `${r[2]} km at 6:00 per km takes about ${mmss(r[2] * 6)}. Hold an even pace.` : 'Pace about 6:00 per km. The walking breaks are part of the plan.', s === L - 1 ? 'Check your watch at every kilometre.' : 'You should be able to speak short sentences.', 'Walk until your breathing is normal, then stretch calves, thighs and hips.'] };
  }
  if (c === 'walk') {
    const w = Math.floor(step / 4), warm = Math.min(5, 3 + Math.floor(w / 3)), brisk = Math.min(25, 15 + w), cool = Math.min(5, 2 + Math.floor(w / 3));
    return { title: `Walk ${warm + brisk + cool} min`, tip: 'Brisk = breathing deeper, talking takes effort, no gasping.', lines: [`Warm-up: ${warm} min easy`, `Brisk walk: ${brisk}${brisk >= 25 ? '+' : ''} min`, `Cool-down: ${cool} min + light stretches`], cues: ['Start slowly to loosen your joints.', 'Breathing deeper, talking takes a little effort, no gasping.', 'Slow down gradually, then do light stretches.'] };
  }
  const s = Math.min(step, L - 1), p = pct(s), P = c === 'push' ? PUSH : PULL, v = repsAt(c, s);
  const lines = P.map(([n, b, u], i) => `${i + 1}. ${n}: 4 × ${v[i]}${u ? ' s' : ''}`);
  const nv = s < L - 1 ? repsAt(c, s + 1) : null;
  return { title: `${Math.round(p)}% of the full routine`, tip: 'Rest 60–90 s between sets. Stop a set if form breaks; the session counts when you finish the listed work.', sess: s + 1, of: L, pct: Math.round(p),
    nextTxt: nv ? `Next session: ${Math.round(pct(s + 1))}% (${nv[0]} reps per set)` : 'This is the target level 🎯', lines, cues: c === 'push' ? PUSHC : PULLC };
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
const FULLD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function load() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
let DB = load();
DB.events = DB.events || [];
DB.cfg = Object.assign({ token: '', url: '', r1: '09:00', r2: '19:00', offline: false }, DB.cfg || {});
DB.checks = DB.checks || {}; DB.cursor = DB.cursor || 0; DB.sent = DB.sent || {}; DB.shown = DB.shown || {}; DB.dev = DB.dev || uid();
const save = () => { try { localStorage.setItem(LS, JSON.stringify(DB)); } catch (e) { } };
let SYNC = DB.cfg.token ? 'busy' : 'none', BOOTING = !!DB.cfg.token && !DB.events.length, NPERM = 'unknown', TAB = 'today', LASTTAB = '';
const OPEN = {}; let TIM = null, timI = null;
const det = (key, sum, body, def, cls) => `<details${cls ? ' class="' + cls + '"' : ''} data-key="${key}"${(OPEN[key] === undefined ? def : OPEN[key]) ? ' open' : ''}><summary>${sum}</summary>${body}</details>`;
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const t12 = hm => { const [h, m] = hm.split(':').map(Number); return (h % 12 || 12) + ':' + pad(m) + ' ' + (h < 12 ? 'AM' : 'PM'); };
const clock = ts => ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const refTxt = r => r === 'all' ? 'All chapters' : r.startsWith('pp') ? 'Pages ' + r.slice(2) : r.startsWith('§') ? 'Section ' + r.slice(1) : r;
const bookTxt = b => b === 'All units' ? '' : b.replace(/^Book Ch(\d+).*/, 'Chapter $1');
const where = x => [bookTxt(x.book), refTxt(x.ref)].filter(Boolean).join(' · ');
const relDay = (s, T) => { if (s === T) return 'Today'; if (s === addDays(T, 1)) return 'Tomorrow'; const b = toBS(s), d = parse(s); return DAYN[d.getDay()] + ' ' + (b ? b.d + ' ' + BSM[b.m] : d.getDate() + ' ' + MON[d.getMonth()]); };
const adShort = s => { const d = parse(s); return d.getDate() + ' ' + MON[d.getMonth()]; };

function addEvent(e) { e.id = uid(); e.ts = Date.now(); DB.events.push(e); save(); render(); syncSoon(); }

function reduce() {
  const evs = [...DB.events].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const S = { start: null, edu: new Set(), over: {}, cyc: {}, log: [] };
  const setOf = c => c === 'edu' ? S.edu : (S.cyc[c] ? S.cyc[c].set : null);
  for (const e of evs) {
    if (e.type === 'start') {
      if (!S.start) { S.start = e.date; FIT.forEach(c => S.cyc[c] = { from: e.date, off: 0, set: new Set() }); }
      else if (e.override) { const old = S.start; S.start = e.date; FIT.forEach(c => { if (S.cyc[c].from === old) S.cyc[c].from = e.date; }); }
    }
    else if (e.type === 'done') {
      const st = setOf(e.cat); if (!st) continue;
      if (!st.has(e.n)) { st.add(e.n); S.log.push({ cat: e.cat, n: e.n, date: e.date, ts: e.ts }); }
      delete S.over[e.cat];
    }
    else if (e.type === 'undo') {
      const st = setOf(e.cat); if (!st) continue;
      st.delete(e.n);
      for (let i = S.log.length - 1; i >= 0; i--) if (S.log[i].cat === e.cat && S.log[i].n === e.n && !S.log[i].old) { S.log.splice(i, 1); break; }
    }
    else if (e.type === 'resched') { if (e.date) S.over[e.cat] = { date: e.date, period: e.period }; else delete S.over[e.cat]; }
    else if (e.type === 'reset' && S.cyc[e.cat]) { S.cyc[e.cat] = { from: e.date, off: LEVEL_OFF[e.level] || 0, set: new Set() }; delete S.over[e.cat]; S.log.forEach(x => { if (x.cat === e.cat) x.old = true; }); }
  }
  return S;
}
function doneToday(S, cat, T) { return [...S.log].reverse().find(x => x.cat === cat && x.date === T && !x.old) || null; }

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
  const occ = new Set(Object.keys(S.over).filter(x => x !== c && S.over[x].date >= T).map(x => S.over[x].date));
  if (S.log.some(x => x.cat !== 'edu' && x.date === T && !x.old)) occ.add(T);   // one workout per day: another one is already done today
  const ov = S.over[c];
  const lo = dt ? addDays(T, 1) : T, from = cy.from > lo ? cy.from : lo;        // nothing is due before Day 1
  const due = ov && ov.date >= T && ov.date >= cy.from ? ov.date : nthSlot(c, from, 0, occ);
  let behind = 0;
  if (!achieved && c !== 'walk') while (behind < 60 && nthSlot(c, cy.from, k + behind) < T) behind++;
  const deadline = c === 'walk' ? null : addDays(cy.from, 74);
  let finish = null, late = 0;
  if (!achieved && c !== 'walk') { finish = nthSlot(c, due, Math.max(0, need - done - 1)); late = Math.max(0, diff(finish, deadline)); }
  return { c, k, step, done, need, achieved, due, ov, behind, deadline, finish, late, today: due === T && !dt, dt, d: detail(c, step) };
}
function eduTask(S, T) {
  const done = S.edu.size, d = first(S.edu, 1);
  if (d > EDU_N) return { complete: true, done };
  const planned = addDays(S.start, d - 1), ov = S.over.edu, dt = doneToday(S, 'edu', T);
  const future = !!(ov && ov.date > T), avail = !future && planned <= T;
  const deadline = addDays(S.start, EDU_N - 1);
  const startAt = future ? ov.date : (planned <= T ? T : planned);
  const finish = addDays(startAt, EDU_N - done - 1);
  return { d, item: EDU[d - 1], planned, ov, avail, future, dt, done, deadline, finish, late: Math.max(0, diff(finish, deadline)), behind: Math.max(0, diff(T, planned)) };
}
// Everything the Reminders tab and the notifications are built from.
function alerts(S, T) {
  const A = [], E = eduTask(S, T);
  if (!E.complete) {
    const lt = E.late ? ` (${plural(E.late, 'day')} late)` : '';
    if (E.future) A.push({ kind: 'moved', lvl: 'warn', cat: 'edu', title: `Study moved to ${nice(E.ov.date)}`, text: `${cap(E.ov.period)}. New finish date: ${nice(E.finish)}${lt}.` });
    else if (E.behind > 0) A.push({ kind: 'missed', lvl: 'bad', cat: 'edu', title: `Study: ${plural(E.behind, 'day')} behind`, text: `Day ${E.d} is waiting. Finish date moves from ${nice(E.deadline)} to ${nice(E.finish)}${lt}.`, short: `Study is ${plural(E.behind, 'day')} behind` });
    else if (E.avail) A.push({ kind: 'today', lvl: 'info', cat: 'edu', title: 'Study today', text: `Day ${E.d}: ${E.item.title}`, short: `Study Day ${E.d}` });
  }
  FIT.forEach(c => {
    const t = fitTask(S, c, T);
    if (t.ov && t.ov.date > T) A.push({ kind: 'moved', lvl: 'warn', cat: c, title: `${NAME[c]} moved to ${nice(t.ov.date)}`, text: cap(t.ov.period) + '.' });
    else if (!t.achieved && t.behind > 0) A.push({ kind: 'missed', lvl: 'bad', cat: c, title: `${NAME[c]}: ${plural(t.behind, 'session')} missed`, text: (t.today ? 'Due again today.' : 'Next: ' + nice(t.due) + '.') + (t.late ? ` Target is now ${plural(t.late, 'day')} after the deadline.` : ''), short: `${NAME[c]} missed` });
    else if (t.today) A.push({ kind: 'today', lvl: 'info', cat: c, title: `${NAME[c]} today`, text: t.d.title + (t.ov && t.ov.date === T ? ' (this evening)' : ''), short: `${NAME[c]} today` });
  });
  return A;
}

// ---------- look & feel ----------
const CSS = `
:root{--bg:#0b1220;--card:#141e33;--tx:#f1f5f9;--mu:#9fb0c8;--blue:#60a5fa;--green:#34d399;--red:#fb7185;--amber:#fbbf24;--line:#263450}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--tx);font:18px/1.5 system-ui,-apple-system,Roboto,sans-serif}
body{padding-bottom:calc(92px + env(safe-area-inset-bottom))}
#app{max-width:560px;margin:0 auto;padding:76px 16px 8px}
h1{font-size:32px;line-height:1.15;margin:4px 0 6px;font-weight:800}
h2{font-size:24px;line-height:1.25;margin:8px 0 4px;font-weight:700}
h3.gh{font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:var(--mu);margin:22px 4px 10px}
p{margin:8px 0}.sub{color:var(--mu);font-size:16px}.small{font-size:14px}
.card{background:var(--card);border-radius:24px;padding:22px;margin:0 0 16px}
.card.bad{box-shadow:inset 0 0 0 2px var(--red)}
.hero{padding:2px 4px 18px}.hero .sub{margin-bottom:12px}
.top{display:flex;justify-content:space-between;align-items:center}
.pill{font-size:13px;font-weight:700;padding:5px 11px;border-radius:99px;background:#1c2a47;color:var(--mu)}
.pill.ok{color:var(--green)}.pill.bad{color:var(--red)}.pill.warn{color:var(--amber)}
.chip{display:inline-block;font-size:13px;font-weight:800;letter-spacing:.09em;padding:5px 12px;border-radius:99px;margin-bottom:6px}
.chip.blue{background:#16336b;color:#9cc7ff}.chip.green{background:#0d4a3b;color:#6ee7b7}.chip.amber{background:#4a3507;color:#fcd34d}
.btns{display:flex;gap:12px}.btns .btn:first-child{flex:2}.btns .btn:last-child{flex:1.2}
.btn{display:block;width:100%;min-height:58px;padding:0 16px;border:0;border-radius:18px;font:700 19px system-ui,Roboto,sans-serif;background:var(--blue);color:#06223f;margin-top:16px}
.btn.green{background:var(--green);color:#04281d}.btn.ghost{background:transparent;border:2px solid var(--line);color:var(--tx);font-weight:600}
.btn.danger{background:var(--red);color:#4c0519}.btn:active{transform:scale(.97)}
.sm{min-height:44px;padding:0 16px;border-radius:14px;border:2px solid var(--line);background:transparent;color:var(--tx);font:600 16px system-ui,Roboto,sans-serif}
.bar{height:12px;background:#0a1020;border-radius:8px;overflow:hidden;margin:10px 0}.bar i{display:block;height:100%;background:var(--green);border-radius:8px}.bar i.b{background:var(--blue)}
.big{font-size:46px;font-weight:800;line-height:1.1}.big .of{font-size:18px;font-weight:600;color:var(--mu)}
.line{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-bottom:1px solid var(--line)}.line:last-child{border:0}
.day{padding:12px 0;border-bottom:1px solid var(--line)}.day:last-child{border:0}.day.dn{opacity:.55}
.note{background:var(--card);border-radius:20px;padding:16px 18px;margin:0 0 12px;border-left:7px solid var(--blue)}
.note.bad{border-color:var(--red)}.note.warn{border-color:var(--amber)}.note b{font-size:18px}.note .sub{margin-top:2px}
.alert{border-radius:14px;padding:12px 14px;margin:12px 0 0;font-size:16px;background:#3b1220;color:#fecdd3}
.alert.w{background:#3a2a06;color:#fde68a}
.stat{font-size:22px;font-weight:700;margin:6px 0}.stat.ok{color:var(--green)}.stat.bad{color:var(--red)}.stat.warn{color:var(--amber)}
details summary{cursor:pointer;padding:10px 0;font-size:17px;font-weight:600;list-style:none}
details summary::-webkit-details-marker{display:none}details summary::after{content:' ▾';color:var(--mu)}details[open] summary::after{content:' ▴'}
details ul{margin:4px 0 8px;padding-left:22px}details li{padding:3px 0}
label{display:block;font-size:15px;color:var(--mu);margin:14px 0 6px}
input{width:100%;padding:14px;border-radius:14px;border:2px solid var(--line);background:#0b1426;color:var(--tx);font:18px system-ui,Roboto,sans-serif}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#nav{position:fixed;left:0;right:0;bottom:0;display:flex;background:#0a101d;border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom);z-index:5}
#nav button{flex:1;height:66px;background:none;border:0;color:var(--mu);font:600 15px system-ui,Roboto,sans-serif;position:relative}
#nav button.on{color:var(--blue);box-shadow:inset 0 3px 0 var(--blue)}
.lbl{position:relative;display:inline-block}.badge{position:absolute;top:-13px;right:-5px;min-width:18px;height:18px;border-radius:9px;background:var(--red);color:#fff;font-size:12px;font-weight:700;line-height:18px;padding:0 4px;text-align:center}.badge:empty{display:none}
.back{display:none;position:fixed;inset:0;background:#000b;align-items:flex-end;justify-content:center;z-index:20}
.sheet{width:100%;max-width:560px;background:var(--card);border-radius:28px 28px 0 0;padding:24px 20px calc(24px + env(safe-area-inset-bottom))}
#toast{position:fixed;left:16px;right:16px;bottom:96px;max-width:528px;margin:0 auto;background:#e2e8f0;color:#0b1220;border-radius:18px;padding:14px 18px;display:none;justify-content:space-between;align-items:center;font-weight:700;z-index:30}
#toast.show{display:flex}#toast button{background:none;border:0;color:#1d4ed8;font:800 17px system-ui,Roboto,sans-serif;padding:6px 4px}
.center{text-align:center;padding-top:12vh}
#bar{position:fixed;top:0;left:0;right:0;height:54px;background:var(--bg);display:flex;align-items:center;justify-content:space-between;padding:0 16px;z-index:6;border-bottom:1px solid var(--line)}
#bar b{font-size:21px;font-weight:800}#bar .pill{font-size:14px;padding:7px 13px}
.when{display:flex;flex-direction:column;align-items:flex-end;text-align:right}

.chks{margin:12px 0 4px}
.chk{display:flex;align-items:center;gap:12px;width:100%;text-align:left;min-height:54px;padding:8px 2px;background:none;border:0;border-bottom:1px solid var(--line);color:var(--tx);font:17px/1.3 system-ui,Roboto,sans-serif}
.chk .bx{flex:none;width:30px;height:30px;border-radius:9px;border:2px solid var(--mu);display:flex;align-items:center;justify-content:center;font-weight:800;color:#04281d}
.chk.on .bx{background:var(--green);border-color:var(--green)}.chk.on span:last-child{opacity:.5;text-decoration:line-through}
.tools{display:flex;gap:10px;margin:14px 0 0}.tools .sm{flex:1}
.btns .sm{flex:1}
.rung{padding:10px 0;border-bottom:1px solid var(--line)}.rung:last-child{border:0}.rung.dn{opacity:.55}.rung.cur{color:var(--green)}
.chk .t{display:block}.chk small{display:block;color:var(--mu);font-size:14px;line-height:1.3;margin-top:2px}
textarea{width:100%;min-height:110px;padding:14px;border-radius:14px;border:2px solid var(--line);background:#0b1426;color:var(--tx);font:16px system-ui,Roboto,sans-serif;resize:vertical}
.week{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin:0 0 16px}.wk{background:var(--card);border-radius:14px;padding:8px 0 2px;text-align:center;font-size:12px;color:var(--mu)}.wk i{display:block;font-style:normal;font-size:20px;margin:2px 0}.wk b{display:block;height:18px;color:var(--green)}.wk.td{box-shadow:inset 0 0 0 2px var(--blue);color:var(--tx)}.wk.dn{background:#0d4a3b;color:#6ee7b7}
.big2{font-size:54px;font-weight:800;line-height:1.05}
.kv{display:flex;justify-content:space-between;gap:12px;padding:6px 0}
#timer{display:none;position:fixed;top:62px;left:16px;right:16px;max-width:528px;margin:0 auto;background:#16336b;color:#e0efff;border-radius:16px;padding:8px 8px 8px 16px;z-index:7;align-items:center;justify-content:space-between;font-weight:700;font-size:18px}
#timer.show{display:flex}#timer button{background:#0b1220;border:0;color:#fff;border-radius:12px;min-height:40px;padding:0 16px;font:700 16px system-ui,Roboto,sans-serif}
`;
const TABS = [['today', 'Today'], ['plan', 'Plan'], ['remind', 'Reminders'], ['prog', 'Progress'], ['set', 'Settings']];
function buildShell() {
  document.querySelectorAll('style').forEach(s => s.remove());
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = '#0b1220';
  const md = $('#modal'); if (md) md.remove();
  $('#nav').innerHTML = TABS.map(([k, l]) => `<button data-tab="${k}"><span class="lbl">${l}<span class="badge" id="b-${k}"></span></span></button>`).join('');
  const tb = document.createElement('div'); tb.id = 'bar'; tb.innerHTML = '<b>LevelUp</b><span class="pill" id="pill" data-tab="set"></span>'; document.body.insertBefore(tb, document.body.firstChild);
  const sh = document.createElement('div'); sh.id = 'sheet'; sh.className = 'back'; document.body.appendChild(sh);
  const tm = document.createElement('div'); tm.id = 'timer'; document.body.appendChild(tm);
  const tt = document.createElement('div'); tt.id = 'toast'; document.body.appendChild(tt);
}
const card = (cls, h) => `<section class="card ${cls || ''}">${h}</section>`;
const bar = (p, cls) => `<div class="bar"><i class="${cls || ''}" style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

// ---------- sheet (pop-up) and toast ----------
let _ask = null, _undo = null, toastT = null;
function showSheet(html) { const s = $('#sheet'); s.innerHTML = `<div class="sheet">${html}</div>`; s.style.display = 'flex'; }
function hideSheet() { const s = $('#sheet'); s.style.display = 'none'; s.innerHTML = ''; }
function closeSheet(v) { hideSheet(); if (_ask) { const r = _ask; _ask = null; r(!!v); } }
function ask(title, body, ok, danger, no) {
  return new Promise(res => { _ask = res; showSheet(`<h2>${esc(title)}</h2><p class="sub">${body}</p><button class="btn ${danger ? 'danger' : ''}" data-act="yes">${esc(ok || 'Yes')}</button><button class="btn ghost" data-act="no">${esc(no || 'Cancel')}</button>`); });
}
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="toastundo">Undo</button>' : ''}`; t.className = 'show'; _undo = undo || null;
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; _undo = null; }, undo ? 6000 : 2600);
}
const buzz = () => { try { navigator.vibrate && navigator.vibrate(25); } catch (e) { } };

// ---------- views ----------
function setupView() {
  return card('', `<h1>LevelUp</h1><h2>Connect your Google Sheet</h2><p class="sub">Open your Google Sheet, go to the <b>Connect</b> tab, copy the connection code and paste it below. You do this only once. After that everything you tap is saved there by itself.</p>
    <label>Connection code</label><textarea id="code" autocomplete="off" autocapitalize="off" placeholder="Paste the code here"></textarea>
    <div class="sub small" id="serr"></div>
    <button class="btn" data-act="connect">Connect</button><button class="btn ghost" data-act="skip">Skip for now</button>`);
}
function welcomeView() {
  return card('', `<h1>LevelUp</h1><p class="sub">Your 75 days start on the date you pick. Day 1 is that date.</p>
    <label>Day 1</label><input type="date" id="sd" value="${today()}"><div class="sub" id="sdbs">${bsTxt(today())}</div>
    <button class="btn" data-act="start">Start my 75 days</button>`);
}
function loadingView() { return `<div class="center"><h1>LevelUp</h1><p class="sub">Loading your data from Google Sheet…</p></div>`; }

function hero(S, T) {
  const dayN = Math.max(1, diff(T, S.start) + 1), left = diff(addDays(S.start, 74), T), b = toBS(T), d = parse(T), before = diff(T, S.start) < 0, rs = relDay(S.start, T);
  return `<div class="hero"><div class="sub">${FULLD[dow(T)]}</div>
    <h1>${b ? b.d + ' ' + BSM[b.m] + ' ' + b.y : nice(T)}</h1>
    <div class="sub">${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()} · ${before ? 'Day 1 starts ' + (rs === 'Today' || rs === 'Tomorrow' ? rs.toLowerCase() : rs) : 'Day ' + Math.min(dayN, 75) + ' of 75' + (left > 0 ? ' · ' + plural(left, 'day') + ' left' : '')}</div>${bar(before ? 0 : dayN / 75 * 100, 'b')}</div>`;
}
// ---------- target helpers ----------
function fitLevel(S, c) {            // where you stand NOW against the target
  const cy = S.cyc[c], last = first(cy.set, 0) + cy.off - 1;
  if (c === 'run') { const km = last < 0 ? 0.5 : RUN[Math.min(last, LAD.run - 1)][2]; return { now: km, pct: Math.round(km / 5 * 100), txt: km + ' km' }; }
  const p = Math.round(last < 0 ? 25 : pct(last)); return { now: p, pct: p, txt: p + '%' };
}
function studySteps(it) {
  const w = where(it);
  if (it.test) return [['Close the book', 'This is a closed-book test. No notes.'], ['Solve the test questions', 'Work on paper, exam style. Do not stop to look things up.'], ['Mark yourself honestly', 'Check every answer against the book.'], ['Redo every mistake', 'Write the correct method next to each one.']];
  if (it.unit === 'Revision') return [['Gather your formula sheets and past papers', 'Everything on the desk before you start.'], ['Solve the questions under time', 'Use a timer. Treat it like the real exam.'], ['Mark yourself', 'Note the topics where you lost marks.'], ['Fix the weak topics', 'Go back to those days in the Plan tab.']];
  return [[`Read ${w}`, 'Read slowly once. Underline definitions and formulas.'], ['Work the book examples', 'Cover the solution, try it yourself, then compare.'], ['Do the practice questions', 'Attempt every question. Mark the ones you could not solve.'], ['Write the key formulas on one page', 'This becomes your formula sheet for the exam.'], ['Re-try the marked questions', 'Finish the session by fixing the mistakes.']];
}
function weekStrip(S, T) {
  let st = T; while (dow(st) !== 0) st = addDays(st, -1);
  return `<div class="week">` + [0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(st, i), c = FIT.find(x => WEEK[x].includes(dow(d))), dn = S.log.some(x => x.cat !== 'edu' && x.date === d && !x.old), past = d < T && d >= S.start;
    return `<div class="wk ${dn ? 'dn' : d === T ? 'td' : ''}"><span>${DAYN[dow(d)]}</span><i>${ICON[c]}</i><b>${dn ? '✓' : past ? '–' : ''}</b></div>`; }).join('') + `</div>`;
}
function targetsCard(S, T) {
  const E = eduTask(S, T), lv = { run: fitLevel(S, 'run'), push: fitLevel(S, 'push'), pull: fitLevel(S, 'pull') }, sp = Math.round(S.edu.size / EDU_N * 100);
  const rows = [['📚 Study', sp, `${S.edu.size} of ${EDU_N} days`], ['🏃 Running', lv.run.pct, `${lv.run.txt} of 5 km`], ['💪 Pushups', lv.push.pct, lv.push.txt + ' of full routine'], ['🧗 Pullups', lv.pull.pct, lv.pull.txt + ' of full routine']];
  const overall = Math.round(rows.reduce((a, r) => a + r[1], 0) / 4);
  return `<h3 class="gh">Your targets · ${overall}%</h3>` + card('', rows.map(r => `<div class="line" style="border:0;padding:6px 0 0"><b>${r[0]}</b><span class="sub small">${r[2]}</span></div>${bar(r[1], r[0].includes('Study') ? 'b' : '')}`).join(''));
}
function streak(S, T) { const days = new Set(S.log.filter(x => x.cat === 'edu').map(x => x.date)); let d = days.has(T) ? T : addDays(T, -1), n = 0; while (days.has(d)) { n++; d = addDays(d, -1); } return n; }
const schedLine = t => t.achieved ? 'Target reached 🎯' : (t.behind > 0 ? `${plural(t.behind, 'session')} behind · finish ${nice(t.finish)}${t.late ? ' (' + plural(t.late, 'day') + ' late)' : ''}` : `On schedule · target by ${nice(t.finish)}`);
function ladderHtml(S, c) {
  const cy = S.cyc[c], k = first(cy.set, 0), L = LAD[c]; let h = '';
  for (let s = cy.off; s < L; s++) {
    const i = s - cy.off, dn = cy.set.has(i), cur = i === k, v = c === 'run' ? null : repsAt(c, s);
    const what = c === 'run' ? `${RUN[s][2]} km · ${RUN[s][0]}` : c === 'push' ? `${Math.round(pct(s))}% · ${v[0]} reps per set` : `${Math.round(pct(s))}% · ${v[0]} reps on pull-ups, ${v[4]} on inclined/dips, ${v[7]} s hang`;
    h += `<div class="rung ${dn ? 'dn' : cur ? 'cur' : ''}"><b>Session ${s + 1}${dn ? ' ✓' : cur ? ' ← you are here' : ''}</b><div class="sub small">${nice(nthSlot(c, cy.from, i))}</div><div>${esc(what)}</div></div>`;
  }
  return h + `<p class="sub small">Target: ${TARGET[c]}. After the last session you keep repeating the target level.</p>`;
}
function vToday(S, T) {
  const E = eduTask(S, T), tasks = FIT.map(c => fitTask(S, c, T));
  let h = hero(S, T) + weekStrip(S, T), shown = 0;
  if (SYNC === 'secret' || (SYNC === 'none' && !DB.cfg.offline)) h += `<div class="note bad" data-tab="set"><b>Not saving to Google Sheet</b><div class="sub">Tap here and paste your connection code.</div></div>`;
  if (E.complete) {
    h += card('', `<div class="chip blue">STUDY</div><div class="big2">🏆</div><h2>Education 100% complete 🎉</h2><p class="sub">You finished all ${EDU_N} study days. Congratulations, you are exam ready. Be proud of the discipline it took.</p><div class="alert w">Level up next: add new skills and self-help books to study. Ask Claude to build the upgrade whenever you are ready.</div>`); shown++;
  } else if (E.future) {
    h += card('', `<div class="chip blue">STUDY</div><h2>Moved to ${nice(E.ov.date)}</h2><p class="sub">${cap(E.ov.period)}. New finish date: ${nice(E.finish)}${E.late ? ' (' + plural(E.late, 'day') + ' late)' : ''}.</p><button class="btn ghost" data-act="clearres" data-c="edu">Bring it back to today</button>`); shown++;
  } else if (E.avail) {
    const it = E.item, sk = streak(S, T);
    h += card(E.behind > 0 ? 'bad' : '', `<div class="chip blue">STUDY · DAY ${E.d} OF 75</div>
      <h2>${esc(it.title)}</h2><div class="sub">${esc(it.unit)}</div>
      <p><b>${esc(where(it))}</b></p><p class="sub">${esc(it.what)}</p><p class="sub">About 2 hours${it.test ? ' · closed-book test' : ''}${sk ? ' · 🔥 ' + plural(sk, 'day') + ' streak' : ''}</p>
      <div class="chks">${studySteps(it).map((l, i) => { const on = (DB.checks[T + '|edu'] || []).includes(i); return `<button class="chk ${on ? 'on' : ''}" data-act="tick" data-c="edu" data-i="${i}"><span class="bx">${on ? '✓' : ''}</span><span><span class="t">${esc(l[0])}</span><small>${esc(l[1])}</small></span></button>`; }).join('')}</div>
      ${E.behind > 0 ? `<div class="alert">${plural(E.behind, 'day')} behind. Finish date moves from ${nice(E.deadline)} to ${nice(E.finish)}${E.late ? ' (' + plural(E.late, 'day') + ' late)' : ''}.</div>` : ''}
      <div class="tools"><button class="sm" data-act="focus">⏱ 25-minute focus timer</button></div>
      <div class="btns"><button class="btn" data-act="done" data-c="edu">Done</button><button class="btn ghost" data-act="resched" data-c="edu">Reschedule</button></div>`); shown++;
  }
  tasks.filter(t => t.today).forEach(t => {
    const c = t.c, d = t.d, ck = new Set(DB.checks[T + '|' + c] || []); shown++;
    h += card(t.behind > 0 && !t.achieved ? 'bad' : '', `<div class="chip green">WORKOUT${c === 'walk' && dow(T) === 6 ? ' · SATURDAY MUST' : ''}</div>
      <h2>${NAME[c]}</h2><p><b>${esc(d.title)}</b>${t.ov && t.ov.date === T ? ' <span class="sub">· this evening</span>' : ''}</p>
      ${d.sess ? `<div class="sub">Session ${d.sess} of ${d.of} · ${c === 'run' ? d.km + ' km of your 5 km target' : d.pct + '% of the full routine'}</div>${bar(d.pct)}<div class="sub small">${esc(d.nextTxt)}</div>` : ''}
      <div class="chks">${d.lines.map((l, i) => `<button class="chk ${ck.has(i) ? 'on' : ''}" data-act="tick" data-c="${c}" data-i="${i}"><span class="bx">${ck.has(i) ? '✓' : ''}</span><span><span class="t">${esc(l)}</span>${d.cues && d.cues[i] ? `<small>${esc(d.cues[i])}</small>` : ''}</span></button>`).join('')}</div>
      ${c === 'push' || c === 'pull' ? `<div class="tools"><button class="sm" data-act="rest" data-s="60">⏱ Rest 60 s</button><button class="sm" data-act="rest" data-s="90">⏱ Rest 90 s</button></div>` : ''}
      <div class="sub small" style="margin-top:12px">${esc(d.tip)}</div>
      ${t.achieved ? '<div class="alert w">Target reached 🎯 This keeps you at the final level.</div>' : ''}
      ${t.behind > 0 && !t.achieved ? `<div class="alert">${plural(t.behind, 'session')} missed.${t.late ? ' Target is now ' + plural(t.late, 'day') + ' after the deadline.' : ''}</div>` : ''}
      <div class="btns"><button class="btn green" data-act="done" data-c="${c}">Done</button><button class="btn ghost" data-act="resched" data-c="${c}">Reschedule</button></div>
      ${c !== 'walk' ? det('path-' + c, 'Your path to the target', ladderHtml(S, c), false) : ''}`);
  });
  if (!shown) h += card('', S.log.some(x => x.date === T) ? `<h2>All done for today 🎉</h2><p class="sub">Nice work. Rest, eat well, and see you next time.</p>` : diff(T, S.start) < 0 ? `<h2>Your plan starts ${nice(S.start)}</h2><p class="sub">Nothing is due before Day 1. Rest up and get ready.</p>` : `<h2>Nothing is due right now</h2><p class="sub">Check Coming up below.</p>`);
  // coming up
  const next = [];
  if (!E.complete && !(E.avail && !E.future)) { const w = E.future ? E.ov.date : (E.planned > T ? E.planned : addDays(T, 1)); next.push({ w, name: 'Study', sub: `Day ${E.d} · ${E.item.title}` }); }
  tasks.filter(t => !t.today).forEach(t => next.push({ w: t.due, name: NAME[t.c], sub: t.ov && t.ov.date >= T ? 'Moved · ' + t.ov.period : (t.d.sess ? `Session ${t.d.sess} of ${t.d.of} · ${t.c === 'run' ? t.d.km + ' km' : t.d.pct + '%'}` : '') }));
  next.sort((a, b) => a.w < b.w ? -1 : a.w > b.w ? 1 : 0);
  if (next.length) h += `<h3 class="gh">Coming up</h3>` + card('', next.slice(0, 4).map(x => `<div class="line"><div><b>${x.name}</b>${x.sub ? `<div class="sub small">${esc(x.sub)}</div>` : ''}</div><span class="when"><b>${relDay(x.w, T)}</b><span class="sub small">${adShort(x.w)}</span></span></div>`).join(''));
  h += targetsCard(S, T);
  return h;
}
function vPlan(S, T) {
  const E = eduTask(S, T);
  let h = `<h1>Plan</h1>`;
  h += card('', `<h2>Your week</h2><p class="sub">One workout a day. Study every day.</p>` + [1, 2, 3, 4, 5, 6, 0].map(d => { const c = FIT.find(x => WEEK[x].includes(d)); return `<div class="line"><span>${FULLD[d]}</span><b>${NAME[c]}</b></div>`; }).join(''));
  h += `<h3 class="gh">Path to your targets</h3>`;
  ['run', 'push', 'pull'].forEach(c => { const lv = fitLevel(S, c); h += det('plan-' + c, `${ICON[c]} ${NAME[c]} <span class="sub">· now ${lv.txt} → ${c === 'run' ? '5 km' : '100%'}</span>`, ladderHtml(S, c), false, 'card'); });
  h += det('plan-walk', `${ICON.walk} Walking <span class="sub">· 4 a week, Saturday a must</span>`, `<p class="sub">No deadline. Every walk has three parts:</p><div class="rung"><b>Warm-up</b> 3–5 min easy</div><div class="rung"><b>Brisk walk</b> 15–25+ min: breathing deeper, talking takes effort</div><div class="rung"><b>Cool-down</b> 2–5 min + light stretches</div>`, false, 'card');
  h += `<h3 class="gh">Study plan · 75 days</h3>`;
  UN.forEach(([unit]) => {
    const days = EDU.filter(x => x.unit === unit), dn = days.filter(x => S.edu.has(x.d)).length, cur = !E.complete && E.item.unit === unit;
    h += det('unit-' + unit, `${esc(unit)} <span class="sub">· ${dn} of ${days.length} done</span>`,
      days.map(x => `<div class="day ${S.edu.has(x.d) ? 'dn' : ''}"><b>Day ${x.d}${S.edu.has(x.d) ? ' ✓' : (!E.complete && E.d === x.d ? ' ← you are here' : '')}</b><div>${esc(x.title)}</div><div class="sub small">${esc(where(x))}</div></div>`).join(''), cur, 'card');
  });
  h += det('leftout', 'Left out on purpose', `<p class="sub">Polynomial and Quadratic equations (4.1, 4.2), Parabola (pages 152–171) and the extra topics after Section 5.6 are not in your EG 1103 SH syllabus list. Check with your college if unsure.</p>`, false, 'card');
  return h;
}
function vRemind(S, T) {
  const A = alerts(S, T);
  let h = `<h1>Reminders</h1><p class="sub">What you missed, moved or still have to do. A notification comes at ${t12(DB.cfg.r1)} and ${t12(DB.cfg.r2)} when something is pending.</p>`;
  if (!A.length) h += card('', `<h2>All clear 👍</h2><p class="sub">Nothing missed, nothing waiting.</p>`);
  [['missed', 'Missed'], ['moved', 'Moved'], ['today', 'Today']].forEach(([k, l]) => {
    const L = A.filter(a => a.kind === k); if (!L.length) return;
    h += `<h3 class="gh">${l}</h3>` + L.map(a => `<div class="note ${a.lvl}" data-tab="today"><b>${esc(a.title)}</b><div class="sub">${esc(a.text)}</div>${k === 'moved' ? `<button class="sm" style="margin-top:10px" data-act="clearres" data-c="${a.cat}">Cancel the move</button>` : ''}</div>`).join('');
  });
  return h + `<p class="sub small">Change the times in Settings.</p>`;
}
function vProg(S, T) {
  const E = eduTask(S, T), lv = { run: fitLevel(S, 'run'), push: fitLevel(S, 'push'), pull: fitLevel(S, 'pull') };
  const sp = Math.round(S.edu.size / EDU_N * 100), overall = Math.round((sp + lv.run.pct + lv.push.pct + lv.pull.pct) / 4);
  const dayN = Math.max(0, diff(T, S.start) + 1), left = Math.max(0, diff(addDays(S.start, 74), T));
  let h = `<h1>Progress</h1>`;
  h += card('', `<div class="chip blue">ALL TARGETS</div><div class="big2">${overall}%</div><div class="sub">of the way to your targets</div>${bar(overall, 'b')}<p class="sub small">Your starting point counts: 0.5 km of 5 km running, 25% of pushups and pullups, 0 of ${EDU_N} study days. ${dayN > 0 ? 'Day ' + Math.min(dayN, 75) + ' of 75' + (left ? ' · ' + plural(left, 'day') + ' left' : '') : 'Day 1 has not started yet'}.</p>`);
  const sk = streak(S, T);
  h += card('', `<div class="chip blue">📚 STUDY</div><div class="big">${S.edu.size}<span class="of"> of ${EDU_N} days · ${sp}%</span></div>${bar(sp, 'b')}<p class="sub">${E.complete ? 'Course complete 🎉' : E.behind > 0 ? plural(E.behind, 'day') + ' behind · finish ' + nice(E.finish) + (E.late ? ' (' + plural(E.late, 'day') + ' late)' : '') : 'On schedule · finish ' + nice(E.finish)}</p>${sk ? `<p class="sub">🔥 ${plural(sk, 'day')} study streak</p>` : ''}`);
  ['run', 'push', 'pull'].forEach(c => {
    const t = fitTask(S, c, T), l = lv[c];
    h += card('', `<div class="chip green">${ICON[c]} ${NAME[c].toUpperCase()}</div><div class="big">${l.pct}%<span class="of"> of target</span></div>${bar(l.pct)}
      <div class="kv"><span class="sub">Now</span><b>${c === 'run' ? l.txt + ' nonstop' : l.txt + ' of the full routine'}</b></div>
      <div class="kv"><span class="sub">Target</span><b>${TARGET[c]}</b></div>
      <div class="kv"><span class="sub">Sessions</span><b>${Math.min(t.done, t.need)} of ${t.need} done</b></div>
      <p class="sub" style="margin-bottom:0">${schedLine(t)}</p>` + det('prog-' + c, 'See the path', ladderHtml(S, c), false));
  });
  const wk = S.log.filter(x => x.cat === 'walk' && x.date > addDays(T, -7) && x.date <= T).length, all = S.log.filter(x => x.cat !== 'edu' && x.date > addDays(T, -7) && x.date <= T).length;
  let sat = T; while (dow(sat) !== 6) sat = addDays(sat, -1);
  const satTxt = sat < S.start ? 'Saturday walk: not yet' : S.log.some(x => x.cat === 'walk' && x.date === sat && !x.old) ? 'Last Saturday walk: ✓ done' : 'Last Saturday walk: missed';
  h += card('', `<div class="chip green">🚶 WALKING</div><div class="big">${wk}<span class="of"> of 4 walks this week</span></div>${bar(wk / 4 * 100)}<p class="sub">${satTxt}</p><p class="sub small">${plural(S.cyc.walk.set.size, 'walk')} in total · ${plural(all, 'workout')} in the last 7 days</p>`);
  const rec = [...S.log].reverse().slice(0, 10);
  h += `<h3 class="gh">Done so far</h3>` + card('', rec.length ? rec.map(x => `<div class="line"><div><b>${x.cat === 'edu' ? 'Study · Day ' + x.n : NAME[x.cat]}</b><div class="sub small">${nice(x.date)}</div></div>${x.date === T && !x.old ? `<button class="sm" data-act="undo" data-c="${x.cat}" data-n="${x.n}">Undo</button>` : ''}</div>`).join('') : `<p class="sub">Nothing done yet. Your finished tasks will appear here.</p>`);
  return h;
}
const friendly = m => /wrong key|secret/i.test(m) ? 'The connection code was not accepted.' : /busy/i.test(m) ? 'Google is busy for a moment.' : /old version/i.test(m) ? 'Your Google script is the old version.' : /timed out/i.test(m) ? 'Google took too long to answer.' : /bad reply/i.test(m) ? 'Google showed a web page instead of your script.' : /fetch|network|failed|load/i.test(m) ? 'Could not reach Google.' : 'Something went wrong.';
function pillState() {
  if (!DB.cfg.token) return ['bad', 'Not connected'];
  if (SYNC === 'secret') return ['bad', 'Reconnect needed'];
  if (SYNC === 'busy') return ['warn', 'Saving…'];
  if (SYNC === 'ok') return ['ok', '✓ Saved'];
  return navigator.onLine === false ? ['warn', 'Offline · saves later'] : ['warn', 'Not saved · retrying'];
}
function paintPill() { const p = $('#pill'); if (!p) return; const [c, t] = pillState(); p.className = 'pill ' + c; p.textContent = t; }
function syncInfo() {
  if (!DB.cfg.token) return { cls: 'bad', text: 'Not connected', sub: 'Paste your connection code once. After that LevelUp saves everything to your Google Sheet by itself.' };
  if (SYNC === 'secret') return { cls: 'bad', text: 'Connection code not accepted', sub: 'Copy the code again from the Connect tab of your Google Sheet and paste it here.' };
  if (SYNC === 'busy') return { cls: 'warn', text: 'Saving…', sub: 'Sending your latest taps to the Sheet.' };
  if (SYNC === 'ok') return { cls: 'ok', text: '✓ Saved automatically', sub: 'Last saved at ' + clock(DB.lastSync) + '. Every tap goes to your Google Sheet by itself.' };
  const off = navigator.onLine === false;
  return { cls: 'warn', text: off ? 'No internet' : 'Not saved yet', sub: off ? 'Your taps are safe on this phone. They are saved to the Sheet when you are back online.' : friendly(DB.syncErr || '') + ' Your taps are safe on this phone and LevelUp tries again every 2 minutes.', detail: DB.syncErr, retry: true };
}
function vSet(S, T) {
  const si = syncInfo(), form = `<label>Connection code</label><textarea id="code" autocomplete="off" autocapitalize="off" placeholder="Paste the code here"></textarea><button class="btn" data-act="saveSecret">Save</button>`;
  let h = `<h1>Settings</h1>`;
  h += card('', `<h2>Google Sheet</h2><div class="stat ${si.cls}">${si.text}</div><p class="sub">${si.sub}</p>${si.detail ? `<p class="sub small">Details: ${esc(si.detail)}</p>` : ''}${si.retry ? '<button class="btn ghost" data-act="retry">Try again now</button>' : ''}` + (!DB.cfg.token || SYNC === 'secret' ? form : `<button class="btn ghost" data-act="secretSheet">Change connection code</button>`) + (DB.cfg.url ? `<button class="btn ghost" data-act="diag">Check connection</button>` : ''));
  h += card('', `<h2>Your 75 days</h2><p><b>Day 1: ${nice(S.start)}</b></p><p class="sub">Finish line: ${nice(addDays(S.start, 74))}</p><button class="btn ghost" data-act="changeStart">Change Day 1</button>`);
  const on = NPERM === 'granted';
  h += card('', `<h2>Reminders</h2><div class="stat ${on ? 'ok' : 'warn'}">${on ? '✓ Notifications are on' : NPERM === 'denied' ? 'Notifications are blocked' : 'Notifications are off'}</div>
    <div class="row2"><div><label>Morning</label><input type="time" id="r1" value="${DB.cfg.r1}"><div class="sub small" id="r1t">${t12(DB.cfg.r1)}</div></div><div><label>Evening</label><input type="time" id="r2" value="${DB.cfg.r2}"><div class="sub small" id="r2t">${t12(DB.cfg.r2)}</div></div></div>
    ${on ? '' : `<button class="btn" data-act="perm">Allow notifications</button>`}<button class="btn ghost" data-act="test">Send me a test</button>
    ${NPERM === 'denied' ? '<p class="sub small">Blocked: open phone Settings → Apps → LevelUp → Notifications and switch them on.</p>' : ''}
    <p class="sub small">${esc(DB.notifStatus || '')}</p><p class="sub small">If reminders do not appear: phone Settings → Apps → LevelUp → Battery → Unrestricted.</p>`);
  h += card('', `<h2>Restart an exercise</h2><p class="sub">After you reach the target, or lose track, start a new 75-day round at an easier level.</p>` +
    ['run', 'push', 'pull'].map(c => `<div class="line"><b>${NAME[c]}</b><span style="display:flex;gap:8px"><button class="sm" data-act="reset" data-c="${c}" data-l="beginner">Beginner</button><button class="sm" data-act="reset" data-c="${c}" data-l="intermediate">Middle</button></span></div>`).join(''));
  return h + `<p class="sub small" style="text-align:center">LevelUp v6 · saved to your own Google Sheet</p>`;
}
function render() {
  const S = reduce(), T = today(), app = $('#app'), nav = $('#nav');
  if (!S.start) {
    nav.style.display = 'none';
    app.innerHTML = BOOTING ? loadingView() : (!DB.cfg.token && !DB.cfg.offline ? setupView() : welcomeView());
    return;
  }
  nav.style.display = '';
  const y = window.scrollY, same = LASTTAB === TAB; LASTTAB = TAB;
  app.innerHTML = ({ today: vToday, plan: vPlan, remind: vRemind, prog: vProg, set: vSet })[TAB](S, T);
  if (same) window.scrollTo(0, y);
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === TAB));
  const n = alerts(S, T).filter(a => a.kind !== 'today').length, bd = $('#b-remind'); if (bd) bd.textContent = n || '';
  schedSoon();
}
function safeRender() { const a = document.activeElement; if (a && /INPUT|TEXTAREA/.test(a.tagName)) return; render(); }

// ---------- actions ----------
document.addEventListener('click', ev => {
  if (ev.target.id === 'sheet') { closeSheet(false); return; }
  const b = ev.target.closest('[data-act],[data-tab]'); if (!b) return;
  if (b.dataset.act) { act(b.dataset.act, b.dataset); return; }
  TAB = b.dataset.tab; render(); window.scrollTo(0, 0); if (TAB === 'set') refreshPerm();
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'sd' || t.id === 'nd') { const el = $('#' + t.id + 'bs'); if (el) el.textContent = bsTxt(t.value); }
  else if (t.id === 'r1' || t.id === 'r2') { if (t.value) { DB.cfg[t.id] = t.value; save(); schedSoon(); const el = $('#' + t.id + 't'); if (el) el.textContent = t12(t.value); toast('Reminder time saved'); } }
});
document.addEventListener('toggle', ev => { const d = ev.target; if (d && d.dataset && d.dataset.key) OPEN[d.dataset.key] = d.open; }, true);
let RS = null;
async function act(a, d) {
  const S = reduce(), T = today(), c = d.c;
  if (a === 'yes') return closeSheet(true);
  if (a === 'no' || a === 'close') return closeSheet(false);
  if (a === 'toastundo') { const u = _undo; _undo = null; $('#toast').className = ''; if (u) u(); return; }
  if (a === 'start') return addEvent({ type: 'start', date: $('#sd').value || T });
  if (a === 'retry') { toast('Trying now…'); const ok = await sync(); return toast(ok ? '✓ Saved' : 'Still not saved. Will keep trying.'); }
  if (a === 'changeStart') return showSheet(`<h2>Change Day 1</h2><p class="sub">Your finished tasks stay. The whole schedule moves to the new date.</p><label>New Day 1</label><input type="date" id="nd" value="${S.start}"><div class="sub" id="ndbs">${bsTxt(S.start)}</div><button class="btn" data-act="saveStart">Save new Day 1</button><button class="btn ghost" data-act="close">Cancel</button>`);
  if (a === 'saveStart') { const v = $('#nd') && $('#nd').value; if (!v) return toast('Pick a date first'); hideSheet(); if (v !== S.start) { addEvent({ type: 'start', date: v, override: true }); toast('Day 1 changed ✓'); } return; }
  if (a === 'skip') { DB.cfg.offline = true; save(); return render(); }
  if (a === 'secretSheet') return showSheet(`<h2>Change connection code</h2><p class="sub">Copy the code from the Connect tab of your Google Sheet and paste it here.</p><label>Connection code</label><textarea id="code2" autocomplete="off" autocapitalize="off" placeholder="Paste the code here"></textarea><button class="btn" data-act="saveSecret2">Save</button><button class="btn ghost" data-act="close">Cancel</button>`);
  if (a === 'diag') return diag();
  if (a === 'tick') { const key = T + '|' + c, L = DB.checks[key] || [], i = Number(d.i), at = L.indexOf(i); if (at >= 0) L.splice(at, 1); else L.push(i); DB.checks[key] = L; Object.keys(DB.checks).forEach(k => { if (diff(T, k.split('|')[0]) > 14) delete DB.checks[k]; }); save(); buzz(); return render(); }
  if (a === 'rest') return startTimer(Number(d.s), 'Rest', 'rest');
  if (a === 'focus') return startTimer(1500, 'Focus', 'focus');
  if (a === 'tstop') return stopTimer();
  if (a === 'connect' || a === 'saveSecret' || a === 'saveSecret2') {
    const raw = ((a === 'saveSecret2' ? $('#code2') : $('#code')) || { value: '' }).value.trim(); if (!raw) { toast('Paste your connection code first'); return; }
    const cd = parseCode(raw);
    if (!cd) { const e = $('#serr'); if (e) e.textContent = 'This does not look like the connection code. It has a long link starting with https://script.google.com and a long key.'; toast('That is not the connection code'); return; }
    if (a === 'saveSecret2') hideSheet();
    DB.cfg.url = cd.url; DB.cfg.token = cd.key; DB.cfg.offline = false; save(); toast('Connecting…');
    const ok = await sync(true);
    if (ok) toast('Connected ✓'); else if (SYNC === 'secret') { const e = $('#serr'); if (e) e.textContent = 'The code was not accepted. Copy it again from the Connect tab.'; toast('Code not accepted'); }
    else toast('Could not reach Google. Check internet.');
    return render();
  }
  if (a === 'done') {
    const ft = c === 'edu' ? null : fitTask(S, c, T), n = c === 'edu' ? eduTask(S, T).d : ft.k;
    if ((c === 'edu' ? S.edu : S.cyc[c].set).has(n)) return;
    if (ft) {
      if (c === 'run' && ft.step >= LAD.run - 1 && !ft.achieved && !(await ask('The target run', 'Did you run <b>5 km nonstop in 30:00 or less</b>?', 'Yes, I did it 🎯', false, 'Not yet'))) return;
      const tk = (DB.checks[T + '|' + c] || []).length, tot = ft.d.lines.length;
      if (tk > 0 && tk < tot && !(await ask('Not everything is ticked', `You ticked ${tk} of ${tot} lines. Count this session as done?`, 'Yes, it is done', false, 'Go back'))) return;
    }
    addEvent({ type: 'done', cat: c, n, date: T }); buzz();
    return toast('Done ✓', () => addEvent({ type: 'undo', cat: c, n, date: T }));
  }
  if (a === 'undo') {
    if (await ask('Undo this?', `${c === 'edu' ? 'Study · Day ' + d.n : NAME[c]} will go back to “not done”.`, 'Yes, undo')) addEvent({ type: 'undo', cat: c, n: Number(d.n), date: T });
    return;
  }
  if (a === 'clearres') { addEvent({ type: 'resched', cat: c, date: '', period: '' }); return toast('Back to the normal schedule'); }
  if (a === 'resched') {
    const tm = addDays(T, 1);
    RS = { c, opts: [[T, 'evening', 'Later today (evening)'], [tm, 'morning', 'Tomorrow morning'], [tm, 'evening', 'Tomorrow evening']] };
    return showSheet(`<h2>Move ${c === 'edu' ? 'today’s study' : NAME[c]} to…</h2>` + RS.opts.map((o, i) => `<button class="btn ghost" data-act="pick" data-i="${i}">${o[2]}</button>`).join('') + `<button class="btn ghost" data-act="close" style="border:0;color:var(--mu)">Cancel</button>`);
  }
  if (a === 'pick') {
    const o = RS && RS.opts[Number(d.i)]; if (!o) return; const rc = RS.c; hideSheet();
    if (rc === 'edu' && o[0] > T) {
      const E = eduTask(S, T), nf = addDays(o[0], EDU_N - E.done - 1), late = diff(nf, E.deadline);
      if (late > 0 && !(await ask('Warning: you will be late', `Your target finish: <b>${nice(E.deadline)}</b><br>After this move: <b>${nice(nf)}</b> (${plural(late, 'day')} late)<br><br>Every day lost makes it harder to be ready for the exam.`, 'Move anyway', true))) return;
    }
    addEvent({ type: 'resched', cat: rc, date: o[0], period: o[1] }); return toast('Moved ✓');
  }
  if (a === 'reset') {
    if (await ask(`Restart ${NAME[c]}?`, `A new 75-day round at <b>${d.l}</b> level starts today.`, 'Yes, restart', true)) addEvent({ type: 'reset', cat: c, level: d.l, date: T });
    return;
  }
  if (a === 'perm') {
    const LN = nativeLN();
    if (LN) { try { const r = await LN.requestPermissions(); NPERM = r.display; } catch (e) { } await scheduleNative(); render(); }
    else if ('Notification' in window) { const p = await Notification.requestPermission(); NPERM = p === 'granted' ? 'granted' : p; render(); }
    return;
  }
  if (a === 'test') {
    const LN = nativeLN();
    try {
      if (LN) { await LN.schedule({ notifications: [{ id: 99, title: 'LevelUp', body: 'Test: your reminders work ✓', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] }); toast('Test comes in 5 seconds. You can leave the app.'); }
      else if ('Notification' in window && Notification.permission === 'granted') { new Notification('LevelUp', { body: 'Test: your reminders work ✓' }); }
      else toast('Allow notifications first');
    } catch (e) { toast('Test failed: ' + (e.message || e)); }
  }
}

// ---------- timers ----------
function startTimer(sec, label, kind) {
  stopTimer(true); TIM = { end: Date.now() + sec * 1000, kind };
  const el = $('#timer'); el.innerHTML = `<span>⏱ ${label} <b id="tm">${Math.floor(sec / 60)}:${pad(sec % 60)}</b></span><button data-act="tstop">Stop</button>`; el.className = 'show';
  clearInterval(timI); timI = setInterval(paintTimer, 500);
  if (kind === 'focus') { const LN = nativeLN(); if (LN) LN.schedule({ notifications: [{ id: 98, title: 'LevelUp', body: 'Focus time is over. Take a 5-minute break ☕', schedule: { at: new Date(TIM.end), allowWhileIdle: true } }] }).catch(() => { }); }
  toast(kind === 'focus' ? 'Focus timer started: 25 minutes' : 'Rest timer started');
}
function stopTimer(quiet) {
  const k = TIM && TIM.kind; clearInterval(timI); TIM = null; const el = $('#timer'); if (el) el.className = '';
  if (k === 'focus') { const LN = nativeLN(); if (LN) LN.cancel({ notifications: [{ id: 98 }] }).catch(() => { }); }
}
function paintTimer() {
  if (!TIM) return; const left = Math.ceil((TIM.end - Date.now()) / 1000);
  if (left <= 0) { const k = TIM.kind; clearInterval(timI); TIM = null; $('#timer').className = ''; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { } toast(k === 'focus' ? 'Focus done. Take a 5-minute break ☕' : 'Rest over. Next set 💪'); return; }
  const el = $('#tm'); if (el) el.textContent = Math.floor(left / 60) + ':' + pad(left % 60);
}

// ---------- automatic Google Sheet sync ----------
let syncing = false, syncStart = 0, syncT = null;
function setSync(v) { SYNC = v; paintPill(); }
const unsent = () => DB.events.some(e => !DB.sent[e.id]);
function syncSoon() { clearTimeout(syncT); if (DB.cfg.token && unsent()) setSync('busy'); syncT = setTimeout(() => sync(), 500); }
const HDR = { 'Content-Type': 'text/plain;charset=utf-8' };
function pageHint(x) {
  const s = String(x == null ? '' : x), ti = s.match(/<title[^>]*>([^<]*)<\/title>/i);
  const txt = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return ((ti && ti[1].trim() ? ti[1].trim() + ' · ' : '') + txt).slice(0, 110) || s.replace(/\s+/g, ' ').slice(0, 70);
}
function parseCode(v) {
  const m = String(v || '').match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/); if (!m) return null;
  const k = (String(v).replace(m[0], ' ').match(/[A-Za-z0-9]{24,}/) || [])[0]; return k ? { url: m[0], key: k } : null;
}
function parseJson(x) { if (x && typeof x === 'object') return x; try { return JSON.parse(x); } catch (e) { throw new Error('bad reply: ' + pageHint(x)); } }
async function fetchText(url, opt) {
  opt = opt || {}; let e1, e2;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
  try { const r = await fetch(url, Object.assign({}, opt, { signal: ctl.signal })); return await r.text(); }
  catch (e) { e1 = e && e.name === 'AbortError' ? 'timed out' : (e && e.message) || 'network error'; }
  finally { clearTimeout(to); }
  const CH = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.CapacitorHttp;     // second route: the phone's own network layer
  if (CH && CH.request) {
    try { const r = await CH.request({ url, method: opt.method || 'GET', headers: opt.headers || {}, data: opt.body, connectTimeout: 20000, readTimeout: 20000 }); return typeof r.data === 'string' ? r.data : JSON.stringify(r.data); }
    catch (e) { e2 = (e && e.message) || String(e); }
  }
  throw new Error(e1 + (e2 ? ' · phone route: ' + e2 : ''));
}
async function viaPost(body) { return parseJson(await fetchText(DB.cfg.url, { method: 'POST', headers: HDR, body })); }
async function viaGet(p) {        // second route: the same message as a plain web address, a few records at a time
  const evs = (p.events || []).slice(); let j = null;
  do {
    const chunk = evs.splice(0, 4), q = Object.assign({}, p, { events: chunk, snapshot: evs.length ? null : p.snapshot });
    j = parseJson(await fetchText(DB.cfg.url + '?d=' + encodeURIComponent(JSON.stringify(q)), { method: 'GET' }));
    if (!j || !j.ok) return j;
  } while (evs.length);
  return j;
}
async function callSheet(p) {
  let e1;
  try { const j = await viaPost(JSON.stringify(p)); if (j && (j.ok === false || typeof j.cursor === 'number')) return j; e1 = new Error('old version of the Google script'); }
  catch (e) { e1 = e; }
  if (navigator.onLine === false) throw e1;
  try { const j = await viaGet(p); if (j && j.ok && typeof j.cursor !== 'number') throw new Error('old version of the Google script. Paste the new Code.gs and deploy a New version'); return j; }
  catch (e2) { throw /old version/.test(e2.message) ? e2 : (/bad reply/.test(e1.message) ? e1 : e2); }
}
async function diag() {
  if (!DB.cfg.url) return toast('Connect first');
  toast('Checking Google…');
  let body;
  try {
    const j = parseJson(await fetchText(DB.cfg.url + '?ping=1', { method: 'GET' }));
    body = j && j.ok ? `<div class="stat ok">✓ Google script found</div><p class="sub">${j.v >= 2 ? 'It is the new version. Saving should work.' : 'But it is the OLD version. Paste the new Code.gs and deploy a <b>New version</b>.'}</p>` : `<div class="stat bad">Script answered with a problem</div><p class="sub">${esc((j && j.error) || 'unknown')}</p>`;
  } catch (e) {
    const m = String(e.message || e);
    body = /bad reply/.test(m) ? `<div class="stat bad">Google showed a web page</div><p class="sub">It says: “${esc(m.replace(/^bad reply: /, ''))}”</p><p class="sub">This usually means the link in your connection code is not a live deployment, or access is not set to <b>Anyone</b>. Open your script → Deploy → Manage deployments and check.</p>` : `<div class="stat warn">Could not reach Google</div><p class="sub">${esc(m)}. Check your internet and try again.</p>`;
  }
  showSheet(`<h2>Connection check</h2>${body}<button class="btn" data-act="close">OK</button>`);
}
async function sync() {
  if (!DB.cfg.token) { setSync('none'); return false; }
  if (syncing && Date.now() - syncStart < 30000) return false;
  syncing = true; syncStart = Date.now(); let ok = false;
  if (unsent() || SYNC !== 'ok') setSync('busy');
  try {
    const S = reduce(), T = today(), events = DB.events.filter(e => !DB.sent[e.id]);
    const snap = S.start ? { ts: new Date().toISOString(), alerts: alerts(S, T).map(a => a.title + ': ' + a.text) } : null;
    const j = await callSheet({ token: DB.cfg.token, device: DB.dev, cursor: DB.cursor, events, snapshot: snap });
    if (!j || !j.ok) throw new Error((j && j.error) || 'server error');
    if (typeof j.cursor !== 'number') throw new Error('old version of the Google script');
    events.forEach(e => DB.sent[e.id] = 1);
    const have = new Set(DB.events.map(e => e.id));
    (j.events || []).forEach(e => { if (e && e.id) { if (!have.has(e.id)) { DB.events.push(e); have.add(e.id); } DB.sent[e.id] = 1; } });
    DB.cursor = j.cursor; DB.lastSync = Date.now(); DB.syncErr = ''; SYNC = 'ok'; ok = true;
  } catch (err) { const m = String(err.message || err); DB.syncErr = m; SYNC = /wrong key|wrong secret/i.test(m) ? 'secret' : 'offline'; }
  finally { syncing = false; BOOTING = false; save(); paintPill(); safeRender(); }
  return ok;
}
window.addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); sync(); scheduleNative(); paintTimer(); } });
setInterval(() => { if (!document.hidden) sync(); }, 120000);

// ---------- reminders (native Android alarms; browser fallback) ----------
const nativeLN = () => (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications) || null;
let schedT = null;
function schedSoon() { clearTimeout(schedT); schedT = setTimeout(scheduleNative, 1200); }
async function refreshPerm() {
  const LN = nativeLN();
  try { if (LN) NPERM = (await LN.checkPermissions()).display; else if ('Notification' in window) NPERM = Notification.permission; } catch (e) { }
  if (TAB === 'set') safeRender();
}
function notifBody(S, T) { return alerts(S, T).filter(a => a.kind !== 'moved' && a.short).map(a => a.short).join(' · '); }
async function scheduleNative() {
  const LN = nativeLN(); if (!LN) return;
  try {
    const S = reduce(); if (!S.start) return;
    let p = await LN.checkPermissions(); NPERM = p.display;
    if (String(p.display).startsWith('prompt') && !DB.askedPerm) { DB.askedPerm = 1; save(); p = await LN.requestPermissions(); NPERM = p.display; }
    if (NPERM !== 'granted') { DB.notifStatus = 'Notifications are off, so no reminders can be shown.'; save(); return; }
    await LN.cancel({ notifications: Array.from({ length: 40 }, (_, i) => ({ id: i + 1 })) });
    const T = today(), body = notifBody(S, T), list = []; let id = 1;
    for (let i = 0; i < 10; i++) {
      for (const k of ['r1', 'r2']) {
        const [h, m] = DB.cfg[k].split(':').map(Number), at = parse(addDays(T, i)); at.setHours(h, m, 0, 0);
        if (at <= new Date()) continue;
        if (i === 0 && !body) continue;       // everything for today is done: stay quiet
        list.push({ id: id++, title: 'LevelUp', body: i === 0 ? body : 'Open LevelUp to see today’s study and workout.', schedule: { at, allowWhileIdle: true } });
      }
    }
    if (list.length) await LN.schedule({ notifications: list });
    DB.notifStatus = list.length ? `${plural(list.length, 'reminder')} planned. Next: ${FULLD[list[0].schedule.at.getDay()]} ${clock(list[0].schedule.at)}.` : 'Nothing pending, so no reminders are planned.';
    save();
  } catch (e) { DB.notifStatus = 'Could not plan reminders: ' + (e && e.message || e); save(); }
  if (TAB === 'set') safeRender();
}
function tick() {   // browser only
  if (nativeLN()) return;
  const S = reduce(); if (!S.start) return;
  const T = today(), n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
  ['r1', 'r2'].forEach(k => {
    const key = T + k, [h, m] = DB.cfg[k].split(':').map(Number), t = h * 60 + m, body = notifBody(S, T);
    if (nm >= t && nm - t < 180 && !DB.shown[key]) { DB.shown[key] = 1; save(); if (body && 'Notification' in window && Notification.permission === 'granted') new Notification('LevelUp', { body }); }
  });
}
setInterval(tick, 30000);

let LASTDAY = today();
setInterval(() => { const T = today(); if (T !== LASTDAY) { LASTDAY = T; render(); } }, 30000);

// ---------- boot ----------
buildShell(); paintPill();
if ('serviceWorker' in navigator && !window.Capacitor) navigator.serviceWorker.register('sw.js').catch(() => { });
refreshPerm(); render(); sync(); tick(); scheduleNative();
