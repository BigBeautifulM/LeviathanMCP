/**
 * Leviathan (galrim-cyoa v2) schema constructors, condition evaluator, and validator.
 * Derived directly from the Leviathan v2 engine specification.
 */

export function nid(prefix) {
  return (
    prefix +
    Math.random().toString(36).slice(2, 8) +
    Math.random().toString(36).slice(2, 4)
  );
}

export function emptyCond() {
  return { mode: 'all', rules: [] };
}

export function isEmptyCond(cond) {
  return !cond || !Array.isArray(cond.rules) || cond.rules.length === 0;
}

export function normCond(c) {
  if (!c || typeof c !== 'object') return emptyCond();
  return {
    mode: c.mode === 'any' ? 'any' : 'all',
    rules: Array.isArray(c.rules) ? c.rules.slice(0, 40) : [],
  };
}

export function newPoint(name, start = 0) {
  return {
    id: nid('pt'),
    name: name || '포인트',
    start: Number.isFinite(Number(start)) ? Number(start) : 0,
    hidden: false,
    allowNeg: false,
    cap: null,
    color: '',
    icon: '',
    iconImg: null,
    pre: '',
    suf: '',
    show: emptyCond(),
    dec: null,
    card: '',
    cif: emptyCond(),
    bt: '',
    sign: false,
    inv: false,
    z0: false,
    pos: '',
    neg: '',
    bpos: '',
    bneg: '',
  };
}

export function newScene(title = '') {
  return {
    id: nid('sc'),
    title: title || '',
    text: '',
    image: null,
    bg: null,
    cond: emptyCond(),
    next: '',
    bgm: null,
    bgmName: '',
    noNum: false,
    style: '',
    imgPos: 'top',
    imgW: 'm',
    showTitle: false,
    flow: '',
    tabNew: false,
    card: { on: false, title: '', sub: '', image: null, time: 2.5 },
    ambient: '',
    chap: '',
    br: '',
  };
}

export function newSection(title = '새 섹션', sceneId = '') {
  return {
    id: nid('s'),
    scene: sceneId || '',
    title: title || '새 섹션',
    desc: '',
    image: null,
    min: 1,
    max: 1,
    size: 'm',
    ratio: '4:3',
    fit: 'cover',
    cond: emptyCond(),
    roll: 'off',
    rollN: 1,
    rerolls: 0,
    go: false,
    layout: 'cards',
    pool: '',
    fold: false,
    fill: false,
    veil: false,
    style: 'cards',
    cols: 0,
    hideHead: false,
    lock: false,
    timer: 0,
    tmo: '',
    keep: false,
    full: '',
    tt: '',
    cw: 0,
    just: '',
    ipos: '',
    cls: '',
    cut: [],
    res: null,
    bag: false,
    half: false,
    share: false,
    pbtn: null,
    btxt: '',
    rf: null,
    vbtn: null,
    itip: '',
    swap: false,
    cst: null,
    br: '',
    abil: '',
    choices: [],
  };
}

export function newChoice(title = '새 선택지', kind = 'pick') {
  const validKinds = ['pick', 'auto', 'info', 'event'];
  const k = validKinds.includes(kind) ? kind : 'pick';
  return {
    id: nid('c'),
    kind: k,
    title: title || '새 선택지',
    desc: '',
    image: null,
    delta: {},
    req: emptyCond(),
    conflicts: [],
    hideLocked: k === 'auto',
    weight: 1,
    addons: [],
    stack: 1,
    step: {},
    show: emptyCond(),
    after: { mode: 'add', texts: [] },
    mods: [],
    capMod: {},
    lvNames: [],
    lvReq: [],
    input: null,
    showLock: false,
    noResult: false,
    noBuild: false,
    noFind: false,
    asep: false,
    ach: null,
    tags: [],
    tone: '',
    unlock: [],
    go: false,
    brk: false,
    also: null,
    offs: [],
    maxMod: {},
    pfx: {},
    cdelta: [],
    setw: [],
    confirm: '',
    once: false,
    reset: false,
    safe: false,
    hideTitle: false,
    tt: '',
    cw: 0,
    ipos: '',
    cls: '',
    reqNote: '',
    fx: null,
    upload: false,
    sx: {},
    allAdd: false,
    aj: '',
    rqIf: [],
    noTap: false,
    free: false,
    stay: false,
    clickAdd: false,
    ctr: null,
    pctr: null,
    ain: null,
    itip: '',
    bagReq: false,
    host: '',
    upOff: false,
    lastOff: false,
    kad: null,
    pulse: false,
    rnd: [],
    setv: [],
  };
}

