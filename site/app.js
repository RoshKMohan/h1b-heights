{
const $ = id => document.getElementById(id), money = v => '$' + Math.round(v).toLocaleString('en-US');
const get = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAME = ['Below Level 1', 'Level 1', 'Level 2', 'Level 3', 'Level 4'], COLOR = ['--l0', '--l1', '--l2', '--l3', '--l4'].map(v => getComputedStyle(document.documentElement).getPropertyValue(v).trim()), NONE = '#e3e8e5';
const RISE = [1, 4, 9, 15, 23], rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255), INKS = [...COLOR.map(rgb), rgb(NONE)];
const hours = 2080;

let map, jobs, areas, home, byCode, counties; // home: county id -> wage area number
let job = null, title = '', pay = 0, sure = false, alts = [], example = false, future = false, wages = [], picked = -1, work = -1, workName = '', workLabel = '', focus = -1, high = 0, arrive = 0, only = -1;
let mode = 'level', filed = null, firms = null, country = false, tab = 'all', more = false; // the map can show wage levels, who files for H-1Bs, or who probably skips the lottery
const files = {};

// ---- the rules ----
// Four yearly amounts for a wage area, or one amount where the government publishes no levels
function today([a, b]) {
  const yearly = a < 0, k = yearly ? 1 : hours / 100; a = Math.abs(a);
  if (!b) return [Math.round(a * k)];
  const part = m => Math.floor((2 * (a * 3 + (b - a) * m) + 3) / 6); // evenly spaced, rounded the way the government does
  return [a, part(1), part(2), b].map(v => Math.round(v * k)); // the yearly figures as published
}
// Today level 1 is the average of the lowest-paid third and level 4 the average of the rest (about the 17th and 67th percentiles).
// From February 9 they become the 34th and 88th percentiles, with levels 2 and 3 evenly spaced between them (91 FR 82032).
// Pay follows a bell curve on a log scale, so today's two averages give its shape and the new points can be read from it.
const area = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), p = 0.3989423 * Math.exp(-x * x / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }; // under a bell curve
const THIRD = -0.4307, done = new WeakMap();
function later(w) {
  if (done.has(w)) return done.get(w); const four = today(w); let out = four;
  if (four.length > 3) {
    let lo = 0, hi = 2.5; for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2, low = area(THIRD - s); if ((1 - low) / 2 / low < four[3] / four[0]) lo = s; else hi = s; }
    const middle = four[0] / (3 * area(THIRD - lo)) / Math.exp(lo * lo / 2), a = middle * Math.exp(-0.4125 * lo), d = middle * Math.exp(1.175 * lo);
    out = [a, a + (d - a) / 3, d - (d - a) / 3, d].map(Math.round);
  }
  done.set(w, out); return out;
}
const levels = (a, soon = future, from = wages) => { const w = from[a]; return w ? (soon ? later(w) : today(w)) : null; };
const reach = (four, p) => (!four || four.length < 4 ? -1 : four.reduce((n, v, i) => (p >= v ? i + 1 : n), 0)); // 0 below level 1, -1 no levels

