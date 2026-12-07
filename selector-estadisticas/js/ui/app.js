/* Forja de Héroes — interfaz. Depende de js/data/*.js y js/engine/engine.js (para el plan de niveles y el modo sin worker). */
(function () {
  'use strict';
  var E = StatEngine, AB = E.AB, ES = E.AB_ES;
  var DB = { classes: DND_CLASSES, races: DND_RACES, feats: DND_FEATS, playstyles: DND_PLAYSTYLES };
  var FEAT = {}; DND_FEATS.forEach(function (f) { FEAT[f.id] = f; });
  var CAT_ES = { official: 'Oficial', setting: 'Ambientaciones', ua: 'Unearthed Arcana', homebrew: 'Homebrew', '2024': 'Reglas 2024', custom: 'Personalizado' };
  var PREFS = [['', '—'], ['obligatoria', 'Obligatoria'], ['deseada', 'Deseada'], ['opcional', 'Opcional'], ['no-deseada', 'No deseada'], ['prohibida', 'Prohibida']];
  var STORE = 'fdj-forja-heroes-v1';

  // ------------------------------------------------------------------ estado (caso de prueba por defecto)
  var DEFAULT = {
    rolls: [17, 17, 16, 15, 13, 13], rollSets: [], locks: {},
    categories: { official: true, setting: false, ua: false, homebrew: false, '2024': false },
    raceSel: 'human-variant', tasha: false, flexFrom: ['STR', 'DEX', 'CON'], customFixed: {}, customFeat: false,
    classes: [{ id: 'monk', subclass: '', levels: 8 }], startLevel: 1, currentLevel: 7, targetLevel: 8, fixed: {},
    priorities: { STR: 'indiferente', DEX: 'esencial', CON: 'esencial', INT: 'indiferente', WIS: 'esencial', CHA: 'indiferente' },
    targets: { DEX: 18, CON: 18, WIS: 18 }, mins: {},
    featPrefs: { chef: 'deseada', crusher: 'deseada', 'skill-expert': 'deseada' }, utilOverrides: {},
    playstyle: 'monje', mode: 'general', customWeights: null, search: 'heuristic', beam: 4000, exFeats: 6, allFeats: false,
    favorites: [], compare: [], rollCmp: []
  };
  var UNDECIDED = 'sin-decidir', NO_RACE = 'none', ROLLCMP_MAX = 6;
  var S = load();
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (raw) {
        var o = JSON.parse(raw);
        for (var k in DEFAULT) if (!(k in o) || o[k] === null && DEFAULT[k] !== null) o[k] = JSON.parse(JSON.stringify(DEFAULT[k]));
        // Repara datos guardados por versiones anteriores o corruptos.
        ['rollSets', 'favorites', 'compare', 'classes', 'rollCmp'].forEach(function (k) { if (!Array.isArray(o[k])) o[k] = JSON.parse(JSON.stringify(DEFAULT[k])); });
        o.rollSets = o.rollSets.filter(function (x) { return x && Array.isArray(x.rolls) && x.rolls.length === 6; })
          .map(function (x) { return { name: String(x.name || 'Tirada'), rolls: x.rolls.map(Number), dupes: x.dupes || 1 }; });
        if (!Array.isArray(o.rolls) || o.rolls.length !== 6) o.rolls = DEFAULT.rolls.slice();
        // Una tirada recién limpiada guarda huecos vacíos (null) hasta que se completa.
        o.rolls = o.rolls.map(function (v) { return v == null || v === '' || isNaN(+v) ? null : +v; });
        o.rollCmp = o.rollCmp.filter(function (x) { return x && Array.isArray(x.rolls) && x.rolls.length === 6; });
        o.classes = o.classes.filter(function (c) { return c && DND_CLASSES[c.id]; });
        if (!o.classes.length) o.classes = JSON.parse(JSON.stringify(DEFAULT.classes));
        ['locks', 'categories', 'priorities', 'targets', 'mins', 'featPrefs', 'utilOverrides', 'fixed', 'customFixed'].forEach(function (k) { if (typeof o[k] !== 'object' || !o[k]) o[k] = JSON.parse(JSON.stringify(DEFAULT[k])); });
        return o;
      }
    } catch (e) { /* almacenamiento no disponible o datos ilegibles */ }
    return JSON.parse(JSON.stringify(DEFAULT));
  }
  var saveT = null;
  function save() { clearTimeout(saveT); saveT = setTimeout(function () { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* sin almacenamiento */ } }, 250); }

  // ------------------------------------------------------------------ utilidades DOM
  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') el.className = attrs[k];
      else if (k === 'html') el.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null && attrs[k] !== false) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  }
  function opt(v, t, sel) { return h('option', { value: v, selected: sel ? true : null }, [t]); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sgn(n) { return n >= 0 ? '+' + n : '' + n; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  // ------------------------------------------------------------------ navegación (página única)
  var SECTION = { config: 'sec-tiradas', bank: 'sec-tiradas', prefs: 'sec-prefs', personaje: 'sec-personaje', results: 'sec-resultados', compare: 'sec-comparar', favs: 'sec-comparar' };
  function showTab(t) {
    var el = $(SECTION[t] || t);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  (function () {
    var links = Array.prototype.slice.call(document.querySelectorAll('#nav a'));
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-sec') === en.target.id); });
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    Array.prototype.forEach.call(document.querySelectorAll('section.panel'), function (sec) { io.observe(sec); });
  })();
  function renderSummary() {
    var r = raceObj(), w = clear($('summary'));
    var scored = AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; });
    w.appendChild(h('div', { class: 'sumdice' }, S.rolls.map(function (v) { return h('span', { class: v == null ? 'empty' : null }, [v == null ? '·' : String(v)]); })));
    w.appendChild(h('div', null, [h('b', null, [r ? r.es : '—'])]));
    w.appendChild(h('div', null, [S.classes.map(function (c) { return DND_CLASSES[c.id].es + (S.classes.length > 1 ? ' ' + c.levels : ''); }).join(' / ') + ' · nivel ' + S.currentLevel + ' → ' + S.targetLevel]));
    w.appendChild(h('div', { class: 'muted' }, ['Prioriza: ' + (scored.map(function (a) { return ES[a]; }).join(', ') || 'nada')]));
  }

  // ------------------------------------------------------------------ tiradas
  function die(v, cls, title) {
    return h('span', { class: 'die' + (cls ? ' ' + cls : ''), title: title || null }, [h('b', null, [String(v)]), h('i', null, [sgn(E.mod(v))])]);
  }
  function rollsReady() { return S.rolls.every(function (v) { return v != null; }); }
  // Dos tiradas son la misma si tienen los mismos seis valores, en cualquier orden.
  function rollSig(r) { return r.slice().sort(function (a, b) { return b - a; }).join(','); }
  function sameInBank(rolls, skip) { var k = rollSig(rolls); return S.rollSets.filter(function (x) { return x !== skip && rollSig(x.rolls) === k; }); }
  function namesList(list) { return list.slice(0, 3).map(function (x) { return '«' + x.name + '»'; }).join(', ') + (list.length > 3 ? ' y ' + (list.length - 3) + ' más' : ''); }
  function renderRolls() {
    var w = clear($('rolls'));
    S.rolls.forEach(function (v, i) {
      w.appendChild(h('label', { class: 'dieinput' + (v == null ? ' empty' : '') }, [
        h('input', { type: 'number', min: 1, max: 30, value: v == null ? '' : v, placeholder: '?', 'aria-label': 'Tirada ' + (i + 1), onchange: function (e) {
          var n = parseInt(e.target.value, 10);
          S.rolls[i] = isNaN(n) ? null : Math.max(1, Math.min(30, n)); save(); renderRolls(); renderLocks(); renderSummary();
          // Al completar un hueco, el cursor salta al siguiente vacío.
          var next = S.rolls.indexOf(null);
          if (!isNaN(n) && next >= 0) { var ins = $('rolls').querySelectorAll('input'); if (ins[next]) ins[next].focus(); }
        } }), h('i', null, [v == null ? '—' : sgn(E.mod(v))])]));
    });
    var filled = S.rolls.filter(function (v) { return v != null; });
    var total = filled.reduce(function (a, b) { return a + b; }, 0);
    var dup = filled.length === 6 ? sameInBank(S.rolls) : [];
    $('rollSets').innerHTML = (filled.length === 6 ? (dup.length
        ? '<span class="dupmark">⚠ Ya está en tu banco como ' + esc(namesList(dup)) + '.</span><br>'
        : (S.rollSets.length ? '<span class="newmark">✔ Tirada nueva: no está en tu banco.</span><br>' : '')) : '') +
      (filled.length < 6 ? '<span class="need">Faltan ' + (6 - filled.length) + ' valores: escríbelos o asigna una tirada guardada.</span> · ' : '') +
      'Suma ' + total + ' · modificadores ' + sgn(filled.reduce(function (a, b) { return a + E.mod(b); }, 0)) +
      ' · Banco: <b>' + S.rollSets.length + '</b> tiradas guardadas';
    $('saveRolls').disabled = filled.length < 6;
  }
  $('clearRolls').addEventListener('click', function () {
    S.rolls = [null, null, null, null, null, null]; S.locks = {}; save(); renderRolls(); renderLocks(); renderSummary(); renderPickSet();
    var first = $('rolls').querySelector('input'); if (first) first.focus();
  });
  function renderPickSet() {
    var sel = clear($('pickSet'));
    sel.appendChild(opt('', S.rollSets.length ? 'Asignar una tirada guardada…' : 'El banco está vacío', true));
    S.rollSets.forEach(function (x, i) { sel.appendChild(opt(String(i), x.name + ' — ' + x.rolls.join(' '), false)); });
    sel.disabled = !S.rollSets.length;
  }
  $('pickSet').addEventListener('change', function (e) {
    var x = S.rollSets[+e.target.value]; if (e.target.value === '' || !x) return;
    useSet(x); e.target.value = '';
    flash($('rolls'));
  });
  function flash(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  $('saveRolls').addEventListener('click', function () {
    if (!rollsReady()) return;
    // Si ya existe, pide un segundo clic para guardarla igualmente.
    if (sameInBank(S.rolls).length && !confirmInline('saveRolls', 'Ya existe · ¿guardar igual?')) return;
    var name = $('rollName').value.trim() || ('Tirada ' + (S.rollSets.length + 1));
    S.rollSets.push({ name: name, rolls: S.rolls.slice() }); $('rollName').value = ''; save(); renderRolls(); counts(); renderBank();
  });
  function renderLocks() {
    var w = clear($('locks'));
    var usedIdx = {}; AB.forEach(function (a) { if (S.locks[a] != null) usedIdx[S.locks[a]] = a; });
    AB.forEach(function (a) {
      var sel = h('select', { onchange: function (e) {
        var v = e.target.value; if (v === '') delete S.locks[a]; else S.locks[a] = +v; save(); renderLocks();
      } }, [opt('', 'Automático', S.locks[a] == null)]);
      S.rolls.forEach(function (v, i) {
        if (usedIdx[i] && usedIdx[i] !== a) return;
        sel.appendChild(opt(i, '#' + (i + 1) + ' = ' + (v == null ? '?' : v), S.locks[a] === i));
      });
      w.appendChild(h('label', null, [h('b', null, [ES[a]]), sel]));
    });
  }

  // ------------------------------------------------------------------ reglamento y raza
  function renderCats() {
    var w = clear($('cats'));
    ['official', 'setting', 'ua', 'homebrew', '2024'].forEach(function (c) {
      var lab = h('label', { class: 'chip' + (S.categories[c] ? ' on' : '') }, [
        h('input', { type: 'checkbox', checked: S.categories[c] ? true : null, onchange: function (e) { S.categories[c] = e.target.checked; save(); renderCats(); renderRace(); renderFeats(); } }),
        CAT_ES[c]]);
      w.appendChild(lab);
    });
  }
  function currentRace() {
    if (S.raceSel === NO_RACE) return { custom: true, none: true, es: 'Raza sin decidir', fixed: {}, choose: [], feat: false };
    if (S.raceSel.indexOf('cfg:') === 0) {
      var id = S.raceSel.slice(4);
      if (id === 'manual') {
        var fx = {}; AB.forEach(function (a) { if (S.customFixed[a]) fx[a] = S.customFixed[a] | 0; });
        return { custom: true, es: 'Bonificaciones personalizadas', fixed: fx, choose: [], feat: !!S.customFeat };
      }
      var c = DND_CUSTOM_RACE_CONFIGS.filter(function (x) { return x.id === id; })[0];
      return { custom: true, es: c.es, fixed: c.fixed || {}, choose: c.choose || [], feat: !!c.feat, flex: !!c.flex };
    }
    return { id: S.raceSel };
  }
  function raceObj() {
    var r = currentRace();
    if (r.custom) return { id: 'custom', es: r.es, cat: 'custom', none: !!r.none, feat: r.feat, fixed: r.fixed, choose: r.choose, flex: r.flex, tasha: false, group: [] };
    return DND_RACES.filter(function (x) { return x.id === r.id; })[0];
  }
  function bonusText(r) {
    var parts = [];
    Object.keys(r.fixed || {}).forEach(function (a) { parts.push(sgn(r.fixed[a]) + ' ' + ES[a]); });
    (r.choose || []).forEach(function (c) { parts.push(c.n + '× ' + sgn(c.amt) + ' a elección' + (c.exclude ? ' (no ' + c.exclude.map(function (a) { return ES[a]; }).join('/') + ')' : '')); });
    if (r.flex) parts.push('+2/+1 o +1/+1/+1 a elección');
    if (r.feat) parts.push('una dote');
    return parts.join(', ') || 'sin bonificaciones';
  }
  function renderRace() {
    var sel = clear($('race'));
    sel.appendChild(opt(NO_RACE, '— Sin decidir (sin bonificación racial) —', S.raceSel === NO_RACE));
    var g0 = h('optgroup', { label: 'Configuraciones personalizadas (no oficiales)' });
    DND_CUSTOM_RACE_CONFIGS.forEach(function (c) { g0.appendChild(opt('cfg:' + c.id, c.es, S.raceSel === 'cfg:' + c.id)); });
    g0.appendChild(opt('cfg:manual', 'Bonificaciones personalizadas…', S.raceSel === 'cfg:manual'));
    var groups = {};
    DND_RACES.forEach(function (r) {
      if (!S.categories[r.cat] && S.raceSel !== r.id) return;
      (groups[r.cat] = groups[r.cat] || []).push(r);
    });
    ['official', 'setting', 'ua', '2024', 'homebrew'].forEach(function (c) {
      if (!groups[c]) return;
      var g = h('optgroup', { label: CAT_ES[c] });
      groups[c].slice().sort(function (a, b) { return a.es.localeCompare(b.es); }).forEach(function (r) { g.appendChild(opt(r.id, r.es + ' — ' + r.src, S.raceSel === r.id)); });
      sel.appendChild(g);
    });
    sel.appendChild(g0);
    var r = raceObj();
    if (r && r.none) $('raceInfo').innerHTML = '<span class="chip">Opcional</span> Se calcula sin bonificación racial. Cuando quieras elegir, prueba «¿Qué raza aprovecha mejor mis tiradas?» en Resultados.';
    else $('raceInfo').innerHTML = r ? ('<b>' + esc(r.es) + '</b>: ' + esc(bonusText(r)) + (r.url ? ' · <a target="_blank" rel="noopener" href="' + r.url + '">fuente</a>' : '') +
      (r.cat === 'custom' ? ' · <span class="chip warn">no oficial</span>' : ' · <span class="chip">' + esc(CAT_ES[r.cat] + ' · ' + r.src) + '</span>') +
      (r.note ? '<br>' + esc(r.note) : '')) : '';
    $('tashaWrap').classList.toggle('hidden', !(r && r.tasha));
    $('tasha').checked = !!S.tasha;
    $('flexFromWrap').classList.toggle('hidden', !(r && r.flexFromBackground));
    var ff = clear($('flexFrom'));
    [0, 1, 2].forEach(function (i) {
      var s = h('select', { onchange: function (e) { S.flexFrom[i] = e.target.value; save(); } });
      AB.forEach(function (a) { s.appendChild(opt(a, ES[a], S.flexFrom[i] === a)); });
      ff.appendChild(s);
    });
    $('customRace').classList.toggle('hidden', S.raceSel !== 'cfg:manual');
    var cf = clear($('customFixed'));
    AB.forEach(function (a) {
      cf.appendChild(h('label', null, [ES[a] + ' ', h('input', { type: 'number', min: -4, max: 4, value: S.customFixed[a] || 0, onchange: function (e) { S.customFixed[a] = parseInt(e.target.value, 10) || 0; save(); renderRace(); } })]));
    });
    $('customFeat').checked = !!S.customFeat;
    renderPlan();
  }
  $('race').addEventListener('change', function (e) { S.raceSel = e.target.value; save(); renderRace(); });
  $('tasha').addEventListener('change', function (e) { S.tasha = e.target.checked; save(); });
  $('customFeat').addEventListener('change', function (e) { S.customFeat = e.target.checked; save(); renderPlan(); });

  // ------------------------------------------------------------------ clases y plan de niveles
  function renderClasses() {
    var w = clear($('classes'));
    S.classes.forEach(function (c, i) {
      var cs = h('select', { onchange: function (e) {
        c.id = e.target.value; c.subclass = '';
        // Sin clase no hay multiclase: se quitan las demás filas.
        if (c.id === UNDECIDED) { S.classes = [c]; c.levels = S.targetLevel; }
        save(); renderClasses();
      } });
      if (i === 0) cs.appendChild(opt(UNDECIDED, '— Sin decidir —', c.id === UNDECIDED));
      Object.keys(DND_CLASSES).forEach(function (id) { if (!DND_CLASSES[id].hidden) cs.appendChild(opt(id, DND_CLASSES[id].es, c.id === id)); });
      var ss = h('select', { onchange: function (e) { c.subclass = e.target.value; save(); renderPlan(); } }, [opt('', '(subclase)', !c.subclass)]);
      DND_CLASSES[c.id].subclasses.forEach(function (s) { ss.appendChild(opt(s, s, c.subclass === s)); });
      if (c.id === UNDECIDED) ss = null;
      var lv = S.classes.length > 1 ? h('label', null, ['Niveles ', h('input', { type: 'number', min: 1, max: 20, value: c.levels, onchange: function (e) { c.levels = parseInt(e.target.value, 10) || 1; syncTarget(); save(); renderPlan(); } })]) : null;
      w.appendChild(h('div', { class: 'classrow' }, [h('b', null, [i === 0 ? 'Clase' : 'Multiclase ' + i]), cs, ss, lv,
        i > 0 ? h('button', { class: 'btn small ghost', onclick: function () { S.classes.splice(i, 1); syncTarget(); save(); renderClasses(); } }, ['✕']) : null]));
    });
    var und = classUndecided();
    $('classHint').classList.toggle('hidden', !und);
    $('addClass').classList.toggle('hidden', und);
    $('suggest').disabled = und;
    $('suggest').title = und ? 'Elige una clase para recibir una sugerencia' : '';
    renderPlan();
  }
  function syncTarget() {
    if (S.classes.length > 1) {
      var sum = S.classes.reduce(function (a, c) { return a + (c.levels | 0); }, 0);
      S.targetLevel = Math.min(20, sum); $('targetLevel').value = S.targetLevel;
      if (S.currentLevel > S.targetLevel) { S.currentLevel = S.targetLevel; $('currentLevel').value = S.currentLevel; }
    }
  }
  function classUndecided() { return S.classes[0].id === UNDECIDED; }
  $('addClass').addEventListener('click', function () {
    if (S.classes.length >= 3 || classUndecided()) return;
    if (S.classes.length === 1) S.classes[0].levels = Math.max(1, S.targetLevel - 1);
    S.classes.push({ id: 'rogue', subclass: '', levels: 1 }); syncTarget(); save(); renderClasses();
  });
  ['startLevel', 'currentLevel', 'targetLevel'].forEach(function (id) {
    $(id).addEventListener('change', function (e) {
      S[id] = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
      if (S.currentLevel > S.targetLevel) S.targetLevel = S.currentLevel;
      if (S.classes.length === 1) S.classes[0].levels = S.targetLevel;
      $('currentLevel').value = S.currentLevel; $('targetLevel').value = S.targetLevel;
      save(); renderPlan();
    });
  });
  function planNow() {
    var cls = S.classes.map(function (c) { return { id: c.id, levels: S.classes.length === 1 ? S.targetLevel : c.levels, subclass: c.subclass }; });
    var sum = cls.reduce(function (a, c) { return a + c.levels; }, 0);
    if (sum < S.targetLevel) cls[cls.length - 1].levels += S.targetLevel - sum;
    return E.buildLevelPlan(cls, S.targetLevel, raceObj(), DB);
  }
  function renderPlan() {
    var plan = planNow(), slots = [];
    plan.forEach(function (p) { p.slots.forEach(function (s) { slots.push({ level: p.level, s: s }); }); p.special.forEach(function (s) { slots.push({ level: p.level, s: { type: 'special', source: s.label } }); }); });
    $('planInfo').innerHTML = slots.length ? 'Oportunidades hasta el nivel ' + S.targetLevel + ': ' + slots.map(function (x) {
      return '<span class="chip' + (x.level <= S.currentLevel ? ' on' : '') + '">Nv ' + x.level + ' · ' + esc(x.s.source) + '</span>';
    }).join(' ') : 'Sin mejoras de característica ni dotes hasta el nivel ' + S.targetLevel + '.';
    renderFixed(plan);
  }
  function renderFixed(plan) {
    var w = clear($('fixed'));
    var any = false;
    plan.forEach(function (p) {
      p.slots.forEach(function (slot) {
        if (p.level > S.currentLevel) return;
        any = true;
        var f = S.fixed[p.level] || { type: '' };
        var type = h('select', { onchange: function (e) {
          var t = e.target.value;
          if (!t) delete S.fixed[p.level]; else S.fixed[p.level] = t === 'asi' ? { type: 'asi', a1: 'DEX', a2: 'DEX' } : { type: 'feat', id: 'alert', ability: '' };
          save(); renderPlan();
        } }, [opt('', 'Optimizar', !f.type), slot.type === 'asi' ? opt('asi', 'Mejora de característica', f.type === 'asi') : null, opt('feat', 'Dote', f.type === 'feat')]);
        var extra = [];
        if (f.type === 'asi') {
          ['a1', 'a2'].forEach(function (k) {
            var s = h('select', { onchange: function (e) { f[k] = e.target.value; save(); } });
            AB.forEach(function (a) { s.appendChild(opt(a, '+1 ' + ES[a], f[k] === a)); });
            extra.push(s);
          });
          extra.push(h('span', { class: 'hint' }, ['(misma característica dos veces = +2)']));
        } else if (f.type === 'feat') {
          var fs = h('select', { onchange: function (e) { f.id = e.target.value; f.ability = ''; save(); renderPlan(); } });
          DND_FEATS.filter(function (x) { return !x.stub; }).sort(function (a, b) { return a.en.localeCompare(b.en); }).forEach(function (x) { fs.appendChild(opt(x.id, x.en + ' / ' + x.es, f.id === x.id)); });
          extra.push(fs);
          var fd = FEAT[f.id];
          if (fd && fd.asi) {
            var as = h('select', { onchange: function (e) { f.ability = e.target.value; save(); } }, [opt('', '(característica)', !f.ability)]);
            (fd.asi.from === 'any' ? AB : fd.asi.from).forEach(function (a) { as.appendChild(opt(a, '+1 ' + ES[a], f.ability === a)); });
            extra.push(as);
          }
        }
        w.appendChild(h('div', { class: 'classrow' }, [h('b', null, ['Nv ' + p.level]), h('span', { class: 'hint' }, [slot.source]), type].concat(extra)));
      });
    });
    if (!any) w.appendChild(h('p', { class: 'hint' }, ['No hay mejoras hasta el nivel actual (' + S.currentLevel + ').']));
  }
  function fixedForEngine() {
    var out = {};
    Object.keys(S.fixed).forEach(function (L) {
      var f = S.fixed[L];
      if (+L > S.currentLevel) return;
      if (f.type === 'asi') { var inc = {}; inc[f.a1] = (inc[f.a1] || 0) + 1; inc[f.a2] = (inc[f.a2] || 0) + 1; out[L] = { type: 'asi', inc: inc }; }
      else if (f.type === 'feat') out[L] = { type: 'feat', id: f.id, ability: f.ability || null };
    });
    return out;
  }

  // ------------------------------------------------------------------ prioridades
  var PRIO_ICON = { esencial: '◆◆◆◆', alta: '◆◆◆◇', media: '◆◆◇◇', baja: '◆◇◇◇', indiferente: '◇◇◇◇' };
  function renderPrio() {
    var tb = clear($('prioRows'));
    AB.forEach(function (a) {
      var tile = h('div', { class: 'prio-tile prio-' + S.priorities[a] });
      var gem = h('span', { class: 'prio-gems', 'aria-hidden': 'true' }, [PRIO_ICON[S.priorities[a]] || '']);
      var ps = h('select', { 'aria-label': 'Prioridad de ' + ES[a], onchange: function (e) {
        S.priorities[a] = e.target.value; tile.className = 'prio-tile prio-' + e.target.value; gem.textContent = PRIO_ICON[e.target.value] || ''; save();
      } });
      E.PRIO_LIST.forEach(function (p) { ps.appendChild(opt(p, p.charAt(0).toUpperCase() + p.slice(1), S.priorities[a] === p)); });
      function num(obj, label) {
        return h('label', { class: 'mini' }, [label, h('input', { type: 'number', min: 1, max: 24, value: obj[a] || '', placeholder: '—', onchange: function (e) {
          var v = parseInt(e.target.value, 10); if (v) obj[a] = v; else delete obj[a]; save();
        } })]);
      }
      tile.appendChild(h('div', { class: 'prio-head' }, [h('b', null, [ES[a]]), gem]));
      tile.appendChild(ps);
      tile.appendChild(h('div', { class: 'prio-nums' }, [num(S.targets, 'Objetivo'), num(S.mins, 'Mínimo')]));
      tb.appendChild(tile);
    });
  }
  $('suggest').addEventListener('click', function () {
    if (classUndecided()) return;
    var sug = DND_CLASSES[S.classes[0].id].suggested || {};
    AB.forEach(function (a) { S.priorities[a] = sug[a] || 'indiferente'; });
    save(); renderPrio();
  });
  $('clearPrio').addEventListener('click', function () { AB.forEach(function (a) { S.priorities[a] = 'indiferente'; }); S.targets = {}; S.mins = {}; save(); renderPrio(); });

  // ------------------------------------------------------------------ estrategia
  function renderStrategy() {
    var m = clear($('mode'));
    Object.keys(E.MODE_PRESETS).filter(function (k) { return k !== 'supervivencia' && k !== 'actual'; }).forEach(function (k) { m.appendChild(opt(k, E.MODE_PRESETS[k].es, S.mode === k)); });
    m.appendChild(opt('personalizado', 'Optimización personalizada (combinar pesos)', S.mode === 'personalizado'));
    var ps = clear($('playstyle'));
    Object.keys(DND_PLAYSTYLES).forEach(function (k) { ps.appendChild(opt(k, DND_PLAYSTYLES[k].es, S.playstyle === k)); });
    Array.prototype.forEach.call(document.querySelectorAll('input[name=search]'), function (r) { r.checked = r.value === S.search; });
    $('beam').value = S.beam; $('exFeats').value = S.exFeats; $('allFeats').checked = !!S.allFeats;
    renderWeights();
    $('searchHint').textContent = S.search === 'exhaustive'
      ? 'Exhaustivo: evalúa todas las distribuciones, bonificaciones y elecciones por nivel, pero sólo con tus dotes marcadas más las ' + S.exFeats + ' más útiles para tu estilo.'
      : 'Heurístico: considera todas las dotes que suben tus características prioritarias y conserva los ' + S.beam + ' mejores estados en cada nivel. Puede descartar combinaciones válidas poco prometedoras.';
  }
  function renderWeights() {
    var w = clear($('customWeights'));
    w.classList.toggle('hidden', S.mode !== 'personalizado');
    if (S.mode !== 'personalizado') return;
    if (!S.customWeights) S.customWeights = { w: JSON.parse(JSON.stringify(E.MODE_PRESETS.general.w)), cur: 0.5 };
    Object.keys(S.customWeights.w).forEach(function (k) {
      var out = h('span', null, [String(S.customWeights.w[k])]);
      w.appendChild(h('label', null, [E.COMP_ES[k], h('input', { type: 'range', min: 0, max: 6, step: 0.5, value: S.customWeights.w[k], oninput: function (e) {
        S.customWeights.w[k] = parseFloat(e.target.value); out.textContent = e.target.value; save();
      } }), out]));
    });
    var o2 = h('span', null, [String(S.customWeights.cur)]);
    w.appendChild(h('label', null, ['Peso del nivel actual', h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: S.customWeights.cur, oninput: function (e) {
      S.customWeights.cur = parseFloat(e.target.value); o2.textContent = e.target.value; save();
    } }), o2]));
  }
  $('mode').addEventListener('change', function (e) { S.mode = e.target.value; save(); renderStrategy(); });
  $('playstyle').addEventListener('change', function (e) { S.playstyle = e.target.value; save(); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=search]'), function (r) { r.addEventListener('change', function () { S.search = r.value; save(); renderStrategy(); }); });
  $('beam').addEventListener('change', function (e) { S.beam = Math.max(200, parseInt(e.target.value, 10) || 4000); save(); renderStrategy(); });
  $('exFeats').addEventListener('change', function (e) { S.exFeats = Math.max(0, Math.min(20, parseInt(e.target.value, 10) || 0)); save(); renderStrategy(); });
  $('allFeats').addEventListener('change', function (e) { S.allFeats = e.target.checked; save(); });

  // ------------------------------------------------------------------ dotes
  (function () { var t = $('featTag'); Object.keys(DND_FEAT_TAGS).forEach(function (k) { t.appendChild(opt(k, DND_FEAT_TAGS[k])); }); })();
  ['featSearch', 'featTag', 'featFilter'].forEach(function (id) { $(id).addEventListener('input', renderFeats); });
  function preText(p) {
    var t = [];
    if (p.ab) Object.keys(p.ab).forEach(function (a) { t.push(ES[a] + ' ' + p.ab[a]); });
    if (p.anyAb) t.push(p.anyAb.map(function (o) { return Object.keys(o).map(function (a) { return ES[a] + ' ' + o[a]; }).join(' y '); }).join(' o '));
    if (p.spell) t.push('lanzar conjuros');
    if (p.armor) t.push('armadura ' + { light: 'ligera', medium: 'intermedia', heavy: 'pesada' }[p.armor]);
    if (p.shield) t.push('escudos');
    if (p.martial) t.push('armas marciales');
    if (p.race) t.push('raza: ' + p.race.join('/'));
    if (p.level) t.push('nivel ' + p.level);
    if (p.feat) t.push('dote ' + (FEAT[p.feat] ? FEAT[p.feat].en : p.feat));
    if (p.campaign) t.push('campaña ' + p.campaign);
    if (p.other) t.push(p.other);
    return t.join(', ') || 'ninguno';
  }
  function asiText(f) { return f.asi ? '+' + f.asi.amt + ' ' + (f.asi.from === 'any' ? 'a cualquiera' : f.asi.from.map(function (a) { return ES[a]; }).join('/')) : 'sin mejora'; }
  function renderFeats() {
    var q = $('featSearch').value.trim().toLowerCase(), tag = $('featTag').value, fl = $('featFilter').value;
    var w = clear($('feats'));
    var list = DND_FEATS.filter(function (f) {
      if (!S.categories[f.cat] && !S.featPrefs[f.id]) return false;
      if (q && (f.en + ' ' + f.es).toLowerCase().indexOf(q) < 0) return false;
      if (tag && f.tags.indexOf(tag) < 0) return false;
      if (fl === 'half' && !f.asi) return false;
      if (fl === 'nohalf' && f.asi) return false;
      if (fl === 'marked' && !S.featPrefs[f.id]) return false;
      return true;
    }).sort(function (a, b) { return (S.featPrefs[b.id] ? 1 : 0) - (S.featPrefs[a.id] ? 1 : 0) || a.en.localeCompare(b.en); });
    list.forEach(function (f) {
      var ps = h('select', { onchange: function (e) { if (e.target.value) S.featPrefs[f.id] = e.target.value; else delete S.featPrefs[f.id]; save(); renderFeats(); } });
      PREFS.forEach(function (p) { ps.appendChild(opt(p[0], p[1], (S.featPrefs[f.id] || '') === p[0])); });
      if (f.stub) ps.disabled = true;
      var ut = h('input', { type: 'number', min: 0, max: 5, value: S.utilOverrides[f.id] != null ? S.utilOverrides[f.id] : f.util, title: 'Utilidad (0-5)', onchange: function (e) {
        var v = parseFloat(e.target.value); if (isNaN(v) || v === f.util) delete S.utilOverrides[f.id]; else S.utilOverrides[f.id] = v; save();
      } });
      w.appendChild(h('div', { class: 'feat pref-' + (S.featPrefs[f.id] || 'none') }, [
        h('div', null, [
          h('b', null, [f.en]), ' · ' + f.es + ' ',
          h('a', { href: f.url, target: '_blank', rel: 'noopener' }, ['↗']),
          ' ', h('span', { class: 'chip' }, [CAT_ES[f.cat] + ' · ' + f.src]),
          f.verified ? null : h('span', { class: 'chip warn' }, ['sin verificar']),
          f.rep ? h('span', { class: 'chip' }, ['repetible']) : null,
          h('div', { class: 'meta' }, [asiText(f) + ' · Requisitos: ' + preText(f.pre) + ' · ' + f.tags.map(function (t) { return DND_FEAT_TAGS[t]; }).join(', ')]),
          h('div', { class: 'meta' }, [f.sum])
        ]),
        h('div', null, [ps, h('label', { class: 'meta' }, ['Utilidad ', ut])])
      ]));
    });
    if (!list.length) w.appendChild(h('p', { class: 'hint', style: 'padding:.6rem' }, ['Ninguna dote coincide.']));
    var marked = Object.keys(S.featPrefs).filter(function (id) { return FEAT[id]; });
    $('featMarked').textContent = marked.length + (marked.length === 1 ? ' marcada' : ' marcadas');
    var fc = clear($('featChips'));
    marked.forEach(function (id) {
      fc.appendChild(h('span', { class: 'chip pref-chip pc-' + S.featPrefs[id], title: 'Quitar la marca', onclick: function () { delete S.featPrefs[id]; save(); renderFeats(); } },
        [FEAT[id].en + ' · ' + (PREFS.filter(function (p) { return p[0] === S.featPrefs[id]; })[0] || ['', ''])[1], h('i', { 'aria-hidden': 'true' }, ['✕'])]));
    });
  }

  // ------------------------------------------------------------------ configuración para el motor
  function engineCfg() {
    var classes = S.classes.map(function (c) { return { id: c.id, subclass: c.subclass, levels: S.classes.length === 1 ? S.targetLevel : c.levels }; });
    var r = currentRace();
    var cfg = {
      rolls: S.rolls.slice(), locks: S.locks, race: r, tasha: S.tasha, flexFrom: S.flexFrom, classes: classes,
      currentLevel: S.currentLevel, targetLevel: S.targetLevel, priorities: S.priorities, targets: S.targets, mins: S.mins,
      featPrefs: S.featPrefs, utilOverrides: S.utilOverrides, playstyle: S.playstyle, mode: S.mode, customWeights: S.customWeights,
      categories: S.categories, search: S.search, beamWidth: S.beam, exhaustiveFeats: S.exFeats, allFeats: S.allFeats, fixed: fixedForEngine()
    };
    if (r.custom) cfg.race.group = [];
    return cfg;
  }

  // ------------------------------------------------------------------ worker
  var worker = null, reqId = 0, pending = {}, fallbackLast = null;
  function getWorker() {
    if (worker) return worker;
    try {
      worker = new Worker('js/engine/worker.js?v=' + (window.FORJA_VERSION || '1'));
      worker.onmessage = function (ev) { var m = ev.data, p = pending[m.id]; if (!p) return; if (m.type === 'progress') p.progress(m.p, m.msg); else { delete pending[m.id]; m.type === 'error' ? p.reject(new Error(m.message)) : p.resolve(m); } };
      worker.onerror = function () { worker = null; };
    } catch (e) { worker = null; }
    return worker;
  }
  function call(msg, progress) {
    var w = getWorker();
    if (!w) return runLocal(msg, progress);
    return new Promise(function (resolve, reject) {
      var id = ++reqId; msg.id = id; pending[id] = { resolve: resolve, reject: reject, progress: progress || function () {} };
      w.postMessage(msg);
    });
  }
  /** Sin Worker (p. ej. abriendo el archivo con file://): se calcula en el hilo principal. */
  function runLocal(msg, progress) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try {
          if (msg.type === 'search') { fallbackLast = E.search(msg.cfg, DB, { progress: progress }); var r = {}; for (var k in fallbackLast) if (k !== 'detail') r[k] = fallbackLast[k]; resolve({ type: 'result', result: r }); }
          else if (msg.type === 'detail') resolve({ items: msg.keys.map(function (k) { return fallbackLast ? fallbackLast.detail(k) : null; }) });
          else if (msg.type === 'compare') resolve({ rows: E.compare(msg.cfg, DB, msg.variants, { progress: progress }) });
        } catch (e) { reject(e); }
      }, 30);
    });
  }
  function cancel() {
    if (worker) { worker.terminate(); worker = null; }
    Object.keys(pending).forEach(function (id) { pending[id].reject(new Error('CANCELADO')); delete pending[id]; });
  }
  $('cancel').addEventListener('click', cancel);
  function busy(on) {
    $('run').disabled = on; $('runSide').disabled = on; $('cmpRaces').disabled = on; $('cmpRolls').disabled = on;
    $('cancel').classList.toggle('hidden', !on || !worker); $('progress').classList.toggle('hidden', !on); $('sideProgress').classList.toggle('hidden', !on);
    $('runSide').classList.toggle('working', on);
    if (on) onProgress(0, 'Preparando…');
  }
  function onProgress(p, msg) {
    var pct = Math.round(p * 100) + '%';
    $('progressBar').style.width = pct; $('progressMsg').textContent = pct + ' · ' + msg;
    $('sideProgressBar').style.width = pct; $('sideProgressMsg').textContent = pct;
  }

  // ------------------------------------------------------------------ ejecutar
  var LAST = null, cache = {};
  $('run').addEventListener('click', run);
  $('runSide').addEventListener('click', function () { showTab('results'); run(); });
  function needRolls() {
    if (rollsReady()) return false;
    var w = clear($('warnings'));
    w.appendChild(h('div', { class: 'warnbox' }, ['La tirada activa está incompleta: escribe los seis valores o asigna una tirada guardada en la sección I.']));
    $('emptyResults').classList.add('hidden');
    return true;
  }
  function run() {
    if (needRolls()) return;
    var cfg = engineCfg(), key = JSON.stringify(cfg);
    $('variantTable').classList.add('hidden');
    if (cache[key]) { LAST = cache[key]; renderResults(); return; }
    busy(true);
    call({ type: 'search', cfg: cfg }, onProgress).then(function (m) {
      LAST = m.result; LAST.cfg = cfg; cache = {}; cache[key] = LAST; renderResults();
    }).catch(showError).then(function () { busy(false); });
  }
  function showError(e) {
    var w = clear($('warnings'));
    w.appendChild(h('div', { class: 'warnbox' }, [e.message === 'CANCELADO' ? 'Cálculo cancelado.' : 'Error: ' + e.message]));
  }

  function renderResults() {
    var R = LAST, w = clear($('warnings'));
    $('emptyResults').classList.add('hidden');
    (R.warnings || []).forEach(function (t) { w.appendChild(h('div', { class: 'warnbox' }, [t])); });
    if (!R.total) w.appendChild(h('div', { class: 'warnbox' }, ['No hay ninguna build válida con estas condiciones. Revisa dotes obligatorias, bloqueos, mínimos y prerrequisitos de multiclase.']));
    var scored = AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; });
    var a = R.answers, ans = $('answers');
    clear(ans).classList.toggle('hidden', !R.total);
    if (R.total) {
      ans.appendChild(h('h2', null, ['Respuestas rápidas']));
      var tgtCount = Object.keys(S.targets).length;
      var g = h('div', { class: 'answer' });
      g.appendChild(h('div', null, ['Características prioritarias en 18+ a nivel ' + S.currentLevel, h('b', null, [a.at18Current.count + ' de ' + scored.length]), a.at18Current.example ? 'Ejemplo: build #' + a.at18Current.example : '']));
      g.appendChild(h('div', null, ['En 18+ a nivel ' + S.targetLevel, h('b', null, [a.at18Target.count + ' de ' + scored.length])]));
      g.appendChild(h('div', null, ['En 20 a nivel ' + S.targetLevel, h('b', null, [String(a.at20Target.count)]), a.at20Target.example ? 'Ejemplo: build #' + a.at20Target.example : '']));
      var best = R.results[0];
      if (tgtCount && best) g.appendChild(h('div', null, ['Objetivos cumplidos por la mejor build (nivel ' + S.currentLevel + ')', h('b', null, [best.targetsMetCur + ' de ' + tgtCount])]));
      g.appendChild(h('div', null, ['Combinaciones válidas distintas', h('b', null, [String(R.total)]),
        (R.exhaustive ? 'Exhaustivo' : 'Heurístico') + ' · ' + R.stats.merged + ' equivalentes fusionadas · ' + (R.ms / 1000).toFixed(1) + ' s']));
      ans.appendChild(g);
      if (a.featVsAsi.length) {
        var t = h('table', null, [h('tr', null, [h('th', null, ['Nivel']), h('th', null, ['Mejor con mejora de característica']), h('th', null, ['Mejor con dote']), h('th', null, ['Conclusión'])])]);
        a.featVsAsi.forEach(function (x) {
          var c = !x.asi ? 'Sólo dote' : !x.feat ? 'Sólo mejora' : x.feat.score > x.asi.score ? 'Conviene la dote (+' + (x.feat.score - x.asi.score).toFixed(2) + ')' : x.feat.score < x.asi.score ? 'Conviene la mejora (+' + (x.asi.score - x.feat.score).toFixed(2) + ')' : 'Empate';
          t.appendChild(h('tr', null, [h('td', null, ['Nv ' + x.level]), h('td', null, [x.asi ? x.asi.score + ' (#' + x.asi.rank + ')' : '—']), h('td', null, [x.feat ? x.feat.score + ' (#' + x.feat.rank + ')' : '—']), h('td', null, [c])]));
        });
        ans.appendChild(h('details', null, [h('summary', null, ['¿Es mejor obtener una dote o aumentar características?']), t]));
      }
      ans.appendChild(h('p', { class: 'hint' }, ['Dotes candidatas evaluadas (' + R.candidates.length + '): ' + R.candidates.map(function (id) { return FEAT[id].en; }).join(', ') +
        '. Características indiferentes: ' + AB.filter(function (x) { return R.roles[x] === 'free'; }).map(function (x) { return ES[x]; }).join(', ') + '.']));
    }
    var fe = clear($('featured'));
    $('featuredTitle').classList.toggle('hidden', !R.featured.length);
    R.featured.forEach(function (d) { fe.appendChild(renderBuild(d)); });
    renderAll(1);
  }

  // ------------------------------------------------------------------ tarjeta de build
  function abilityCell(d, a) {
    var b = d.breakdown[a], scored = E.PRIO_W[S.priorities[a]] > 0, total = d.scores[a];
    var segs = [['base', b.base], ['race', b.race], ['asi', b.asi], ['feat-c', b.feat], ['special', b.special]].filter(function (x) { return x[1] > 0; });
    var sum = segs.reduce(function (s, x) { return s + x[1]; }, 0) || 1;
    var bar = h('div', { class: 'bar' }, segs.map(function (x) { return h('i', { class: x[0], style: 'width:' + (x[1] / sum * 100) + '%' }); }));
    var expr = [h('span', { style: 'color:var(--c-base)' }, [String(b.base)])];
    if (b.race) expr.push(h('span', { style: 'color:var(--c-race)' }, [sgn(b.race)]));
    if (b.asi) expr.push(h('span', { style: 'color:var(--c-asi)' }, [sgn(b.asi)]));
    if (b.feat) expr.push(h('span', { style: 'color:var(--c-feat)' }, [sgn(b.feat)]));
    if (b.special) expr.push(h('span', { style: 'color:var(--c-special)' }, [sgn(b.special)]));
    var cur = d.current[a] !== total ? h('div', { class: 'cur' }, ['Nv ' + d.currentLevel + ': ' + d.current[a]]) : null;
    return h('div', { class: 'stat' + (scored ? ' scored' : ''), title: b.sources.map(function (s) { return s.label; }).join('\n') || 'Tirada original' }, [
      h('div', { class: 'ab' }, [ES[a] + (scored ? ' · ' + S.priorities[a] : '')]), h('div', { class: 'v' }, [String(total)]),
      h('div', { class: 'm' }, [sgn(d.mods[a])]), h('div', { class: 'cur' }, expr), cur, bar]);
  }
  function timelineTable(d) {
    var t = h('table', { class: 'tl' });
    var hr = h('tr', null, [h('th', null, ['Car.'])]);
    d.timeline.forEach(function (c) { hr.appendChild(h('th', { class: c.current ? 'cur' : '' }, [c.label + (c.current ? ' (actual)' : '') + (c.target && !c.current ? ' (objetivo)' : '')])); });
    t.appendChild(hr);
    AB.forEach(function (a) {
      var tr = h('tr', null, [h('td', null, [h('b', null, [ES[a]])])]);
      d.timeline.forEach(function (c, i) {
        var kinds = d.hist.filter(function (x) { return (i === 0 ? false : x.level === c.level) && x.inc && x.inc[a]; });
        var k = kinds.length ? kinds[kinds.length - 1].kind : '';
        var title = kinds.map(function (x) { return sgn(x.inc[a]) + ' ' + (x.kind === 'feat' ? FEAT[x.id].en : x.kind === 'race' ? 'racial' : x.kind === 'asi' ? 'ASI' : x.source); }).join(', ');
        tr.appendChild(h('td', { class: (k ? 'chg-' + k : '') + (c.current ? ' cur' : ''), title: title || null }, [String(c.sc[a])]));
      });
      t.appendChild(tr);
    });
    return t;
  }
  function stepText(x) {
    var inc = Object.keys(x.inc || {}).map(function (a) { return sgn(x.inc[a]) + ' ' + ES[a]; }).join(', ');
    if (x.kind === 'race') return 'Nv 1 · racial ' + (inc || '—');
    if (x.kind === 'feat') return 'Nv ' + x.level + ' · ' + (FEAT[x.id] ? FEAT[x.id].en : x.id) + (inc ? ' (' + inc + ')' : '');
    if (x.kind === 'asi') return 'Nv ' + x.level + ' · ASI ' + inc;
    return 'Nv ' + x.level + ' · ' + (x.source || x.id) + ' ' + inc;
  }
  function renderBuild(d) {
    var isFav = S.favorites.some(function (f) { return f.key === d.key && f.cfgSig === sig(); });
    var inCmp = S.compare.some(function (f) { return f.key === d.key; });
    var head = h('div', { class: 'head' }, [
      h('div', null, [h('div', { class: 'title' }, ['#' + d.rank + ' · ' + d.name]),
        h('div', { class: 'chips' }, d.labels.map(function (l) { return h('span', { class: 'chip lbl' }, ['★ ' + l]); }))]),
      h('div', { class: 'score' }, [String(d.score), h('small', null, ['puntuación orientativa'])])
    ]);
    var stats = h('div', { class: 'stats' }, AB.map(function (a) { return abilityCell(d, a); }));
    var racial = Object.keys(d.racial.bonus).filter(function (a) { return d.racial.bonus[a]; }).map(function (a) {
      return sgn(d.racial.bonus[a]) + ' ' + ES[a] + (d.racial.freeAssign && d.racial.freeAssign[a] ? ' (indiferente: cualquiera)' : '');
    }).join(', ') || 'ninguna';
    var feats = h('div', { class: 'featlist' }, d.feats.length ? d.feats.map(function (f) {
      var inc = Object.keys(f.inc).map(function (a) { return sgn(f.inc[a]) + ' ' + ES[a]; }).join(', ');
      return h('span', { class: 'chip' + (f.pref ? ' on' : ''), title: f.sum }, ['Nv ' + f.level + ' · ', h('a', { href: f.url, target: '_blank', rel: 'noopener' }, [f.en]), inc ? ' (' + inc + ')' : '', f.verified ? '' : ' ⚠']);
    }) : [h('span', { class: 'hint' }, ['Sin dotes'])]);
    var asis = d.hist.filter(function (x) { return x.kind === 'asi' || x.kind === 'special'; }).map(stepText).join(' · ') || 'ninguna';
    var pros = h('ul', { class: 'pros' }, d.pros.map(function (t) { return h('li', null, [t]); }));
    var cons = h('ul', { class: 'cons' }, d.cons.map(function (t) { return h('li', null, [t]); }));
    var warns = d.warnings.length ? h('ul', { class: 'warns' }, d.warnings.map(function (t) { return h('li', null, [t]); })) : null;
    var parts = h('table', null, [h('tr', null, [h('th', null, ['Criterio']), h('th', null, ['Valor']), h('th', null, ['Peso']), h('th', null, ['Aporte'])])].concat(
      d.parts.map(function (p) { return h('tr', null, [h('td', null, [p.es]), h('td', null, [p.raw.toFixed(2)]), h('td', null, [String(p.weight)]), h('td', null, [(p.value >= 0 ? '+' : '') + p.value.toFixed(2)])]); })));
    // distribuciones equivalentes
    var free = d.freeAbs.map(function (a) { return ES[a]; }).join(', ');
    var perms = E.uniquePermutations(d.freeValues);
    var eq = h('div', null, [
      free ? h('p', null, ['Las características indiferentes (' + free + ') reciben ' + d.freeValues.join(', ') + ' en cualquier orden: ' + perms.length + ' distribuciones equivalentes.']) : null,
      free && perms.length > 1 ? h('ul', null, perms.slice(0, 12).map(function (p) { return h('li', null, [d.freeAbs.map(function (a, i) { return ES[a] + ' ' + p[i]; }).join(' / ')]); })) : null,
      d.alts.length ? h('p', null, ['Otros caminos que llegan exactamente al mismo resultado (' + d.altCount + ' en total; se muestran ' + d.alts.length + '):']) : null,
      d.alts.length ? h('ul', null, d.alts.map(function (al) {
        var base = AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; }).map(function (a) { return ES[a] + ' ' + al.base[a]; }).join(' / ');
        var rc = Object.keys(al.racial).filter(function (a) { return al.racial[a]; }).map(function (a) { return sgn(al.racial[a]) + ' ' + ES[a]; }).join(', ');
        return h('li', null, ['Base ' + base + ' · racial ' + (rc || '—') + ' · ' + al.steps.map(stepText).join(' · ')]);
      })) : null
    ]);
    var btns = h('div', { class: 'row' }, [
      h('button', { class: 'btn small' + (isFav ? '' : ' ghost'), onclick: function () { toggleFav(d); } }, [isFav ? '★ Favorita' : '☆ Guardar como favorita']),
      h('button', { class: 'btn small' + (inCmp ? '' : ' ghost'), onclick: function () { toggleCmp(d); } }, [inCmp ? '⇄ En comparación' : '⇄ Comparar'])
    ]);
    return h('div', { class: 'build' }, [head, stats,
      h('div', null, [h('b', null, ['Bonificaciones raciales: ']), racial + ' (' + d.racial.label + ')']),
      h('div', null, [h('b', null, ['Dotes: ']), feats]),
      h('div', null, [h('b', null, ['Mejoras por nivel: ']), asis]),
      h('p', { class: 'hint' }, [d.why]),
      h('div', { class: 'cols' }, [h('div', null, [h('h3', null, ['Ventajas']), pros]), h('div', null, [h('h3', null, ['Desventajas']), cons])]),
      warns ? h('div', null, [h('h3', null, ['Avisos']), warns]) : null,
      h('details', { open: true }, [h('summary', null, ['Evolución nivel a nivel']), timelineTable(d)]),
      h('details', null, [h('summary', null, ['Distribuciones equivalentes']), eq]),
      h('details', null, [h('summary', null, ['Desglose de la puntuación']), parts]),
      btns]);
  }

  // ------------------------------------------------------------------ todas las combinaciones
  var FILTER = { min: {}, feat: '', labeled: false }, PAGE = 20;
  function renderAll(page) {
    var R = LAST, wrap = $('allWrap');
    wrap.classList.toggle('hidden', !R || !R.total);
    if (!R || !R.total) return;
    var fw = clear($('allFilters'));
    AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; }).forEach(function (a) {
      fw.appendChild(h('label', null, [ES[a] + ' ≥ ', h('input', { type: 'number', value: FILTER.min[a] || '', onchange: function (e) { var v = parseInt(e.target.value, 10); if (v) FILTER.min[a] = v; else delete FILTER.min[a]; renderAll(1); } })]));
    });
    var fs = h('select', { onchange: function (e) { FILTER.feat = e.target.value; renderAll(1); } }, [opt('', 'Cualquier dote', !FILTER.feat)]);
    R.candidates.forEach(function (id) { fs.appendChild(opt(id, 'Con ' + FEAT[id].en, FILTER.feat === id)); });
    fw.appendChild(fs);
    fw.appendChild(h('label', { class: 'check' }, [h('input', { type: 'checkbox', checked: FILTER.labeled ? true : null, onchange: function (e) { FILTER.labeled = e.target.checked; renderAll(1); } }), 'Sólo recomendadas']));
    var list = R.compact.filter(function (c) {
      if (FILTER.labeled && !c.labels.length) return false;
      if (FILTER.feat && c.feats.indexOf(FILTER.feat) < 0) return false;
      return Object.keys(FILTER.min).every(function (a) { return c.scores[a] >= FILTER.min[a]; });
    });
    var lw = clear($('allList'));
    lw.appendChild(h('p', { class: 'hint' }, [list.length + ' resultados' + (R.compact.length < R.total ? ' (de los ' + R.compact.length + ' mejores de ' + R.total + ')' : '') + '. Haz clic para ver el detalle.']));
    var pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(page, pages);
    list.slice((page - 1) * PAGE, page * PAGE).forEach(function (c) {
      var holder = h('div');
      var row = h('div', { class: 'compact', onclick: function () {
        if (holder.firstChild) { clear(holder); return; }
        call({ type: 'detail', keys: [c.key] }).then(function (m) { if (m.items[0]) holder.appendChild(renderBuild(m.items[0])); });
      } }, [h('b', null, ['#' + c.rank]),
        h('span', null, [AB.map(function (a) { return ES[a] + ' ' + c.scores[a]; }).join(' · ') + ' — ' + (c.feats.map(function (id) { return FEAT[id].en; }).join(' + ') || 'sin dotes')]),
        h('span', null, [String(c.score)]), h('span', null, c.labels.length ? [h('span', { class: 'chip lbl' }, ['★'])] : [])]);
      lw.appendChild(row); lw.appendChild(holder);
    });
    var pg = clear($('pager'));
    for (var i = 1; i <= pages && i <= 50; i++) (function (i) { pg.appendChild(h('button', { class: 'btn small ghost' + (i === page ? ' on' : ''), onclick: function () { renderAll(i); } }, [String(i)])); })(i);
  }

  // ------------------------------------------------------------------ favoritas y comparación
  function sig() { return JSON.stringify([S.rolls, S.raceSel, S.classes, S.currentLevel, S.targetLevel]); }
  function cfgLabel() { var r = raceObj(); return (r ? r.es : '') + ' · ' + S.classes.map(function (c) { return DND_CLASSES[c.id].es; }).join('/') + ' · nv ' + S.currentLevel + '→' + S.targetLevel + ' · ' + S.rolls.join('/'); }
  function toggleFav(d) {
    var s = sig(), i = S.favorites.findIndex(function (f) { return f.key === d.key && f.cfgSig === s; });
    if (i >= 0) S.favorites.splice(i, 1); else { var c = JSON.parse(JSON.stringify(d)); c.cfgSig = s; c.cfgLabel = cfgLabel(); S.favorites.push(c); }
    save(); counts(); if (LAST) renderResults(); renderFavs();
  }
  function toggleCmp(d) {
    var i = S.compare.findIndex(function (f) { return f.key === d.key; });
    if (i >= 0) S.compare.splice(i, 1);
    else { if (S.compare.length >= 4) S.compare.shift(); var c = JSON.parse(JSON.stringify(d)); c.cfgLabel = cfgLabel(); S.compare.push(c); }
    save(); counts(); if (LAST) renderResults();
  }
  function counts() {
    $('cmpCount').textContent = S.compare.length; $('favCount').textContent = S.favorites.length;
    $('bankCount').textContent = S.rollSets.length; $('bankCount2').textContent = S.rollSets.length; $('bankCount3').textContent = S.rollSets.length;
    $('rollCmpCount').textContent = S.rollCmp.length;
    renderCompare(); renderFavs(); renderSummary(); renderPickSet(); renderRollCmp();
    if (!LAST_RANK && !$('rankOut').querySelector('.rankres, .warnbox')) rankEmpty();
  }
  function renderCompare() {
    var w = clear($('compareView'));
    w.appendChild(h('h2', null, ['Comparación (hasta 4 builds)']));
    if (!S.compare.length) { w.appendChild(h('p', { class: 'hint' }, ['Marca builds con «⇄ Comparar» en los resultados.'])); return; }
    var t = h('table', { class: 'cmp' });
    t.appendChild(h('tr', null, [h('th', null, [''])].concat(S.compare.map(function (d, i) {
      return h('th', null, ['#' + d.rank + ' · ' + d.cfgLabel, ' ', h('button', { class: 'btn small ghost', onclick: function () { S.compare.splice(i, 1); save(); counts(); renderCompare(); } }, ['✕'])]);
    }))));
    function row(label, fn) { t.appendChild(h('tr', null, [h('th', null, [label])].concat(S.compare.map(function (d) { return h('td', null, [fn(d)]); })))); }
    row('Puntuación', function (d) { return String(d.score); });
    AB.forEach(function (a) {
      var vals = S.compare.map(function (d) { return d.scores[a]; }), mx = Math.max.apply(null, vals);
      row(ES[a], function (d) { return h('span', { style: d.scores[a] === mx && new Set(vals).size > 1 ? 'color:var(--gold2);font-weight:bold' : '' }, [d.scores[a] + ' (' + sgn(d.mods[a]) + ')' + (d.current[a] !== d.scores[a] ? ' · nv ' + d.currentLevel + ': ' + d.current[a] : '')]); });
    });
    row('Dotes', function (d) { return d.feats.map(function (f) { return f.en + ' (nv ' + f.level + ')'; }).join(', ') || '—'; });
    row('Racial', function (d) { return Object.keys(d.racial.bonus).filter(function (a) { return d.racial.bonus[a]; }).map(function (a) { return sgn(d.racial.bonus[a]) + ' ' + ES[a]; }).join(', ') || '—'; });
    row('Etiquetas', function (d) { return d.labels.join(', ') || '—'; });
    row('Ventajas', function (d) { return h('ul', { class: 'pros' }, d.pros.map(function (x) { return h('li', null, [x]); })); });
    row('Desventajas', function (d) { return h('ul', { class: 'cons' }, d.cons.map(function (x) { return h('li', null, [x]); })); });
    w.appendChild(t);
  }
  function renderFavs() {
    var w = clear($('favView'));
    if (!S.favorites.length) { w.appendChild(h('div', { class: 'card' }, [h('p', { class: 'hint' }, ['Aún no hay favoritas.'])])); return; }
    S.favorites.forEach(function (d) {
      w.appendChild(h('p', { class: 'hint' }, [d.cfgLabel]));
      var el = renderBuild(d);
      w.appendChild(el);
    });
  }

  // ------------------------------------------------------------------ comparar razas / tiradas
  $('cmpRaces').addEventListener('click', function () {
    if (needRolls()) return;
    var cfg = engineCfg(), groups = {};
    DND_RACES.forEach(function (r) {
      if (!S.categories[r.cat]) return;
      var key = JSON.stringify([r.fixed, r.choose, r.flex, r.feat, r.tasha && S.tasha, r.group]);
      (groups[key] = groups[key] || []).push(r);
    });
    var variants = Object.keys(groups).map(function (k) { var g = groups[k]; return { id: g[0].id, label: g.map(function (r) { return r.es; }).join(', '), patch: { race: { id: g[0].id } }, beam: 400 }; });
    runVariants(cfg, variants, 'Raza (las razas con reglas idénticas se agrupan)');
  });
  $('cmpRolls').addEventListener('click', function () { showTab('bank'); rankEngine(); });
  // El resumen lateral se actualiza con cualquier cambio de la configuración.
  document.addEventListener('change', function () { setTimeout(renderSummary, 0); });
  function runVariants(cfg, variants, title) {
    busy(true);
    call({ type: 'compare', cfg: cfg, variants: variants }, onProgress).then(function (m) {
      var w = clear($('variantTable')); w.classList.remove('hidden');
      w.appendChild(h('h2', null, ['Comparativa: ' + title]));
      w.appendChild(h('p', { class: 'hint' }, ['Cálculo heurístico reducido con tus prioridades y dotes actuales. Usa «Forjar builds» con la opción elegida para el análisis completo.']));
      var t = h('table', null, [h('tr', null, [h('th', null, ['#']), h('th', null, [title]), h('th', null, ['Mejor build']), h('th', null, ['Nivel ' + S.currentLevel]), h('th', null, ['Puntuación'])])]);
      m.rows.forEach(function (r, i) {
        t.appendChild(h('tr', null, [h('td', null, [String(i + 1)]), h('td', null, [r.label]),
          h('td', null, [r.best ? r.best.name : (r.error || 'sin builds válidas')]),
          h('td', null, [r.best ? AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; }).map(function (a) { return ES[a] + ' ' + r.best.current[a]; }).join(' / ') : '—']),
          h('td', null, [r.best ? String(r.best.score) : '—'])]));
      });
      w.appendChild(t);
    }).catch(showError).then(function () { busy(false); });
  }


  // ------------------------------------------------------------------ banco de tiradas
  var BANK_PAGE = 1, BANK_PER = 25, LAST_RANK = null, BANK_ONLY_DUPS = false;
  (function () {
    var c = $('rankCrit');
    Object.keys(RollTools.CRITERIA).forEach(function (k) { c.appendChild(opt(k, RollTools.CRITERIA[k].es, k === 'suma')); });
    c.addEventListener('change', function () { $('wantWrap').classList.toggle('hidden', c.value !== 'buscar'); });
  })();
  function bulk(replace) {
    var res = RollTools.parse($('bulkText').value, { min: parseInt($('bulkMin').value, 10) || 3, max: parseInt($('bulkMax').value, 10) || 18, startIndex: replace ? 1 : S.rollSets.length + 1 });
    var before = replace ? 0 : S.rollSets.length;
    var seen = {}; (replace ? [] : S.rollSets).forEach(function (x) { var k = rollSig(x.rolls); if (!seen[k]) seen[k] = x.name; });
    var already = [];
    res.sets.forEach(function (x) { var k = rollSig(x.rolls); if (seen[k]) already.push({ line: x.line, rolls: x.rolls, as: seen[k] }); else seen[k] = x.name; });
    var list = (replace ? [] : S.rollSets).concat(res.sets.map(function (x) { return { name: x.name, rolls: x.rolls }; }));
    var merged = 0;
    if ($('bulkDedupe').checked) { var d = RollTools.dedupe(list); merged = list.length - d.length; list = d.map(function (x) { return { name: x.name + (x.dupes > 1 ? ' (×' + x.dupes + ')' : ''), rolls: x.rolls, dupes: x.dupes }; }); }
    S.rollSets = list; save(); counts(); renderRolls();
    var rep = clear($('bulkReport'));
    rep.appendChild(h('p', { class: 'ok' }, ['✔ ' + res.sets.length + ' tiradas leídas · ' + (S.rollSets.length - before) + ' nuevas en el banco' + (merged ? ' · ' + merged + ' repetidas unidas' : '') + '.']));
    if (already.length) rep.appendChild(h('details', { open: already.length < 6 ? true : null }, [h('summary', null, ['⚠ ' + already.length + (already.length === 1 ? ' tirada ya estaba' : ' tiradas ya estaban') + ' en el banco (repetidas)']),
      h('ul', { class: 'warns' }, already.map(function (a) { return h('li', null, ['Línea ' + a.line + ': ' + a.rolls.join(' ') + ' = «' + a.as + '»']); }))]));
    if (res.errors.length) rep.appendChild(h('details', { open: res.errors.length < 6 ? true : null }, [h('summary', null, ['⚠ ' + res.errors.length + ' líneas ignoradas']),
      h('ul', { class: 'warns' }, res.errors.map(function (e) { return h('li', null, ['Línea ' + e.line + ': «' + e.text + '» — ' + e.reason]); }))]));
    if (res.sets.length) $('bulkText').value = '';
    BANK_PAGE = 1; renderBank();
  }
  var bankOpener = null;
  function openBank() {
    bankOpener = document.activeElement;
    document.body.classList.add('bank-open');
    $('bankDrawer').setAttribute('aria-hidden', 'false');
    // Si el banco está vacío, se abre directamente «Pegar tiradas en bloque».
    if (!S.rollSets.length) $('bulkFold').open = true;
    setTimeout(function () { $('closeBank').focus(); }, 60);
  }
  function closeBank() {
    document.body.classList.remove('bank-open');
    $('bankDrawer').setAttribute('aria-hidden', 'true');
    if (bankOpener && bankOpener.focus) bankOpener.focus();
  }
  $('openBank').addEventListener('click', openBank);
  $('closeBank').addEventListener('click', closeBank);
  $('bankVeil').addEventListener('click', closeBank);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('bank-open')) closeBank(); });
  $('bulkAdd').addEventListener('click', function () { bulk(false); });
  $('bulkReplace').addEventListener('click', function () { if (!S.rollSets.length || confirmInline('bulkReplace')) bulk(true); });
  // Confirmación en dos clics (sin diálogos del navegador).
  var armed = {};
  function confirmInline(id, ask) {
    var b = $(id);
    if (armed[id]) { clearTimeout(armed[id].t); b.textContent = armed[id].txt; delete armed[id]; return true; }
    armed[id] = { txt: b.textContent, t: setTimeout(function () { b.textContent = armed[id].txt; delete armed[id]; }, 3000) };
    b.textContent = ask || '¿Seguro? Pulsa otra vez';
    return false;
  }
  $('bankClear').addEventListener('click', function () { if (confirmInline('bankClear')) { S.rollSets = []; save(); counts(); renderRolls(); renderBank(); rankEmpty(); } });
  $('bankExport').addEventListener('click', function () {
    $('bulkText').value = S.rollSets.map(function (x) { return x.name.replace(/[:=>]/g, ' ') + ': ' + x.rolls.join(' '); }).join('\n');
    $('bulkText').focus(); $('bulkText').select();
  });
  function wanted() { return (($('wantText').value || '').match(/\d+/g) || []).map(Number).slice(0, 6); }
  function wantMode() { var r = document.querySelector('input[name=wantMode]:checked'); return r ? r.value : 'minimo'; }
  function useSet(x) { S.rolls = x.rolls.slice(); S.locks = {}; save(); renderRolls(); renderLocks(); renderSummary(); }
  function useAndShow(x) { useSet(x); if (document.body.classList.contains('bank-open')) closeBank(); showTab('config'); flash($('rolls')); }
  $('rankRun').addEventListener('click', function () {
    if (!S.rollSets.length) { clear($('rankOut')).appendChild(h('div', { class: 'warnbox' }, ['El banco está vacío: pega tus tiradas primero.'])); return; }
    var crit = $('rankCrit').value, want = wanted();
    if (crit === 'buscar' && !want.length) { clear($('rankOut')).appendChild(h('div', { class: 'warnbox' }, ['Escribe los valores que necesitas, por ejemplo: 15 17 18.'])); return; }
    var r = RollTools.rank(S.rollSets, { criterion: crit, wanted: want, mode: wantMode(), top: parseInt($('rankTop').value, 10) });
    LAST_RANK = { crit: crit, want: want, mode: wantMode(), r: r };
    renderRank();
  });
  function renderRank() {
    var o = clear($('rankOut')), L = LAST_RANK, r = L.r;
    var title = L.crit === 'buscar' ? 'Top ' + r.rows.length + ' para ' + L.want.join(' · ') + (L.mode === 'exacto' ? ' (exactos)' : ' (al menos)') : 'Top ' + r.rows.length + ' · ' + RollTools.CRITERIA[L.crit].es;
    var card = h('div', { class: 'rankres' }, [h('h4', { class: 'rank-title' }, [h('span', { class: 'ico' }, ['🏆']), ' ' + title])]);
    if (r.fullMatches != null) card.appendChild(h('p', { class: r.fullMatches ? 'ok' : 'hint' }, [r.fullMatches
      ? r.fullMatches + ' de ' + r.total + ' tiradas cumplen todos los valores buscados.'
      : 'Ninguna de las ' + r.total + ' tiradas cumple todos los valores. Se muestran las más cercanas.']));
    r.rows.forEach(function (x) {
      var used = x.match ? x.match.usedIdx : [];
      var dice = h('div', { class: 'dice' }, x.set.rolls.map(function (v, i) { return { v: v, i: i }; }).sort(function (a, b) { return b.v - a.v; }).map(function (d) {
        var hit = used.indexOf(d.i) >= 0;
        return die(d.v, hit ? 'hit' : '', hit ? 'Cubre un valor buscado' : null);
      }));
      var info = [h('span', { class: 'chip' }, ['Suma ' + x.sum]), h('span', { class: 'chip' }, ['Mods ' + sgn(x.modSum)])];
      if (x.match) {
        info.push(h('span', { class: 'chip ' + (x.match.matched === x.match.total ? 'lbl' : 'warn') }, [x.match.matched + '/' + x.match.total + ' valores']));
        if (x.match.misses.length) info.push(h('span', { class: 'chip warn' }, ['Falta: ' + x.match.misses.join(', ')]));
        if (x.match.hits.some(function (hh) { return hh.got > hh.want; })) info.push(h('span', { class: 'chip' }, ['Usa ' + x.match.hits.filter(function (hh) { return hh.got > hh.want; }).map(function (hh) { return hh.got + ' para ' + hh.want; }).join(', ')]));
      }
      if (x.set.dupes > 1) info.push(h('span', { class: 'chip' }, ['salió ' + x.set.dupes + ' veces']));
      card.appendChild(h('div', { class: 'rankrow' + (x.rank <= 3 ? ' podium p' + x.rank : '') }, [
        h('div', { class: 'medal' }, [x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : '#' + x.rank]),
        h('div', null, [h('div', { class: 'rname' }, [x.set.name]), dice, h('div', { class: 'chips' }, info)]),
        h('div', { class: 'ractions' }, [h('button', { class: 'btn small', onclick: function () { useAndShow(x.set); } }, ['Usar']),
          h('button', { class: 'btn small ghost', onclick: function () { useSet(x.set); showTab('results'); run(); } }, ['Forjar builds']),
          cmpButton(x.set, null)])
      ]));
    });
    o.appendChild(card);
  }
  function rankEmpty() {
    var o = clear($('rankOut'));
    o.appendChild(h('div', { class: 'rank-empty' }, [
      h('div', { class: 'rank-empty-ico', 'aria-hidden': 'true' }, ['🏆']),
      h('p', null, [S.rollSets.length
        ? 'Tienes ' + S.rollSets.length + ' tiradas en el banco. Pulsa «Ver top» para ordenarlas o «según mi build» para ver cuál rinde mejor con tu personaje.'
        : 'Tu top aparecerá aquí. Primero guarda tiradas en el banco: pega tu lista en «Banco de tiradas».']),
      S.rollSets.length ? null : h('button', { class: 'btn small', onclick: openBank }, ['📜 Abrir el banco'])
    ]));
  }
  // ---- tiradas marcadas para comparar (sección V)
  function rollKey(set) { return set.name + '|' + set.rolls.join(','); }
  function rollMarked(set) { var k = rollKey(set); return S.rollCmp.some(function (x) { return rollKey(x) === k; }); }
  function cmpButton(set, extra) {
    var b = h('button', { class: 'btn small cmpbtn', type: 'button' });
    function paint() { var on = rollMarked(set); b.classList.toggle('on', on); b.classList.toggle('ghost', !on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? '✓ Para comparar' : '⇄ Comparar'; }
    b.addEventListener('click', function () {
      var k = rollKey(set), i = S.rollCmp.findIndex(function (x) { return rollKey(x) === k; });
      if (i >= 0) S.rollCmp.splice(i, 1);
      else {
        if (S.rollCmp.length >= ROLLCMP_MAX) S.rollCmp.shift();
        var c = { name: set.name, rolls: set.rolls.slice() };
        if (extra) { c.score = extra.score; c.build = extra.build; c.current = extra.current; c.scored = extra.scored; c.cfg = extra.cfg; }
        S.rollCmp.push(c);
      }
      save(); paint(); counts();
    });
    paint();
    return b;
  }
  function renderRollCmp() {
    var w = clear($('rollCmpView'));
    w.appendChild(h('h2', null, ['🎲 Tiradas marcadas (hasta ' + ROLLCMP_MAX + ')']));
    if (!S.rollCmp.length) { w.appendChild(h('p', { class: 'hint' }, ['Marca tiradas con «⇄ Comparar» en el Top de tiradas (sección I) y aparecerán aquí lado a lado.'])); return; }
    var t = h('table', { class: 'cmp rollcmp' });
    t.appendChild(h('tr', null, [h('th', null, [''])].concat(S.rollCmp.map(function (x, i) {
      return h('th', null, [h('div', { class: 'rname' }, [x.name]), h('div', { class: 'cmp-actions' }, [
        h('button', { class: 'btn small', onclick: function () { useAndShow(x); } }, ['Usar']),
        h('button', { class: 'btn small ghost', title: 'Quitar de la comparación', onclick: function () { S.rollCmp.splice(i, 1); save(); counts(); } }, ['✕'])])]);
    }))));
    var M = S.rollCmp.map(function (x) { return RollTools.metrics(x.rolls); });
    function row(label, vals, fmt, best, extraCls) {
      var real = vals.filter(function (v) { return v != null; });
      var top = best === 'max' ? Math.max.apply(null, real) : best === 'min' ? Math.min.apply(null, real) : null;
      t.appendChild(h('tr', { class: extraCls || null }, [h('th', null, [label])].concat(vals.map(function (v, i) {
        var win = best && v != null && v === top && new Set(real).size > 1;
        return h('td', { class: win ? 'best' : null }, [v == null ? '—' : fmt ? fmt(v, i) : String(v)]);
      }))));
    }
    t.appendChild(h('tr', null, [h('th', null, ['Dados'])].concat(M.map(function (m) { return h('td', null, [h('div', { class: 'dice sm' }, m.sorted.map(function (v) { return die(v); }))]); }))));
    row('Suma', M.map(function (m) { return m.sum; }), null, 'max');
    row('Modificadores', M.map(function (m) { return m.modSum; }), sgn, 'max');
    row('Valores ≥ 16', M.map(function (m) { return m.count(16); }), null, 'max');
    row('Mayor / menor', M.map(function (m) { return m.max * 100 + m.min; }), function (v) { return Math.floor(v / 100) + ' / ' + (v % 100); }, null);
    row('Puntuación (build)', S.rollCmp.map(function (x) { return x.score != null ? x.score : null; }), null, 'max', 'sep');
    row('Mejor build', S.rollCmp.map(function (x) { return x.build || null; }), function (v, i) {
      var x = S.rollCmp[i];
      return h('span', null, [v, x.current && x.scored ? h('small', { class: 'hint' }, [' · ' + x.scored.map(function (a) { return ES[a] + ' ' + x.current[a]; }).join(' / ')]) : null]);
    }, null);
    w.appendChild(h('div', { class: 'tablewrap' }, [t]));
    var any = S.rollCmp.some(function (x) { return x.score != null; });
    var cfgs = S.rollCmp.map(function (x) { return x.cfg; }).filter(Boolean);
    w.appendChild(h('div', { class: 'row' }, [
      h('button', { class: 'btn small', id: 'rollCmpEval', onclick: evalRollCmp }, [any ? '⚒ Recalcular según mi build actual' : '⚒ Evaluar según mi build']),
      h('span', { class: 'hint' }, [any && cfgs.length ? 'Puntuación calculada con: ' + cfgs[cfgs.length - 1] + '.' : 'Calcula la mejor build de cada tirada con tu raza, clase y prioridades actuales.'])
    ]));
  }
  function evalRollCmp() {
    if (!S.rollCmp.length) return;
    var b = $('rollCmpEval'); if (b) { b.disabled = true; b.textContent = 'Calculando…'; }
    var scored = AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; }), label = cfgLabel().split(' · ').slice(0, 3).join(' · ');
    var variants = S.rollCmp.map(function (x, i) { return { id: 'c' + i, label: x.name, patch: { rolls: x.rolls.slice(), locks: {} }, beam: 300 }; });
    call({ type: 'compare', cfg: engineCfg(), variants: variants }).then(function (m) {
      m.rows.forEach(function (r) {
        var x = S.rollCmp[+r.id.slice(1)]; if (!x) return;
        if (r.best) { x.score = r.best.score; x.build = r.best.name; x.current = r.best.current; x.scored = scored; x.cfg = label; }
        else { x.score = null; x.build = r.error || 'Sin builds válidas'; x.current = null; x.cfg = label; }
      });
      save(); renderRollCmp();
    }).catch(function (e) { if (b) { b.disabled = false; b.textContent = 'Error: ' + e.message; } });
  }
  // Ranking con el motor (raza, clase, prioridades y dotes actuales).
  function rankEngine() {
    if (!S.rollSets.length) { clear($('rankOut')).appendChild(h('div', { class: 'warnbox' }, ['El banco está vacío: pega tus tiradas primero.'])); return; }
    var n = Math.max(1, parseInt($('engineN').value, 10) || 30), want = wanted();
    var pre = RollTools.rank(S.rollSets, { criterion: $('rankCrit').value === 'buscar' && want.length ? 'buscar' : 'suma', wanted: want, mode: wantMode(), top: n }).rows;
    var variants = pre.map(function (x, i) { return { id: 'b' + x.idx, label: x.set.name, set: x.set, patch: { rolls: x.set.rolls.slice(), locks: {} }, beam: 300 }; });
    var byId = {}; variants.forEach(function (v) { byId[v.id] = v.set; });
    $('bankProgress').classList.remove('hidden'); $('rankCancel').classList.toggle('hidden', !getWorker()); $('rankEngine').disabled = true;
    call({ type: 'compare', cfg: engineCfg(), variants: variants.map(function (v) { return { id: v.id, label: v.label, patch: v.patch, beam: v.beam }; }) }, function (p, msg) {
      $('bankProgressBar').style.width = Math.round(p * 100) + '%'; $('bankProgressMsg').textContent = Math.round(p * 100) + '% · ' + msg;
    }).then(function (m) {
      var o = clear($('rankOut'));
      var top = parseInt($('rankTop').value, 10);
      var card = h('div', { class: 'rankres' }, [h('h4', { class: 'rank-title' }, [h('span', { class: 'ico' }, ['⚒']), ' Top ' + Math.min(top, m.rows.length) + ' según tu build']),
        h('p', { class: 'hint' }, [cfgLabel().split(' · ').slice(0, 3).join(' · ') + ' · ' + pre.length + ' tiradas evaluadas de ' + S.rollSets.length + ' (heurístico reducido; usa «Forjar builds» para el análisis completo).'])]);
      m.rows.slice(0, top).forEach(function (r, i) {
        var set = byId[r.id];
        var scored = AB.filter(function (a) { return E.PRIO_W[S.priorities[a]] > 0; });
        card.appendChild(h('div', { class: 'rankrow' + (i < 3 ? ' podium p' + (i + 1) : '') }, [
          h('div', { class: 'medal' }, [i < 3 ? ['🥇', '🥈', '🥉'][i] : '#' + (i + 1)]),
          h('div', null, [h('div', { class: 'rname' }, [set.name + (r.best ? ' · ' + r.best.score + ' pts' : '')]),
            h('div', { class: 'dice' }, set.rolls.slice().sort(function (a, b) { return b - a; }).map(function (v) { return die(v); })),
            h('div', { class: 'hint' }, [r.best ? r.best.name + ' — a nivel ' + S.currentLevel + ': ' + scored.map(function (a) { return ES[a] + ' ' + r.best.current[a]; }).join(' / ') : (r.error || 'Sin builds válidas')])]),
          h('div', { class: 'ractions' }, [h('button', { class: 'btn small', onclick: function () { useSet(set); showTab('results'); run(); } }, ['Forjar builds']),
            cmpButton(set, r.best ? { score: r.best.score, build: r.best.name, current: r.best.current, scored: scored, cfg: cfgLabel().split(' · ').slice(0, 3).join(' · ') } : null)])
        ]));
      });
      o.appendChild(card);
    }).catch(function (e) { clear($('rankOut')).appendChild(h('div', { class: 'warnbox' }, [e.message === 'CANCELADO' ? 'Cálculo cancelado.' : 'Error: ' + e.message])); })
      .then(function () { $('bankProgress').classList.add('hidden'); $('rankCancel').classList.add('hidden'); $('rankEngine').disabled = false; });
  }
  $('rankEngine').addEventListener('click', rankEngine);
  $('rankCancel').addEventListener('click', cancel);
  function renderBank() {
    var st = RollTools.summary(S.rollSets), sw = clear($('bankStats'));
    if (st) {
      var vals = Object.keys(st.freq).map(Number).sort(function (a, b) { return a - b; }), mx = Math.max.apply(null, vals.map(function (v) { return st.freq[v]; }));
      sw.appendChild(h('div', { class: 'answer' }, [
        h('div', null, ['Tiradas', h('b', null, [String(st.count)])]),
        h('div', null, ['Suma media', h('b', null, [st.avgSum.toFixed(1)])]),
        h('div', null, ['Suma mínima / mediana / máxima', h('b', null, [st.minSum + ' / ' + st.median + ' / ' + st.maxSum])])]));
      sw.appendChild(h('div', { class: 'histo', title: 'Frecuencia de cada valor en todo el banco' }, vals.map(function (v) {
        return h('div', null, [h('span', { class: 'hbar', style: 'height:' + Math.max(4, st.freq[v] / mx * 70) + 'px' }), h('small', null, [String(v)]), h('em', null, [String(st.freq[v])])]);
      })));
    } else sw.appendChild(h('p', { class: 'hint' }, ['Aún no hay tiradas en el banco. Pégalas en «Pegar tiradas en bloque» o guarda la tirada activa.']));
    var groups = {}; S.rollSets.forEach(function (x) { var k = rollSig(x.rolls); (groups[k] = groups[k] || []).push(x); });
    var dupSets = S.rollSets.filter(function (x) { return groups[rollSig(x.rolls)].length > 1; });
    var extra = S.rollSets.length - Object.keys(groups).length;
    var dw = clear($('bankDups'));
    if (!extra) { BANK_ONLY_DUPS = false; if (S.rollSets.length) dw.appendChild(h('p', { class: 'ok' }, ['✔ No hay tiradas repetidas en el banco.'])); }
    else {
      dw.appendChild(h('div', { class: 'dupbar' }, [
        h('span', null, ['⚠ ' + extra + (extra === 1 ? ' tirada repetida' : ' tiradas repetidas') + ' (' + dupSets.length + ' filas con los mismos valores).']),
        h('label', { class: 'check' }, [h('input', { type: 'checkbox', checked: BANK_ONLY_DUPS ? true : null, onchange: function (e) { BANK_ONLY_DUPS = e.target.checked; BANK_PAGE = 1; renderBank(); } }), 'Ver solo repetidas']),
        h('button', { class: 'btn small', id: 'bankMerge', title: 'Deja una sola fila por tirada (con el nombre de la primera)', onclick: function () {
          if (!confirmInline('bankMerge', '¿Unir? Pulsa otra vez')) return;
          S.rollSets = Object.keys(groups).map(function (k) { var g = groups[k]; return { name: g[0].name, rolls: g[0].rolls.slice(), dupes: g.reduce(function (a, x) { return a + (x.dupes || 1); }, 0) }; });
          BANK_ONLY_DUPS = false; save(); counts(); renderRolls(); renderBank();
        } }, ['Unir repetidas'])]));
    }
    var view = BANK_ONLY_DUPS ? dupSets.slice().sort(function (a, b) { return rollSig(a.rolls) < rollSig(b.rolls) ? -1 : 1; }) : S.rollSets;
    var lw = clear($('bankList')), pages = Math.max(1, Math.ceil(view.length / BANK_PER));
    BANK_PAGE = Math.min(BANK_PAGE, pages);
    view.slice((BANK_PAGE - 1) * BANK_PER, BANK_PAGE * BANK_PER).forEach(function (x) {
      var i = S.rollSets.indexOf(x), sumv = x.rolls.reduce(function (a, b) { return a + b; }, 0);
      var twins = groups[rollSig(x.rolls)].filter(function (y) { return y !== x; });
      lw.appendChild(h('div', { class: 'bankrow' + (twins.length ? ' dup' : '') }, [
        h('input', { class: 'rn', value: x.name, onchange: function (e) { x.name = e.target.value; save(); renderBank(); } }),
        h('div', { class: 'dice sm' }, x.rolls.map(function (v) { return die(v); })),
        twins.length ? h('span', { class: 'chip warn', title: 'Mismos valores que ' + namesList(twins) }, ['⚠ repetida ×' + (twins.length + 1)]) : h('span', { class: 'chip' }, ['Σ ' + sumv]),
        h('span', null, [h('button', { class: 'btn small ghost', onclick: function () { useAndShow(x); } }, ['Usar']),
          h('button', { class: 'btn small ghost', onclick: function () { S.rollSets.splice(i, 1); save(); counts(); renderRolls(); renderBank(); } }, ['✕'])])
      ]));
    });
    var pg = clear($('bankPager'));
    if (pages > 1) for (var p = 1; p <= pages; p++) (function (p) { pg.appendChild(h('button', { class: 'btn small ghost' + (p === BANK_PAGE ? ' on' : ''), onclick: function () { BANK_PAGE = p; renderBank(); } }, [String(p)])); })(p);
  }

  // ------------------------------------------------------------------ inicio
  $('startLevel').value = S.startLevel; $('currentLevel').value = S.currentLevel; $('targetLevel').value = S.targetLevel;
  renderRolls(); renderLocks(); renderCats(); renderRace(); renderClasses(); renderPrio(); renderStrategy(); renderFeats(); renderBank(); counts();
  if ($('ver')) $('ver').textContent = 'v' + (window.FORJA_VERSION || '');
})();