export function newStory(title = '', at = 'end') {
  return {
    id: nid('st'),
    title: title || '',
    text: '',
    image: null,
    cond: emptyCond(),
    at: at || 'end',
    imgPos: 'top',
    imgW: 'm',
  };
}

export function newVnScene(title = '새 이야기') {
  return { id: nid('vz'), title: title || '새 이야기', cmds: [], next: '' };
}

export function newVnCmd(t, overrides = {}) {
  const base = {
    id: nid('vm'),
    t,
    cond: emptyCond(),
    once: false,
    wait: ['SAY', 'NARRATE', 'SYSTEM', 'CHOICE', 'WAIT'].includes(t),
    note: '',
  };
  return Object.assign(base, overrides);
}

/* ----- Condition & Simulation Engine ----- */

function cmpOp(a, op, b) {
  const x = Number(a) || 0;
  const y = Number(b) || 0;
  switch (op) {
    case '>=': return x >= y;
    case '<=': return x <= y;
    case '==': return x === y;
    case '!=': return x !== y;
    case '>': return x > y;
    case '<': return x < y;
    default: return false;
  }
}

export function buildIndex(project) {
  const scenes = project.scenes || [];
  const sections = project.sections || [];
  const points = project.points || [];
  const stories = project.stories || [];
  const conds = project.conds || [];
  const vnScenes = (project.vn && project.vn.scenes) || [];

  const sceneMap = new Map(scenes.map((s) => [s.id, s]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const choiceMap = new Map();
  const choiceSecMap = new Map();
  for (const s of sections) {
    for (const c of s.choices || []) {
      choiceMap.set(c.id, c);
      choiceSecMap.set(c.id, s);
    }
  }
  const pointMap = new Map(points.map((p) => [p.id, p]));
  const condMap = new Map(conds.map((c) => [c.id, c]));
  const vnSceneMap = new Map(vnScenes.map((v) => [v.id, v]));

  return {
    project,
    scenes,
    sections,
    points,
    stories,
    sceneMap,
    sectionMap,
    choiceMap,
    choiceSecMap,
    pointMap,
    condMap,
    vnSceneMap,
  };
}

export function computeCtx(I, selectedIds = []) {
  const selMap = new Map();
  for (const item of selectedIds) {
    if (typeof item === 'string') {
      selMap.set(item, (selMap.get(item) || 0) + 1);
    } else if (item && typeof item === 'object' && item.id) {
      selMap.set(item.id, Math.max(1, Number(item.qty) || 1));
    }
  }

  const values = {};
  for (const p of I.points) {
    values[p.id] = Number(p.start) || 0;
  }
  const counts = {};
  for (const s of I.sections) {
    counts[s.id] = 0;
  }
  const unl = new Set();

  for (const [cid, qty] of selMap.entries()) {
    const c = I.choiceMap.get(cid);
    const s = I.choiceSecMap.get(cid);
    if (!c) continue;
    if (s && !c.free && c.kind !== 'info') {
      counts[s.id] = (counts[s.id] || 0) + 1;
    }
    if (c.delta && typeof c.delta === 'object') {
      for (const [pid, d] of Object.entries(c.delta)) {
        if (pid in values) values[pid] += (Number(d) || 0) * qty;
      }
    }
    if (Array.isArray(c.unlock)) {
      for (const u of c.unlock) unl.add(u);
    }
  }

  return {
    sel: {
      has: (id) => selMap.has(id),
      qty: (id) => selMap.get(id) || 0,
      ids: [...selMap.keys()],
    },
    values,
    counts,
    unl,
  };
}

export function evalRule(I, r, ctx, depth = 0) {
  if (!r || typeof r !== 'object') return true;
  if (r.t === 'c') {
    const has = ctx.sel.has(r.id);
    return r.not ? !has : has;
  }
  if (r.t === 'p') {
    return r.id in ctx.values ? cmpOp(ctx.values[r.id], r.op, r.v) : false;
  }
  if (r.t === 'n') {
    return r.id in ctx.counts ? cmpOp(ctx.counts[r.id], r.op, r.v) : false;
  }
  if (r.t === 'q') {
    return cmpOp(ctx.sel.qty(r.id), r.op, r.v);
  }
  if (r.t === 'g') {
    const rs = Array.isArray(r.rules) ? r.rules : [];
    let ok;
    if (!rs.length) ok = true;
    else if (r.mode === 'all') ok = rs.every((x) => evalRule(I, x, ctx, depth + 1));
    else {
      const need = Math.max(1, r.n || 1);
      let k = 0;
      ok = false;
      for (const x of rs) {
        if (evalRule(I, x, ctx, depth + 1) && ++k >= need) {
          ok = true;
          break;
        }
      }
    }
    return r.not ? !ok : ok;
  }
  if (r.t === 'r') {
    const g = I.condMap.get(r.id);
    if (!g || depth >= 8) return false;
    const ok = evalCond(I, g.cond || g, ctx, depth + 1);
    return r.not ? !ok : ok;
  }
  return true;
}

export function evalCond(I, cond, ctx, depth = 0) {
  if (isEmptyCond(cond)) return true;
  return cond.mode === 'any'
    ? cond.rules.some((r) => evalRule(I, r, ctx, depth))
    : cond.rules.every((r) => evalRule(I, r, ctx, depth));
}

export function sectionVisible(I, sec, ctx) {
  const sc = I.sceneMap.get(sec.scene) || I.scenes[0];
  const scOk = sc ? evalCond(I, sc.cond, ctx) : true;
  return scOk && (ctx.unl.has(sec.id) || evalCond(I, sec.cond, ctx));
}

export function simulateState(project, selectedIds = []) {
  const I = buildIndex(project);
  const ctx = computeCtx(I, selectedIds);

  const visibleScenes = I.scenes.map((sc) => ({
    id: sc.id,
    title: sc.title,
    visible: evalCond(I, sc.cond, ctx),
    preStories: I.stories
      .filter((t) => t.at === `pre:${sc.id}` && evalCond(I, t.cond, ctx))
      .map((t) => ({ id: t.id, title: t.title, vn: t.vn || null })),
  }));

  const sections = I.sections.map((s) => ({
    id: s.id,
    title: s.title,
    scene: s.scene,
    visible: sectionVisible(I, s, ctx),
    veiledWhenHidden: !!s.veil,
    pickedCount: ctx.counts[s.id] || 0,
    min: s.min,
    max: s.max,
  }));

  return {
    selectedIds: ctx.sel.ids,
    points: I.points.map((p) => ({
      id: p.id,
      name: p.name,
      value: ctx.values[p.id],
    })),
    scenes: visibleScenes,
    sections,
  };
}

export function validateProject(doc) {
  const errors = [];
  const warnings = [];
  if (!doc || typeof doc !== 'object' || !doc.project) {
    errors.push('Missing top-level "project" object.');
    return { ok: false, errors, warnings };
  }
  const p = doc.project;
  const images = doc.images || {};
  const I = buildIndex(p);

  function checkImage(ref, where) {
    if (typeof ref === 'string' && ref.startsWith('l:') && !images[ref]) {
      errors.push(`Missing image "${ref}" referenced at ${where}`);
    }
  }

  function checkCond(cond, where) {
    if (isEmptyCond(cond)) return;
    for (const r of cond.rules) {
      if (r.t === 'c' && !I.choiceMap.has(r.id)) {
        errors.push(`Broken choice ref "${r.id}" in condition at ${where}`);
      } else if (r.t === 'p' && !I.pointMap.has(r.id)) {
        errors.push(`Broken point ref "${r.id}" in condition at ${where}`);
      } else if (r.t === 'n' && !I.sectionMap.has(r.id)) {
        errors.push(`Broken section ref "${r.id}" in condition at ${where}`);
      } else if (r.t === 'g' && Array.isArray(r.rules)) {
        checkCond({ mode: r.mode, rules: r.rules }, where);
      }
    }
  }

  for (const sc of I.scenes) {
    checkCond(sc.cond, `scene:${sc.id}(${sc.title})`);
    checkImage(sc.image, `scene:${sc.id}.image`);
    checkImage(sc.bg, `scene:${sc.id}.bg`);
  }

  for (const s of I.sections) {
    if (s.scene && !I.sceneMap.has(s.scene)) {
      errors.push(`Section "${s.title}" (${s.id}) points to missing scene "${s.scene}"`);
    }
    checkCond(s.cond, `section:${s.id}(${s.title})`);
    checkImage(s.image, `section:${s.id}.image`);
    for (const c of s.choices || []) {
      checkCond(c.req, `choice:${c.id}(${c.title}).req`);
      checkCond(c.show, `choice:${c.id}(${c.title}).show`);
      checkImage(c.image, `choice:${c.id}(${c.title}).image`);
      if (c.delta && typeof c.delta === 'object') {
        for (const pid of Object.keys(c.delta)) {
          if (!I.pointMap.has(pid)) {
            errors.push(`Choice "${c.title}" (${c.id}) has delta for missing point "${pid}"`);
          }
        }
      }
    }
  }

  for (const st of I.stories) {
    checkCond(st.cond, `story:${st.id}(${st.title})`);
    checkImage(st.image, `story:${st.id}.image`);
    if (st.vn && !I.vnSceneMap.has(st.vn)) {
      errors.push(`Story "${st.title}" (${st.id}) references missing VN scene "${st.vn}"`);
    }
    if (typeof st.at === 'string') {
      if (st.at.startsWith('pre:') && !I.sceneMap.has(st.at.slice(4))) {
        errors.push(`Story "${st.title}" (${st.id}) targets missing scene "${st.at}"`);
      } else if (st.at.startsWith('sec:') && !I.sectionMap.has(st.at.slice(4))) {
        errors.push(`Story "${st.title}" (${st.id}) targets missing section "${st.at}"`);
      } else if (st.at !== 'end' && !st.at.startsWith('pre:') && !st.at.startsWith('sec:') && !I.sceneMap.has(st.at)) {
        errors.push(`Story "${st.title}" (${st.id}) targets missing scene "${st.at}"`);
      }
    }
  }

  if (p.vn) {
    for (const ch of p.vn.chars || []) {
      for (const ex of ch.exps || []) {
        checkImage(ex.image, `vn.char:${ch.name}.${ex.name}`);
      }
    }
    for (const bg of p.vn.bgs || []) {
      checkImage(bg.image, `vn.bg:${bg.name}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export const LEVIATHAN_CSS_MAX_LEN = 24000;

export function diagnoseCss(css, project = null) {
  const text = typeof css === 'string' ? css : '';
  const errors = [];
  const warnings = [];

  if (text.length > LEVIATHAN_CSS_MAX_LEN) {
    warnings.push(
      `CSS length (${text.length}) exceeds Leviathan editor textarea limit (${LEVIATHAN_CSS_MAX_LEN}).`
    );
  }

  // Strip comments and check for unclosed comment
  let stripped = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) {
        errors.push('Unclosed CSS block comment (/* ... */).');
        break;
      }
      i = end + 2;
      continue;
    }
    stripped += text[i++];
  }

  // Check brace balance
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) {
        errors.push('Unexpected closing brace "}" in CSS.');
        break;
      }
    }
  }
  if (depth > 0) {
    errors.push(`Unclosed opening brace "{" in CSS (${depth} unclosed).`);
  }

  // Check #pc-<choiceId> selectors against project choices
  const referencedChoiceIds = [];
  const brokenChoiceIds = [];
  const pcRegex = /#pc-([A-Za-z0-9_-]+)/g;
  let m;
  const choiceSet = project ? buildIndex(project).choiceMap : null;
  while ((m = pcRegex.exec(stripped)) !== null) {
    const cid = m[1];
    if (!referencedChoiceIds.includes(cid)) {
      referencedChoiceIds.push(cid);
      if (choiceSet && !choiceSet.has(cid)) {
        brokenChoiceIds.push(cid);
        warnings.push(`Selector "#pc-${cid}" does not match any choice ID in the project.`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    length: text.length,
    maxLength: LEVIATHAN_CSS_MAX_LEN,
    referencedChoiceIds,
    brokenChoiceIds,
    errors,
    warnings,
  };
}