// ---- the picture ----
// ---- the answer, in plain words ----
let tally = 0;
const CHANCE = [0, 15, 31, 46, 61]; // percent, projected by the Department of Homeland Security in its final rule (90 FR 60864)
const entries = l => (l === 4 ? 'all 4 lottery entries' : `${l} lottery ${l === 1 ? 'entry' : 'entries'}`), MORE = ['', 'first', 'second', 'third', 'fourth'];
const say = (head, then = '', facts = [], codes = false) => { $('count').textContent = head.replace(/Level (\d)/g, 'Level\u00a0$1'); $('then').textContent = then; $('facts').className = codes ? 'codes' : ''; $('facts').innerHTML = facts.map(f => `<li>${f}</li>`).join(''); };
// today and February 9, next to each other: each one is also the switch for the map
function both(a, la, ta, b, lb, tb) {
  const one = (on, name, head, l, note) => `<button type="button" data-when="${on}" id="w-${on}" aria-pressed="${(on === 'new') === future}"><small>${name}</small><b>${head}</b><span class="dots" aria-hidden="true">${[1, 2, 3, 4].map(k => `<i class="${k <= l ? 'on' : ''}"></i>`).join('')}</span><span>${note}</span></button>`;
  $('both').innerHTML = one('now', 'Today', a, la, ta) + one('new', 'Feb 9 estimate', b, lb, tb); $('both').hidden = false;
}
function answer(sum, lv, sweep) {
  cancelAnimationFrame(tally); $('both').hidden = true;
  if (work >= 0) {
    const c = counties[work], f = levels(c.area), l = c.level, other = reach(levels(c.area, !future), pay), facts = [];
    if (!sure && alts.length > 1) { // the likely job codes may give different answers: say so
      const each = alts.map(a => ({ ...a, l: reach(levels(c.area, future, a.w), pay), m: reach(levels(c.area, !future, a.w), pay) })), ls = each.map(e => e.l).filter(v => v >= 0), lo = Math.min(...ls), hi = Math.max(...ls);
      if (ls.length && lo !== hi) return say(`In ${workName}, you're ${lo ? `between Level ${lo} and Level ${hi}` : hi === 1 ? 'at Level 1 or below it' : `somewhere from below Level 1 to Level ${hi}`}`, 'It depends on the job code your employer uses. Ask them, or pick the one that fits your duties:',
        each.sort((p, q) => q.l - p.l).map(e => `<button data-code="${e.code}" id="f${e.code}"><span>${esc(e.name)}</span><b>${e.l < 0 ? 'No levels' : e.l ? `Level ${e.l}${future ? '' : `, about ${CHANCE[e.l]}%`}` : 'Below Level 1'}${e.m < 0 ? '' : `<small>${future ? 'Today' : 'From Feb 9'}: ${e.m ? `Level ${e.m}` : 'below Level 1'}</small>`}</b></button>`), true);
      if (ls.length === each.length) facts.push(`The same under all <b>${each.length} likely job codes</b>`);
    }
    if (!f) return say(`No wage is published for this job in ${workName}`);
    if (l < 0) return say(`In ${workName}, the government publishes one figure: ${money(f[0])}`, 'There are no levels for this job here. Ask your employer how they would register it.');
    if (sure && alts.length > 1) { const ls = alts.map(a => reach(levels(c.area, future, a.w), pay)).filter(v => v >= 0), lo = Math.min(...ls), hi = Math.max(...ls), n = v => (v ? `Level ${v}` : 'below Level 1'); if (ls.length > 1 && lo !== hi) facts.push(`With other likely job codes: <b>${n(lo)} to ${n(hi)}</b>`); }
    if (l < 4) facts.unshift(l ? `<b>${money(f[l] - pay)} more</b> a year gets you a ${MORE[l + 1]} entry${future ? '' : `, about ${CHANCE[l + 1]}%`}` : `Level 1 starts at <b>${money(f[0])}</b> for this job here`); else facts.push(pay > f[3] ? `<b>${money(pay - f[3])}</b> above the Level 4 line` : 'Exactly on the Level 4 line');
    const now = future ? other : l, then = future ? l : other;
    both(now ? `Level ${now}` : 'Below Level 1', now, now ? `${now} ${now === 1 ? 'entry' : 'entries'}, about ${CHANCE[now]}%` : 'Under the usual minimum', then ? `Level ${then}` : 'Below Level 1', then, then ? `${then} ${then === 1 ? 'entry' : 'entries'}` : 'Under the usual minimum');
    return say((l ? `In ${workName}, you're at Level ${l}` : `In ${workName}, ${money(pay)} is below Level 1`) + (future ? ' from February 9' : ' today'),
      !l ? 'The required wage is usually at least Level 1. Ask your employer which job code and wage they plan to use.' : future ? `That would mean ${entries(l)}. These levels are our estimate.` : `The government projected about a ${CHANCE[l]}% chance. Real chances may be higher.`, facts);
  }
  let best = 4; while (best > 0 && !sum[best]) best--;
  const count = n => `${demo ? 'This' : 'Your'} offer reaches Level ${best} in ${n.toLocaleString('en-US')} ${n === 1 ? 'county' : 'counties'}`;
  const top = BIG.map(c => byCode[c]).filter(a => a !== undefined && lv[a] > 0).map(a => ({ a, l: lv[a], ease: pay / levels(a)[3] })).sort((p, q) => q.l - p.l || q.ease - p.ease)[0];
  const facts = top ? [`Best of the big job markets: <b>${esc(short(areas[top.a][1]))}</b>, Level\u00a0${top.l}`] : [];
  if (sure && alts.length > 1) facts.push('Your employer picks the job code. Another one can change this.');
  if (!best) return say(sum[5] > sum[0] ? 'No wage levels are published for this job' : `${money(pay)} is below Level 1 everywhere for this job`);
  const far = areas.map((_, a) => reach(levels(a, !future), pay)), each = [0, 0, 0, 0, 0]; for (const c of counties) if (far[c.area] >= 0) each[far[c.area]]++; let top2 = 4; while (top2 > 0 && !each[top2]) top2--;
  const tile = (b, n) => [b ? `Level ${b}` : 'Below Level 1', b, b ? `at best, in ${n.toLocaleString('en-US')} ${n === 1 ? 'county' : 'counties'}` : 'in every county'], x = tile(best, sum[best]), y = tile(top2, each[top2]); both(...(future ? [...y, ...x] : [...x, ...y]));
  say(count(sum[best]), demo ? 'Add your own job and salary to see your result.' : 'Add where the job is to see your own chances.', facts);
  if (sweep && !matchMedia('(prefers-reduced-motion:reduce)').matches) { const t0 = performance.now(), run = t => { const k = Math.min(1, Math.max(0, t - t0) / 1500); $('count').textContent = count(Math.round(sum[best] * (1 - (1 - k) ** 3))); if (k < 1) tally = requestAnimationFrame(run); }; tally = requestAnimationFrame(run); }
}
function show(sweep) {
  const ready = job && pay > 0;
  $('todo').hidden = $('to-todo').hidden = true; $('cities').hidden = !ready; if (!ready) $('hiring').hidden = $('mode').hidden = $('chip').hidden = true; $('skip').hidden = !ready; $('both').hidden = $('next').hidden = !ready; $('keep').hidden = !ready || demo; $('kept').textContent = ''; $('legend').hidden = !ready; $('example').hidden = !example; if (example) { $('sample').textContent = `Example: ${title}, ${money(pay)} a year`; $('mine').textContent = demo ? 'Use my own offer' : 'Clear it and use my offer'; } $('try').hidden = !!ready || !jobs; if (ready) $('need').hidden = true;
  $('drag').style.setProperty('--at', Math.max(0, Math.min(100, ((demo ? 0 : pay) - 40000) / 2600)) + '%');
  if (!ready) {
    cancelAnimationFrame(tally); map?.paint(counties.map(c => { c.level = -2; return [...rgb('#d3e0d9'), 1.8]; }), sweep); $('cards').innerHTML = '';
    return say(job ? 'Now add your salary' : pay ? 'Now add your job title' : 'Your result will appear here', 'Add your job title and salary, and we will show your wage level and your chances.');
  }
  const lv = areas.map((_, a) => reach(levels(a), pay)), sum = [0, 0, 0, 0, 0, 0];
  const cells = counties.map(c => { let l = lv[c.area]; sum[l < 0 ? 5 : l]++; c.level = l; if (mode !== 'level') l = heat(c.area) || -1; const dim = only >= 0 && l !== only, k = INKS[l < 0 ? 5 : l], m = dim ? k.map((v, i) => v * 0.18 + [0.93, 0.95, 0.94][i] * 0.82) : k; if (focus >= 0) { // up close: the chosen wage area stands up, the rest sinks and fades but keeps its color
      if (c.area === counties[focus].area) return [...k, 2.6 + high * (0.05 + 0.014 * Math.max(0, l))];
      return [...k.map((v, i) => v * 0.5 + [0.93, 0.95, 0.94][i] * 0.5), l < 0 ? 0.5 : l ? 1.8 + l * 0.2 : 1];
    }
    return [...m, l < 0 ? 0.5 : dim ? 1.8 : RISE[l]]; });
  map?.paint(cells, sweep);
  let best = 4; while (best > 0 && !sum[best]) best--;
  answer(sum, lv, sweep); help(); remember();
  const most = Math.max(...sum); $('mode').hidden = false; if (mode === 'level') {
  $('levels').innerHTML = [4, 3, 2, 1, 0, 5].filter(l => l < 5 || sum[5]).map(l => `<button data-l="${l}" id="lv${l}" aria-pressed="${only === l}" ${l === 5 || !sum[l] ? 'disabled' : ''}><i ${l ? `style="background:${l === 5 ? NONE : COLOR[l]}"` : 'class="hatch"'}></i><span>${l === 5 ? 'No levels' : NAME[l]}</span><span class="track"><b style="width:${sum[l] / most * 100}%;background:${l === 5 ? '#c4cfca' : l ? COLOR[l] : '#cfc3b1'}"></b></span><em>${sum[l].toLocaleString('en-US')}</em></button>`).join('');
  $('levels-name').textContent = 'Across the US'; } else key();
  document.querySelectorAll('#mode button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.mode === mode); b.disabled = b.dataset.mode !== 'level' && !filed; }); $('chip').hidden = only < 0; if (only >= 0) $('chip').innerHTML = `Showing ${only ? NAME[only] : 'below Level 1'} only <b>Show all</b>`;
  markets(lv); hiring();
  pin(); cards();
}
const short = s => { const [c, st] = s.split(', '); return c.split(/[-/]/)[0] + (st ? ', ' + st.split('-')[0] : ''); };

// ---- who files for H-1B workers: from the Labor Department's list of every approved filing for a new hire, October 2025 to September 2026 ----
const STEPS = { work: [1, 10, 50, 200], skip: [1, 3, 10, 30] }, near = a => filed?.at[a], heat = a => { const r = near(a), n = r ? r[mode === 'skip' ? 2 : 0] : 0; return STEPS[mode].filter(s => n >= s).length; };
const crowd = a => { const r = near(a), n = r ? r[mode === 'skip' ? 3 : 1] : 0; return n ? `${n.toLocaleString('en-US')} ${mode === 'skip' ? (n === 1 ? 'employer' : 'employers') : n === 1 ? 'company' : 'companies'}` : 'No filings'; };
async function loadFirms(code) {
  const g = code.slice(0, 2); filed = null;
  try { firms ||= await get('employers.json'); const all = await (files['s' + g] ||= get(`s${g}.json`).catch(e => { delete files['s' + g]; throw e; })); if (job === code) { filed = all[code] || { us: [0, 0, 0, 0, []], at: {} }; show(false); } } catch { if (job === code) { filed = false; if (mode !== 'level') mode = 'level'; show(false); } }
}
function setMode(m) { if (m !== 'level' && !filed) return; mode = m; only = -1; tab = m === 'skip' ? 'skip' : 'all'; more = false; show(false); }
function key() {
  const s = STEPS[mode], n = [0, 0, 0, 0, 0]; areas.forEach((_, a) => n[heat(a)]++); const top = Math.max(...n);
  $('levels-name').textContent = mode === 'skip' ? 'Filings by likely lottery-exempt employers' : 'Filings for new hires'; 
  $('levels').innerHTML = [4, 3, 2, 1, 0].map(k => `<p><i style="background:${k ? COLOR[k] : NONE}"></i><span>${k === 4 ? `${s[3]} or more` : k ? (s[k] - 1 === s[k - 1] ? s[k - 1] : `${s[k - 1]} to ${s[k] - 1}`) : 'None'}</span><span class="track"><b style="width:${n[k] / top * 100}%;background:${k ? COLOR[k] : '#c4cfca'}"></b></span><em>${n[k]}</em></p>`).join('') + '<small>The number of wage areas in each group</small>';
}
const areaName = a => { const n = areas[a][1]; return /nonmetro/i.test(n) ? n.replace(/ nonmetropolitan area/i, '') : `the ${short(n).split(',')[0].replace('Urban ', '')} area`; };
function hiring() {
  const box = $('hiring'); box.hidden = false;
  if (!filed) { $('h-title').textContent = 'Companies that filed H-1Bs'; $('h-sum').textContent = filed === false ? 'The list of companies did not load. Refresh the page to try again.' : 'Loading the companies…'; $('h-list').innerHTML = $('h-tabs').innerHTML = $('h-note').textContent = ''; $('h-more').hidden = $('h-wide').hidden = true; return; }
  const i = focus >= 0 ? focus : work, a = i >= 0 && !country ? counties[i].area : -1, r = (a < 0 ? filed.us : near(a)) || [0, 0, 0, 0, []], place = a < 0 ? 'the US' : areaName(a), skip = tab === 'skip', what = named(job);
  $('h-title').textContent = `Companies that filed H-1Bs for ${what} in ${place}`;
  $('h-sum').textContent = r[0] ? `${r[1].toLocaleString('en-US')} ${r[1] === 1 ? 'company' : 'companies'} made ${r[0].toLocaleString('en-US')} approved ${r[0] === 1 ? 'filing' : 'filings'} for new hires, from October 2025 to September 2026.${!sure && alts.length > 1 ? ' Another job code can change this list.' : ''}` : 'No company filed for a new hire in this job here, from October 2025 to September 2026.';
  $('h-tabs').innerHTML = [['all', 'All companies', r[1]], ['skip', 'Likely skip the lottery', r[3]]].map(([k, t, n]) => `<button type="button" data-tab="${k}" id="t-${k}" aria-pressed="${k === tab}">${t} <span>${n.toLocaleString('en-US')}</span></button>`).join('');
  const f = a < 0 ? null : levels(a), tags = t => (t & 3 && !skip ? '<i class="yes">Likely skips the lottery</i>' : '') + (t & 4 ? '<i>Mostly places people at client sites</i>' : ''), count = n => `${n.toLocaleString('en-US')} ${n === 1 ? 'filing' : 'filings'}`;
  const list = r[4].filter(e => !skip || firms.names[e[0]][1] & 3), few = innerWidth < 1020 ? 5 : 10, size = more ? 99 : few, line = ([e, n, pay2]) => { const [name, t = 0] = firms.names[e], l = pay2 && f ? reach(f, pay2 * 100) : -1; return `<li><b>${esc(name)}</b>${tags(t)}<p>${count(n)}${pay2 ? `, ${n === 1 ? 'offering' : 'usually from about'} ${money(pay2 * 100)}${l < 0 ? '' : l ? ` (Level ${l}${future ? ' from Feb 9' : ''})` : ' (below Level 1)'}` : ''}</p></li>`; };
  const extra = skip && a >= 0 ? (firms.skip[a] || []).filter(([e]) => !list.some(x => x[0] === e)).slice(0, 8) : [];
  $('h-list').innerHTML = (list.length ? `<ul>${list.slice(0, size).map(line).join('')}</ul>` : skip && r[0] ? `<p class="none">No likely exempt employer filed for this job here.</p>` : '') + (extra.length ? `<h3>${list.length ? 'Also here' : 'Here'}, hiring for other jobs</h3><ul>${extra.map(([e, n]) => `<li><b>${esc(firms.names[e][0])}</b><p>${count(n)} for other jobs</p></li>`).join('')}</ul>` : '');
  $('h-more').hidden = list.length <= few; $('h-more').textContent = more ? 'Show fewer' : `Show the top ${list.length}`; $('h-wide').hidden = i < 0; $('h-wide').textContent = country ? `Back to ${areaName(counties[i].area)}` : 'See the whole US';
  $('h-note').textContent = skip ? 'Universities, and nonprofit or government research groups, can usually file at any time of year. The government does not publish a list. We guess from the name and industry, so ask the employer if they are "cap-exempt".' : 'A filing means the company got approval to seek an H-1B worker. It does not prove that someone was hired, or that the company will sponsor you.';
}

// ---- the big job markets, in one band for each level ----
const FEW = 9, open = new Set(); // bands that show all their cities
function markets(lv) {
  const all = BIG.map(c => byCode[c]).filter(a => a !== undefined).map(a => { const f = levels(a), l = lv[a]; return { a, l, name: short(areas[a][1]), mine: work >= 0 && counties[work].area === a, gap: l >= 0 && l < 4 ? f[l] - pay : l === 4 ? f[3] - pay : 0 }; });
  const band = l => all.filter(m => m.l === l).sort((p, q) => q.mine - p.mine || p.gap - q.gap), has = [4, 3, 2, 1, 0].filter(l => band(l).length), top = has[0], n = top === undefined ? 0 : band(top).length;
  const names = n ? band(top).map(m => m.name.split(',')[0]) : [];
  $('m-title').textContent = `Where ${money(pay)} goes furthest${future ? ' from February 9' : ''}`;
  $('m-sum').textContent = !n ? 'The government publishes no levels for this job in the big job markets.' : top === 0 ? `None of the ${all.length} biggest job markets reaches Level 1 with this offer.`
    : has.length === 1 ? `All ${n} of the biggest job markets put you at Level ${top}.` : `Your best level in a big job market is Level ${top}, in ${n > 3 ? `${n} of ${all.length} cities` : names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]}.`;
  $('m-code').textContent = !sure && alts.length > 1 ? `Shown for ${named(job)}. Another job code can change this.` : '';
  $('bands').innerHTML = [4, 3, 2, 1, 0, -1].map(l => {
    const b = band(l), few = innerWidth < 1020 ? 5 : FEW, long = b.length > few + 2, more = long && !open.has(l); if (!b.length && (l < 1 || l < top)) return '';
    const head = `<div class="lv ${l === 0 ? 'hatch' : ''}" style="${l === 0 ? '' : `background:${l < 0 ? NONE : COLOR[l]};`}color:${l > 2 ? '#fff' : '#10231f'}"><h3>${l < 0 ? 'No levels' : NAME[l]}</h3><p>${l > 0 ? `${'<i></i>'.repeat(l)} ${l} ${l === 1 ? 'entry' : 'entries'}${future ? '' : `<br>about ${CHANCE[l]}% chance`}` : l ? 'One figure published' : 'Pay is too low here'}</p></div>`;
    if (!b.length) return `<li class="empty">${head}<p class="none">No big job market reaches Level ${l} with this offer.</p></li>`;
    return `<li>${head}<div><p class="how">${b.length} ${b.length === 1 ? 'city' : 'cities'}${l >= 0 && l < 4 ? `, with the raise you'd need for Level ${l + 1}` : ''}</p><ul>${b.slice(0, more ? few : 99).map(m => `<li><button data-a="${m.a}" class="${m.mine ? 'mine' : ''}"><b>${esc(m.name)}${m.mine ? '<em>Your job</em>' : ''}</b>${l >= 0 && l < 4 ? `<span>+${money(m.gap)}</span>` : ''}</button></li>`).join('')}</ul>${long ? `<button class="link" data-band="${l}" id="band${l}" aria-expanded="${!more}">${more ? `Show all ${b.length} cities` : 'Show fewer'}</button>` : ''}</div></li>`;
  }).join('');
}

function cards() {
  if (!job || !pay) { $('cards').innerHTML = ''; return; }
  const old = [...document.querySelectorAll('.card')].map(c => c.dataset.i);
  $('cards').innerHTML = (innerWidth < 1020 ? [picked, work] : [work, picked]).filter((i, k, s) => i >= 0 && s.indexOf(i) === k).map(i => {
    const c = counties[i], f = levels(c.area), l = c.level, top = `<header><div><h3>${esc(c.name)}</h3><p class="area">Wage area: ${esc(areas[c.area][1])}${!sure && alts.length > 1 ? `<br><b>Shown for ${esc(named(job))}</b>` : ''}</p></div><button class="x" data-x="${i}" aria-label="Close ${esc(c.name)}">×</button></header>`;
    let body;
    if (!f) body = `<p class="next">The government publishes no wage for this job here.</p>`;
    else if (l < 0) body = `<p class="big">${money(f[0])}</p><p class="next">The government publishes one figure here, not four levels. Ask your employer how they would register it.</p>`;
    else {
      const lo = Math.min(f[0] * 0.82, pay), hi = Math.max(f[3] * 1.12, pay), at = v => (v - lo) / (hi - lo) * 100, cut = [lo, ...f, hi], p = at(pay);
      body = `<p class="big">${NAME[l]}</p><p class="odds" role="img" aria-label="${l} of 4 lottery entries${future ? '' : `, about ${CHANCE[l]} percent`}">${l ? [1, 2, 3, 4].map(k => `<i class="${k <= l ? 'on' : ''}"></i>`).join('') + `<span>${l} ${l === 1 ? 'entry' : 'entries'}${future ? '' : `, about ${CHANCE[l]}%`}</span>` : '<span style="margin:0">Under the lowest level for this job here</span>'}</p>
      <div class="ladder" aria-hidden="true"><div class="bar">${cut.slice(1).map((v, k) => `<b style="width:${at(v) - at(cut[k])}%" ${k ? `class="" ` : 'class="hatch" '}></b>`).join('')}</div><div class="you ${p < 16 ? 'l' : p > 84 ? 'r' : ''}" style="left:${p}%"><span>${money(pay)}</span></div></div>
      <table>${f.map((v, k) => `<tr class="${k + 1 === l ? 'at' : ''}"><td>${NAME[k + 1]}</td><td>${money(v)}</td></tr>`).join('')}</table>
      <p class="next">${l === 4 ? 'You are at the top level here.' : `<b>${money(Math.ceil(f[l] - pay))} more</b> a year reaches Level\u00a0${l + 1}.`}${future ? ' Estimated levels.' : ''}</p>`;
    }
    if (l >= 0) { const o = reach(levels(c.area, !future), pay); body += `<p class="when">${future ? 'Today' : 'From February 9'}: <b>${o ? `Level ${o}` : 'below Level 1'}</b>${future ? '' : ' (estimate)'}</p>`; }
    { const r = near(c.area); if (r) body += `<button class="who" data-who="${i}">${r[1].toLocaleString('en-US')} ${r[1] === 1 ? 'company' : 'companies'} filed for this job here</button>`; }
    const both = work >= 0 && picked >= 0 && picked !== work, wl = both ? counties[work].level : -1;
    if (both && i === work) body += `<button class="slim" data-see="${i}"><span><b>Your job: ${esc(c.name)}</b>${l > 0 ? `Level ${l}${future ? '' : `, about ${CHANCE[l]}%`}` : l ? 'No levels published' : 'Below Level 1'}</span><u>Go there</u></button>`;
    if (both && i === picked && l >= 0 && wl >= 0) body += `<p class="vs">${l === wl ? 'The same level as' : `<b>${Math.abs(l - wl) === 1 ? 'One level' : `${['', '', 'Two', 'Three', 'Four'][Math.abs(l - wl)]} levels`} ${l > wl ? 'higher' : 'lower'}</b> than`} your job in ${esc(workName)}.</p>`;
    return `<article class="card${both && i === work ? ' second' : ''}" data-i="${i}" style="${old.includes(String(i)) && performance.now() > arrive ? 'animation:none' : `animation-delay:${Math.max(0, arrive - performance.now()) | 0}ms`}">${top}${body}${i === work ? '<p class="mine">Your job location. Choose another county to compare.</p>' : `<button class="pin" data-pin="${i}">My job is here</button>`}</article>`;
  }).join('');
  document.querySelectorAll('.ladder .bar').forEach(b => [...b.children].forEach((x, k) => { if (k) x.style.background = COLOR[k]; }));
}
function pick(i, fly) { picked = i; map?.mark(picked, work); if (i >= 0 && fly) visit(i, innerWidth >= 1020 ? (work >= 0 && work !== i && innerWidth > 1180 ? 630 : 320) : 0); cards(); }
// ---- going there ----
function visit(i, right) {
  if (!map) return; focus = i; only = -1; country = more = false; const c = counties[i];
  high = map.go(i, counties.filter(q => q.area === c.area).map(q => q.i), right); arrive = performance.now() + (innerWidth >= 1020 ? 1500 : 0); $('home').hidden = false; pin(); loadCities(); show(false);
}
function depart(home = true) { if (focus < 0) return home && map?.home(); focus = -1; pin(); if (home) map?.home(); else map?.leave(); show(false); }
// the sign that stands over the county
function pin() {
  const p = $('pin'); p.hidden = focus < 0 || !job || !pay; if (p.hidden) return; const c = counties[focus], l = c.level, big = Array.isArray(cities) && cities.find(q => q.c === c), town = focus === work && workLabel && !/County|Parish|Region|Borough/.test(workLabel) ? workLabel.split(',')[0] : big && big.size >= 40 ? big.n : c.name.split(',')[0];
  const html = `<b>${esc(town)}</b><span>${mode !== 'level' ? crowd(c.area) : l > 0 ? `Level ${l} <em>${[1, 2, 3, 4].map(k => `<i class="${k <= l ? 'on' : ''}" style="--k:${k}"></i>`).join('')}</em>` : l ? 'No levels published' : 'Below Level 1'}</span>`; if (p.dataset.html !== html) { p.dataset.html = html; p.firstElementChild.innerHTML = html; }
}

// ---- choosing a job ----
const parse = s => s.split(';').map(v => { const p = v && v.split(',').map(Number); if (p && p.length < 2) p.push(0); return p; });
const load = code => { const g = code.slice(0, 2); files[g] ||= get(`w${g}.json`).catch(e => { delete files[g]; throw e; }); return files[g].then(all => parse(all[code])); };
const named = c => jobs.find(j => j[0] === c)[1];
// the page opens on an example, so the map is alive before anyone types. The form stays empty, and the example goes away at the first real answer.
let demo = false, opening = false;
function endDemo() { opening = false; if (!demo) return; demo = example = false; job = null; title = ''; alts = []; pay = 0; only = picked = -1; mode = 'level'; tab = 'all'; if (focus >= 0) { depart(); $('home').hidden = true; } map?.mark(-1, work); }
async function openExample() { opening = true; await choose(TITLES['Software Engineer'].split(' ')[0], 'Software Engineer', true, true); }
async function choose(code, name, certain = false, sample = false) {
  if (!sample) endDemo();
  const more = (TITLES[name] || code).split(' '); if (!more.includes(code)) more.unshift(code); let got;
  try { got = await Promise.all(more.map(load)); } catch { $('code').textContent = 'The wages did not load. Check your connection and try again.'; return; }
  if (sample) { if (!opening || job || pay) return; opening = false; demo = example = true; pay = 120000; }
  const fresh = job !== code; job = code; if (fresh || !filed) loadFirms(code); title = name; sure = certain || more.length < 2; if (!demo) $('job').value = name;
  alts = more.map((c, i) => ({ code: c, name: named(c), w: got[i] })); wages = got[more.indexOf(code)];
  $('code').textContent = demo ? '' : more.length < 2 || sure ? `Counted as ${named(code)} (${code})` : `${more.length} job codes could fit. The map shows ${named(code)}.`;
  $('matches').hidden = demo || more.length < 2;
  $('matches').innerHTML = more.length < 2 ? '' : `<p>Do you know the job code?</p><button type="button" data-code="" id="c-any" aria-pressed="${!sure}">Not sure</button>` + alts.map(a => `<button type="button" data-code="${a.code}" id="c${a.code}" aria-pressed="${sure && a.code === code}">${esc(a.name)}</button>`).join('') + '<p class="care"><b>Your employer picks this code, not you.</b> It depends on your real duties. Ask which one they plan to use before you count on a result.</p>';
  show(fresh);
}
// ---- next steps, for anyone whose result is not already strong ----
const ASK = () => `Hi, I have a question about H-1B sponsorship for the ${title} role. Could you tell me which occupation (SOC) code and wage level you expect to use on my registration? Also, is the company cap-exempt, or would I go through the lottery? Thank you.`;
function help() {
  if (work < 0) return; const c = counties[work], f = levels(c.area), l = c.level, unsure = !sure && alts.length > 1, all = unsure ? alts.map(a => reach(levels(c.area, future, a.w), pay)) : [l], split = new Set(all).size > 1;
  if (Math.min(...all, reach(levels(c.area, !future), pay)) > 2) return; // at level 3 or 4, today and from February
  const up = f && l >= 0 && l < 4 ? f[l] : 0, steps = [
    [split ? 'Ask which job code they will use' : 'Ask how they plan to register you', `${split ? 'It decides your level here.' : 'The code and level are their choice, based on your real duties.'} Here is a message you can send.`, true],
    split || !up ? ['Then talk about pay', 'Once you know the code, choose it above to see the salary for the next level.']
      : (up - pay) / pay > 0.2 ? [`Know the next number: ${money(up)}`, `That is where Level ${l + 1} starts here${future ? ' (estimate)' : ''}. It is a big jump from ${money(pay)}, so the other steps may help you more.`]
        : [`Ask about ${money(up)}`, `${money(up - pay)} more a year would put you at Level ${l + 1}${future ? ' (estimate)' : ''}. Mention that number when you discuss the offer.`],
    ['Look at employers who skip the lottery', 'Universities, nonprofits affiliated with them, and nonprofit or government research organizations can usually file any time of year. The term to search for is "cap-exempt".'],
    ['Find out how many tries you have', "The lottery runs once a year. If you're on OPT, a STEM degree may give you extra time to work and more than one try. Your school's international office can check."],
  ];
  document.querySelector('#todo ol').innerHTML = steps.map(([h, p, ask]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p>${ask ? '<button id="copy">Copy the message</button>' : ''}</li>`).join('');
  $('todo').hidden = $('to-todo').hidden = false; $('skip').hidden = true; // the third step says the same
}
$('to-todo').addEventListener('click', () => { $('todo').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); $('todo').focus({ preventScroll: true }); });
$('todo').addEventListener('click', async e => { const b = e.target.closest('#copy'); if (!b) return; try { await navigator.clipboard.writeText(ASK()); b.textContent = 'Copied'; } catch { const p = document.createElement('p'); p.textContent = ASK(); p.style.cssText = 'margin-top:10px;padding:12px;background:#fff;border-radius:8px;user-select:all'; b.replaceWith(p); } });
const settleCode = c => choose(c || TITLES[title].split(' ')[0], title, !!c);
function findJobs(q) {
  const raw = q.toLowerCase().trim(), list = raw.split(/[\s,/]+/).filter(Boolean), full = list.map(w => SHORT[w] || w).join(' '), core = full.split(' ').filter(w => !RANK.has(w)).join(' ');
  for (const s of new Set([full, core, raw])) { const r = s && matchJobs(s); if (r?.length) return r; }
  const loose = new Map(); for (const w of core.split(' ').filter(w => w.length > 3)) for (const r of matchJobs(w).slice(0, 5)) loose.set(r.label, r); // at least something close
  return [...loose.values()];
}
function matchJobs(s) {
  const words = s.split(/\s+/), hit = t => { t = t.toLowerCase(); return t === s ? 0 : t.startsWith(s) ? 1 : words.every(w => t.split(/[^a-z0-9+]+/).some(x => x.startsWith(w))) ? 2 : 9; };
  const out = Object.entries(TITLES).map(([t, c]) => [hit(t) === 2 ? 1.2 : hit(t), t, c.split(' ')[0], '']);
  for (const [c, t, , also] of jobs) { let h = hit(t) + 0.5, via = ''; if (h > 9) for (const a of also.split('|')) if (a && hit(a) < 9) { h = 3; via = a; break; } if (c.startsWith(s) && s.length > 2) h = 0; out.push([h, t, c, via]); }
  return out.filter(o => o[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 30).map(([, t, c, via]) => { const many = (TITLES[t] || '').split(' ').length; return { label: t, note: via ? `Includes ${via}` : many > 1 ? `${many} possible job codes` : TITLES[t] ? named(c) : 'Official job category', use: () => choose(c, t) }; });
}
let towns = null; // the town list is only fetched when someone uses the place box
const states = Object.fromEntries(STATE.split(',').map(s => [s.slice(0, 2), s.slice(3).toLowerCase()]));
const flat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bst\.? /g, 'saint ').replace(/['.]/g, '');
const loadTowns = () => (towns ||= get('places.json').then(rows => { const at = Object.fromEntries(counties.map(c => [c.id, c])); return rows.map(r => { const [n, st, f, p] = r.split('|'); return { n, st, c: at[f], key: flat(n), size: +p }; }); }).catch(() => (towns = null, [])));
let zips = null; const loadZips = () => (zips ||= get('zips.json').catch(() => (zips = null, {})));
async function findPlaces(q) {
  if (/^\s*\d/.test(q)) { const z = q.trim().slice(0, 5); if (!/^\d{5}$/.test(z)) return []; const all = await loadZips(), id = Object.keys(all).find(k => all[k].includes(z)), c = id && counties.find(c => c.id === id); return c ? [{ label: `ZIP ${z}`, note: c.name, use: () => settle(c.i, `ZIP ${z}`) }] : []; }
  const all = await loadTowns(), s = flat(q).replace(/[\s,]+/g, ' ').trim(), nick = NICK[s], out = [];
  let name = s, st = ''; for (const [ab, full] of Object.entries(states)) for (const end of [ab.toLowerCase(), full]) if (s.endsWith(' ' + end) && s.length - end.length > 2) { name = s.slice(0, -end.length - 1).trim(); st = ab; }
  if (nick) { if (nick[0] === 'c') { const c = counties.find(c => c.id === nick.slice(1)); out.push({ label: q.trim().replace(/\b[a-z]/g, m => m.toUpperCase()) + ', NY', note: c.name, use: function () { settle(c.i, this.label); } }); } else { const a = byCode[nick]; if (a !== undefined) out.push({ label: areas[a][1], note: 'Metro area', use: () => settle(mainOf(a), hub(a)) }); } }
  areas.forEach((a, i) => { if (!/nonmetro/.test(a[1]) && !(nick && byCode[nick] === i) && flat(a[1]).split(/, |[-/]/).some(p => p.startsWith(name)) && (!st || a[1].split(', ')[1]?.includes(st))) out.push({ label: a[1], note: 'Metro area', rank: flat(a[1]).startsWith(name) ? (BIG.includes(a[0]) ? 0 : 1) : 3, use: () => settle(mainOf(i), hub(i)) }); });
  out.sort((p, r) => (p.rank ?? -1) - (r.rank ?? -1)); out.splice(6);
  const near = all.filter(t => t.key.startsWith(name) && (!st || t.st === st)).sort((a, b) => (a.key !== name) - (b.key !== name) || b.size - a.size || a.key.length - b.key.length).slice(0, 14);
  const exact = near.length && near[0].key === name && !out.some(o => (o.rank ?? -1) <= 1) ? near.splice(0, near.filter(t => t.key === name).length) : [], town = t => ({ label: `${t.n}, ${t.st}`, note: t.c.name, use: () => settle(t.c.i, `${t.n}, ${t.st}`) });
  const words = name.split(' '), cs = counties.filter(c => (!st || c.name.endsWith(st)) && words.every(w => flat(c.name).split(/[^a-z]+/).some(x => x.startsWith(w)))).map(c => ({ c, own: flat(c.name).split(',')[0].replace(/ (county|parish|borough)$/, '') === name.replace(/ (county|parish)$/, ''), metro: /nonmetro/.test(areas[c.area][1]) ? 2 : BIG.includes(areas[c.area][0]) ? 0 : 1 })).sort((a, b) => b.own - a.own || a.metro - b.metro).slice(0, 10).map(({ c, own, metro }) => ({ label: c.name, note: 'County', first: own && !metro || / (county|parish)$/.test(name), use: () => settle(c.i) }));
  const famous = all.some(t => t.key === name && t.size > 500 && (!st || t.st === st)) || out.some(o => (o.rank ?? -1) <= 0), lead = famous ? [] : cs.filter(c => c.first); // a county of a big metro beats a small town of the same name
  const once = new Set();
  return [...lead, ...(nick ? out : []), ...exact.map(town), ...(nick ? [] : out), ...near.map(town), ...cs.filter(c => !lead.includes(c))].filter(o => !once.has(o.label) && once.add(o.label));
}
const mainOf = a => { const main = areas[a][1].split(/[-,/]/)[0].toLowerCase(), all = counties.filter(c => c.area === a), known = { 'new york': 'New York County, NY', atlanta: 'Fulton County, GA', chicago: 'Cook County, IL', houston: 'Harris County, TX', seattle: 'King County, WA', boston: 'Suffolk County, MA', austin: 'Travis County, TX', 'san jose': 'Santa Clara County, CA', miami: 'Miami-Dade County, FL', phoenix: 'Maricopa County, AZ', detroit: 'Wayne County, MI', minneapolis: 'Hennepin County, MN', washington: 'District of Columbia, DC', charlotte: 'Mecklenburg County, NC', raleigh: 'Wake County, NC', portland: 'Multnomah County, OR', tampa: 'Hillsborough County, FL', pittsburgh: 'Allegheny County, PA', nashville: 'Davidson County, TN', indianapolis: 'Marion County, IN', columbus: 'Franklin County, OH', cleveland: 'Cuyahoga County, OH', cincinnati: 'Hamilton County, OH', 'kansas city': 'Jackson County, MO', 'san antonio': 'Bexar County, TX', 'st. louis': 'St. Louis city, MO', baltimore: 'Baltimore city, MD' }[main]; const c = all.find(c => c.name === known) || all.find(c => c.find.startsWith(main)) || all[0]; return c ? c.i : -1; };
const land = a => { const go = () => pick(mainOf(a), true); if (innerWidth < 1020) $('stage').scrollIntoView({ behavior: 'smooth' }); if (scrollY > 200) setTimeout(go, 420); else go(); }; // let the page reach the map first
// the place where the job is: it stays marked, and the sentence under the map is about it
const hub = a => { const n = areas[a][1]; return /nonmetro/i.test(n) ? '' : `${/^Winston-Salem/.test(n) ? 'Winston-Salem' : n.split(/[-,/]/)[0].replace('Urban ', '')}, ${n.split(', ').pop().split('-')[0]}`; }; // the main city of a metro area
function settle(i, label) { endDemo(); work = i; const a = i >= 0 ? areas[counties[i].area][1] : ''; workLabel = i < 0 ? '' : label || counties[i].name; workName = i < 0 ? '' : label && label !== hub(counties[i].area) ? label.split(',')[0] : /nonmetro/.test(a) ? counties[i].name : `the ${hub(counties[i].area).split(',')[0]} area`; $('place').value = workLabel; if (picked === i) picked = -1; if (i >= 0) visit(i, innerWidth >= 1020 ? 320 : 0); else depart(); map?.mark(picked, work); show(false); }

function combo(id, find, idle) {
  const box = $(id), list = $(id + '-list'); let items = [], at = 0, typed = false, turn = 0;
  const close = () => { list.hidden = true; box.setAttribute('aria-expanded', false); box.removeAttribute('aria-activedescendant'); };
  const focus = k => { at = k; [...list.children].forEach((li, i) => li.setAttribute('aria-selected', i === at)); const li = list.children[at]; if (li?.id) { box.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } };
  const open = async () => { if (!jobs) return; const me = ++turn, q = typed ? box.value.trim() : '', got = q ? await find(q) : idle(); if (me !== turn) return; items = got; list.innerHTML = items.length ? items.map((o, i) => `<li role="option" id="${id}-o${i}" data-k="${i}">${esc(o.label)}<small>${esc(o.note)}</small></li>`).join('') : q ? `<li class="none">${id === 'job' ? 'No match yet. Try a simpler title, such as "engineer".' : /^\s*\d{1,4}$/.test(q) ? 'Keep typing the ZIP code.' : /remote|hybrid|home|wfh/i.test(q) ? 'Working remotely? Use the city you will work from.' : 'No match yet. Try a nearby city or the county.'}</li>` : ''; list.hidden = !list.children.length || document.activeElement !== box; box.setAttribute('aria-expanded', !list.hidden); if (items.length) focus(0); };
  const use = k => { const o = items[k]; if (!o) return; typed = false; example = false; close(); o.use(); box.blur(); };
  box.addEventListener('input', () => { typed = true; open(); }); box.addEventListener('focus', () => { box.select(); open(); });
  box.addEventListener('keydown', async e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) open(); else if (items.length) focus((at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); } else if (e.key === 'Enter') { e.preventDefault(); if (typed) { const k = at; await open(); use(Math.min(k, items.length - 1)); } else if (!list.hidden) use(at); } else if (e.key === 'Escape') { typed = false; close(); box.blur(); } });
  list.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') e.preventDefault(); }); list.addEventListener('click', e => { const li = e.target.closest('[data-k]'); if (li) use(+li.dataset.k); });
  // leaving the box takes the best match for what was typed, and an emptied place box clears the place
  box.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === box) return; close(); if (typed && box.value.trim() && items.length) return use(at); if (id === 'place' && typed && !box.value.trim() && work >= 0) { typed = false; return settle(-1); } typed = false; box.value = id === 'job' ? (demo ? '' : title) : workLabel; }, 200));
}

// ---- wiring ----
let due = 0; const soon = () => { due ||= requestAnimationFrame(() => { due = 0; show(false); }); };
$('pay').addEventListener('input', () => { endDemo(); say2(''); const raw = $('pay').value; if (/\d\s*k/i.test(raw)) { setPay(Math.min(9999999, Math.round(parseFloat(raw.replace(/[^\d.]/g, '')) * 1000))); example = false; if (jobs) soon(); return; } if (raw.includes('.')) { $('pay').value = raw.replace(/[^\d.,]/g, ''); const n = parseFloat(raw.replace(/[^\d.]/g, '')); pay = n >= 1000 ? Math.round(n) : 0; if (jobs) soon(); return; } const d = $('pay').value.replace(/\D/g, '').slice(0, 7), end = $('pay').value.length - $('pay').selectionStart; $('pay').value = d && (+d).toLocaleString('en-US'); const at = Math.max(0, $('pay').value.length - end); $('pay').setSelectionRange(at, at); pay = +d < 1000 ? 0 : +d; $('drag').value = pay || 40000; example = false; if (jobs) soon(); });
$('drag').addEventListener('input', () => { endDemo(); say2(''); pay = +$('drag').value; $('pay').value = pay.toLocaleString('en-US'); if (jobs) soon(); });
const rules = () => { document.querySelector(`[name=rule][value=${future ? 'new' : 'now'}]`).checked = true; $('rule-note').className = future ? 'new' : ''; $('rule-note').textContent = future ? 'These amounts are our estimate. The official tables are not out yet.' : 'Every level needs higher pay from February 9, 2027.'; };
rules();
$('ask').addEventListener('submit', e => {
  e.preventDefault(); if (demo) { endDemo(); show(false); } if (!pay) readPay(); const miss = !job ? 'job' : !pay ? 'pay' : '';
  $('need').hidden = !miss; if (miss) { $('need').textContent = miss === 'job' ? 'Add your job title and pick the closest match.' : $('pay').value ? 'Choose what your pay means first.' : 'Add the yearly salary in your offer.'; $(miss).focus(); return; }
  document.activeElement.blur(); $('answer').focus({ preventScroll: true }); if (innerWidth < 1020) $('answer').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
});
// what someone may type as pay: 120000, 120k, 45.50 an hour, or a monthly amount
const say2 = (text, ...uses) => { $('pay-note').innerHTML = esc(text) + uses.map(([t, v]) => ` <button type="button" class="link" data-pay="${v}">${esc(t)}</button>`).join(''); $('pay-note').hidden = !text; };
function readPay() {
  const n = parseFloat($('pay').value.replace(/[^\d.]/g, '')); if (!(n > 0)) return;
  if (n < 7) { pay = 0; say2('That looks too low. Add the yearly pay, such as 95000.'); }
  else if (n < 40 || (n < 1000 && n % 1)) { setPay(Math.round(n * hours)); say2(`Read as $${n % 1 ? n.toFixed(2) : n} an hour, or ${money(n * hours)} a year at 40 hours a week.`); }
  else if (n < 1000) say2(`What does ${n} mean?`, [`$${n} an hour`, Math.round(n * hours)], [`${money(n * 1000)} a year`, n * 1000]);
  else { if (n % 1) setPay(Math.round(n)); if (n < 15000) say2(`That is low for a year. If it is monthly:`, [`Use ${money(n * 12)} a year`, Math.round(n * 12)]); }
  if (jobs) show(false);
}
$('pay').addEventListener('change', readPay);
$('pay-note').addEventListener('click', e => { const b = e.target.closest('[data-pay]'); if (b) { setPay(+b.dataset.pay); say2(''); if (jobs) show(false); $('pay').focus(); } });
const setPay = v => { pay = v; $('pay').value = v ? v.toLocaleString('en-US') : ''; $('drag').value = v || 40000; };
$('try').addEventListener('click', async () => { setPay(85000); example = true; settle(mainOf(byCode['12060']), 'Atlanta, GA'); await choose(TITLES['Data Analyst'].split(' ')[0], 'Data Analyst'); example = true; show(true); });
$('both').addEventListener('click', e => { const b = e.target.closest('[data-when]'); if (!b) return; future = b.dataset.when === 'new'; rules(); show(false); $('w-' + b.dataset.when)?.focus({ preventScroll: true }); });
const restart = () => { example = false; future = false; only = -1; mode = 'level'; tab = 'all'; country = more = false; say2(''); rules(); try { sessionStorage.removeItem('offer'); } catch {} job = null; title = ''; alts = []; $('job').value = ''; $('code').textContent = ''; $('matches').hidden = true; setPay(0); settle(-1); $('home').hidden = true; if (innerWidth < 1020) scrollTo({ top: 0 }); $('job').focus({ preventScroll: true }); };
$('mine').addEventListener('click', restart); $('again').addEventListener('click', () => { restart(); scrollTo({ top: 0 }); });
// ---- taking the result with you ----
const atLevel = (l, odds) => (l < 0 ? 'no levels published' : l ? `Level ${l}${odds ? ` (about ${CHANCE[l]}% by the government's projection)` : ''}` : 'below Level 1');
function resultText() {
  const site = /localhost|127\.0|claude/.test(location.hostname) ? '' : `\n${location.origin}`, money2 = $('with-pay').checked ? `, at ${money(pay)} a year` : '', open = !sure && alts.length > 1, line = (w, name) => { const at = s => reach(levels(counties[work].area, s, w), pay); return `${name ? name + ': ' : ''}${atLevel(at(false), true)} today, ${atLevel(at(true))} from February 9, 2027 (estimate)`; };
  if (work < 0) return `H-1B wage level check for ${title}${money2}. ${$('count').textContent.replace(/\u00a0/g, ' ')}${future ? ' from February 9, 2027 (estimate)' : ' today'}. Not legal advice.${site}`;
  return `H-1B wage level check for ${title} in ${workLabel}${money2}.\n${open ? 'It depends on the job code my employer uses:\n' + alts.map(a => '- ' + line(a.w, a.name)).join('\n') : `Job code: ${named(job)}.\n${line(wages)}`}\nNot legal advice.${site}`;
}
$('take').addEventListener('click', async () => { const t = resultText(); try { await navigator.clipboard.writeText(t); $('kept').className = ''; $('kept').textContent = $('with-pay').checked ? 'Copied, with your salary.' : 'Copied, without your salary.'; } catch { $('kept').className = 'text'; $('kept').textContent = t; } });
// a refresh keeps the offer: it stays in this tab only, and goes away when the tab closes
function remember() { if (example || !job || !pay) return; try { sessionStorage.setItem('offer', JSON.stringify({ job, title, sure, pay, future, place: work >= 0 ? counties[work].id : '', label: workLabel })); } catch {} }
async function recall() {
  let o; try { o = JSON.parse(sessionStorage.getItem('offer')); } catch {} if (!o || !jobs.some(j => j[0] === o.job) || !(o.pay > 0)) return openExample();
  setPay(o.pay); future = !!o.future; rules(); const c = counties.find(c => c.id === o.place); if (c) settle(c.i, o.label); await choose(o.job, String(o.title), !!o.sure);
}
$('facts').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) settleCode(b.dataset.code); });
$('matches').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) settleCode(b.dataset.code); });
$('rule').addEventListener('change', e => { future = e.target.value === 'new'; rules(); show(false); });
$('levels').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b || mode !== 'level') return; only = only === +b.dataset.l ? -1 : +b.dataset.l;
  if (only >= 0) { picked = -1; map?.mark(picked, work); $('home').hidden = true; if (focus >= 0) depart(); else { map?.home(); show(false); } if (innerWidth < 1020) $('stage').scrollIntoView({ behavior: 'smooth', block: 'center' }); } else show(false);
  $('lv' + b.dataset.l)?.focus({ preventScroll: true });
});
$('mode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
$('where').addEventListener('click', () => { setMode('skip'); $('stage').scrollIntoView({ behavior: 'smooth', block: innerWidth < 1020 ? 'start' : 'center' }); });
$('h-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; more = false; if (mode !== 'level') { mode = tab === 'skip' ? 'skip' : 'work'; show(false); } else hiring(); $('t-' + b.dataset.tab)?.focus({ preventScroll: true }); } });
$('h-more').addEventListener('click', () => { more = !more; hiring(); }); $('h-wide').addEventListener('click', () => { country = !country; more = false; hiring(); });
$('chip').addEventListener('click', () => { only = -1; show(false); });
$('bands').addEventListener('click', e => { const t = e.target.closest('[data-band]'); if (t) { const l = +t.dataset.band; if (!open.delete(l)) open.add(l); markets(areas.map((_, a) => reach(levels(a), pay))); $('band' + l)?.focus(); return; } const b = e.target.closest('[data-a]'); if (b) { land(+b.dataset.a); if (innerWidth >= 860) scrollTo({ top: 0, behavior: 'smooth' }); } });
$('cards').addEventListener('click', e => { const x = e.target.closest('[data-x]'), p = e.target.closest('[data-pin]'); const w = e.target.closest('[data-who]'); if (w) { if (+w.dataset.who !== focus) visit(+w.dataset.who, 0); return $('hiring').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); } const s = e.target.closest('[data-see]'); if (s) return $('map') && (pick(-1, false), visit(+s.dataset.see, 0)); if (x) { if (+x.dataset.x === work) return settle(-1); if (+x.dataset.x === focus) return $('home').click(); picked = -1; map?.mark(picked, work); cards(); } else if (p) settle(+p.dataset.pin); });
$('in').addEventListener('click', () => { map?.zoom(0.62); $('home').hidden = !map?.away; }); $('out').addEventListener('click', () => { map?.zoom(1.6); $('home').hidden = !map?.away; });
$('home').addEventListener('click', () => { picked = -1; map?.mark(picked, work); depart(); cards(); $('home').hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape' && focus >= 0 && !$('how').open && !e.target.matches('input')) $('home').click(); });
$('tilt').addEventListener('click', () => { const on = $('tilt').getAttribute('aria-pressed') !== 'true'; $('tilt').setAttribute('aria-pressed', on); map?.tilt(on); });
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { $('how').showModal(); $('how').scrollTop = 0; $('how-title').focus(); })); document.querySelector('[data-close]').addEventListener('click', () => $('how').close());
$('how').addEventListener('click', e => { if (e.target === $('how')) $('how').close(); });
combo('job', findJobs, () => ['Software Engineer', 'Data Scientist', 'Product Manager', 'Data Analyst', 'Business Analyst', 'Financial Analyst', 'Mechanical Engineer', 'Accountant'].map(t => { const c = TITLES[t].split(' ')[0]; return { label: t, note: jobs.find(j => j[0] === c)[1], use: () => choose(c, t) }; }));
combo('place', findPlaces, () => []);
$('drag').value = 40000;

// ---- state names: in full where they fit, short where they do not, and beside the coast for the smallest ----
const FULL = Object.fromEntries(STATE.split(',').map(s => [s.slice(0, 2), s.slice(3)]));
const SIDE = { NH: [862, 66], VT: [826, 88], MA: [948, 168], RI: [948, 188], CT: [942, 208], NJ: [915, 240], DE: [908, 262], MD: [900, 284], DC: [892, 306] }; // where a pulled-out name goes, in map units
// ---- up close: the sign over the county, and the cities around it with their own levels ----
let cities = null; const loadCities = () => { cities ??= (get('cities.json').then(r => { cities = r.map(([n, x, y, size, i]) => ({ n, x, y, size, c: counties[i] })); pin(); map?.wake(); }).catch(() => (cities = null)), []); };
let centers = null, taken = [];
function sign(pen) {
  const p = $('pin'); if (p.hidden || !map || focus < 0) return;
  centers ||= counties.map((_, i) => map.center(i)); const [x, y] = centers[focus], z = pen.lift(focus) + pen.pop(), foot = pen.at(x, y, z);
  p.style.transform = `translate(${foot[0].toFixed(1)}px,${foot[1].toFixed(1)}px)`; p.classList.toggle('up', pen.landed);
}
function towns2d(pen) {
  const g = $('names').querySelector('.towns'), u = pen.unit(); if (!g) return; taken = []; if (!cities?.length || u < 3.4) { if (g.childNodes.length) g.replaceChildren(); return; }
  taken = pen.w > 700 ? [[pen.w - 290, 0, pen.w, 72], [0, 0, 400, 72]] : [[0, 0, pen.w, 62], [pen.w - 290, pen.h - 70, pen.w, pen.h]]; const out = [], told = new Set(focus >= 0 ? [counties[focus].area] : []), free = (x0, y0, x1, y1) => !taken.some(t => x0 < t[2] && x1 > t[0] && y0 < t[3] && y1 > t[1]);
  if (focus >= 0 && centers) { const [x, y] = pen.at(...centers[focus], pen.lift(focus) + pen.pop()); taken.push([x - 95, y - 118, x + 95, y + 4]); }
  for (const c of cities) {
    if (out.length > (pen.w < 600 ? 9 : 20)) break; const [x, y] = pen.at(c.x, c.y, pen.lift(c.c.i)); if (x < 10 || y < 14 || x > pen.w - 20 || y > pen.h - 10) continue;
    const tag = c.c.level >= -1 && job && pay && !told.has(c.c.area) ? (mode !== 'level' ? crowd(c.c.area) : c.c.level > 0 ? `Level ${c.c.level}` : c.c.level ? '' : 'Below Level 1') : '', wide = Math.max(c.n.length * 7.6, tag.length * 6.6) + 12; if (x + wide > pen.w - 2 || !free(x - 6, y - 10, x + wide, y + (tag ? 26 : 10))) continue;
    taken.push([x - 6, y - 10, x + wide + 6, y + (tag ? 28 : 12)]); told.add(c.c.area); out.push([c, x, y, tag]);
  }
  while (g.childNodes.length < out.length) { const n = document.createElementNS('http://www.w3.org/2000/svg', 'g'); n.innerHTML = '<circle r="3.6"/><text x="9"></text><text x="9" y="16" class="lv2"></text>'; g.append(n); } while (g.childNodes.length > out.length) g.lastChild.remove();
  out.forEach(([c, x, y, tag], k) => { const n = g.childNodes[k], [, a, b] = n.childNodes; n.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); if (a.textContent !== c.n) a.textContent = c.n; if (b.textContent !== tag) b.textContent = tag; });
}
let spots = null; const ruler = document.createElement('canvas').getContext('2d'), wide = {};
function names(pen) {
  if (focus >= 0 && !pen.flying && pen.far > 0.55) { focus = -1; pin(); map.leave(); show(false); } // zoomed back out by hand
  sign(pen); towns2d(pen);
  if (!spots) return;
  const svg = $('names'), u = pen.unit(), size = Math.max(9.5, Math.min(21, 6 + u * 7)); let low = -99;
  const width = t => (wide[t] ||= (ruler.font = '700 100px "Public Sans", system-ui, sans-serif', ruler.measureText(t).width / 100)) * size;
  svg.style.setProperty('--fade', u > 3.4 ? 0.42 : 1);
  for (const s of spots) {
    const [x, y] = pen.at(s.x, s.y, pen.lift(s.home)), room = s.w * u; let [text, line] = s.el;
    const label = width(FULL[s.id]) < room * (u > 2 ? 1.25 : u < 0.7 ? 0.84 : 0.94) ? FULL[s.id] : s.id, side = SIDE[s.id] && (u < 1.7 || width(s.id) > room * 0.9);
    let tx = x, ty = y;
    if (side) { [tx, ty] = pen.at(...SIDE[s.id], 0); if (s.id !== 'NH' && s.id !== 'VT') { ty = Math.max(ty, low + size * 1.12); low = ty; } const over = tx + width(s.id) + 3 - pen.w; if (over > 0 && over < 34) tx -= over; if (s.id === 'VT') tx = Math.min(tx, pen.at(...SIDE.NH, 0)[0] - width('VT') - size * 0.7); }
    const off = tx < -60 || ty < -20 || tx > pen.w + 60 || ty > pen.h + 20 || (side && (tx + width(s.id) > pen.w || tx < 0)) || (!side && width(label) > room * 1.6) || (u > 3.4 && (side || taken.some(t => tx - width(label) / 2 < t[2] && tx + width(label) / 2 > t[0] && ty - size < t[3] && ty + size * 0.6 > t[1])));
    text.style.display = off ? 'none' : ''; line.style.display = off || !side ? 'none' : '';
    if (off) continue;
    if (text.textContent !== label) text.textContent = label;
    text.setAttribute('class', side ? 'out' : ''); text.setAttribute('font-size', size.toFixed(1)); text.setAttribute('transform', `translate(${tx.toFixed(1)} ${ty.toFixed(1)})`);
    if (side) { const up = s.id === 'NH' || s.id === 'VT'; line.setAttribute('x1', x); line.setAttribute('y1', y); line.setAttribute('x2', up ? tx + width(s.id) / 2 : tx - 3); line.setAttribute('y2', up ? ty + size * 0.6 : ty); }
  }
}
get('states.json').then(rows => {
  const el = (k, p) => p.appendChild(document.createElementNS('http://www.w3.org/2000/svg', k)), svg = $('names'), under = el('g', svg), over = el('g', svg); under.setAttribute('class', 'states'); over.setAttribute('class', 'states'); el('g', svg).setAttribute('class', 'towns');
  spots = rows.map(([id, x, y, w, home]) => ({ id, x, y, w, home, el: [el('text', over), el('line', under)] })).sort((a, b) => a.y - b.y); map?.wake(); document.fonts?.ready.then(() => { for (const k in wide) delete wide[k]; map?.wake(); });
}).catch(() => {});

function hover(i, x, y) {
  const t = $('tip'); t.hidden = i < 0; if (i < 0) return; const c = counties[i], blank = c.level === -2;
  t.innerHTML = `<b>${esc(c.name.slice(0, -2) + FULL[c.name.slice(-2)])}</b>${blank ? 'Add your job and salary' : mode !== 'level' ? crowd(c.area) + (mode === 'skip' ? ' likely exempt' : ' filed here') : c.level < 0 ? 'No levels published' : c.level ? `${NAME[c.level]}, ${c.level} ${c.level === 1 ? 'entry' : 'entries'}` : 'Below Level 1'}`;
  const w = $('map').clientWidth; t.style.transform = `translate(${Math.min(w - t.offsetWidth - 8, x + 16)}px,${y > 90 ? y - t.offsetHeight - 12 : y + 20}px)`;
}
Promise.all([get('map.json'), get('jobs.json'), get('areas.json'), get('county-area.json')]).then(([topo, j, a, h]) => {
  jobs = j; areas = a.map(([c, n, ...r]) => [c, n.replace(/--/g, '-'), ...r]); home = h; byCode = Object.fromEntries(a.map(([c], i) => [c, i]));
  counties = topo.objects.counties.geometries.map((g, i) => { const name = `${g.properties.n}, ${g.properties.s}`; return { i, name, id: g.id, area: home[g.id], level: -1, find: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') }; });
  try { map = makeMap($('map'), topo, { onHover: hover, onFrame: names, onPick: i => { if (i < 0) return; if (i === focus) return $('home').click(); pick(i === work ? -1 : i, false); visit(i, innerWidth >= 1020 ? (work >= 0 && work !== i && innerWidth > 1180 ? 630 : 320) : 0); } }); window.wageMap = map; } catch (e) { console.warn(e); }
  $('wait').textContent = map ? '' : 'This browser cannot draw the 3D map. The place search and the city list below still work.';
  if (map) map.paint(counties.map(() => [...rgb('#dfe8e3'), 0.5]), false, true), map.tilt(true);
  show(false); recall();
}).catch(e => { console.error(e); $('wait').textContent = 'The map did not load. Check your connection and refresh the page.'; });
}
