/* Pinguini e coda – Lodi on Ice (iPad)
   App di appoggio alla cassa: segna chi aspetta un pinguino e fa partire il tempo dei pinguini.
   A Lodi i pinguini NON sono numerati (e nemmeno i buoni): si conta quanti sono fuori e di chi.
   NIENTE annunci, niente soldi: il pinguino è già pagato in cassa (buono pinguino).
   Tutto resta sull'iPad (localStorage): funziona anche senza internet. */
'use strict';

const VERSIONE = '2026-12-09 senza numeri';
const CHIAVE = 'lodi_pinguini_coda_v2';
const RICAMBIO_MIN = 2;   // minuti stimati tra rientro e nuova consegna (per la stima dell'attesa)

// ---------------- stato ----------------
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const statoVuoto = () => ({
  giorno: oggi(),
  imp: { quantita: 20, durataMin: 60, ultimiMin: 5 },
  noleggi: [],       // pinguini in pista: { id, nome, quanti, inizio, scadenza }
  coda: [],          // { id, nome, quanti, ts }
  pronti: {},        // id persona in coda -> quanti pinguini rientrati sono tenuti per lei
  avviati: 0,        // pinguini dati oggi
  serviti: 0,        // persone servite dalla coda oggi
  attesaTot: 0,      // minuti di attesa sommati (per l'attesa media)
});
let S;
try { S = JSON.parse(localStorage.getItem(CHIAVE)) || statoVuoto(); } catch { S = statoVuoto(); }
S = Object.assign(statoVuoto(), S);
S.imp = Object.assign(statoVuoto().imp, S.imp);
try { localStorage.removeItem('lodi_pinguini_coda_v1'); } catch {}   // prova vecchia con i numeri

function salva() {
  try { localStorage.setItem(CHIAVE, JSON.stringify(S)); }
  catch { avviso('⚠ Memoria dell\'iPad piena: i dati potrebbero non restare salvati'); }
}
// annulla: copia dello stato prima di ogni azione
let ultimaCopia = null;
function prima() { ultimaCopia = JSON.stringify(S); }
function annullaUltima() {
  if (!ultimaCopia) return;
  S = JSON.parse(ultimaCopia); ultimaCopia = null; salva(); disegna(); avviso('Annullato');
}
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

// ---------------- utilità ----------------
const $ = s => document.querySelector(s);
function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of figli.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
  return e;
}
const hhmm = ts => new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const persona = id => S.coda.find(p => p.id === id);
const conQuanti = (nome, q) => q > 1 ? `${nome} ×${q}` : nome;
const pinguini = q => q === 1 ? '1 pinguino' : `${q} pinguini`;
const nomeNoleggio = n => n.nome || 'Senza nome';
function minuti(ms) {
  const m = Math.round(ms / 60000);
  if (m <= 0) return 'subito';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
const daQuanto = ms => ms < 60000 ? 'adesso' : `da ${minuti(ms)}`;
const maiuscola = s => { const v = (s || '').trim().replace(/\s+/g, ' '); return v ? v.charAt(0).toUpperCase() + v.slice(1) : ''; };

// ---------------- conti ----------------
const inPista = () => S.noleggi.reduce((a, n) => a + n.quanti, 0);
const tenuti = () => Object.values(S.pronti).reduce((a, q) => a + q, 0);
const liberi = () => Math.max(0, S.imp.quantita - inPista() - tenuti());   // in mano all'operatore, non promessi a nessuno

// I pinguini rientrati vanno in ordine alla gente in coda (il primo della coda prima di tutti).
function assegna() {
  for (const id of Object.keys(S.pronti)) {
    const p = persona(id);
    if (!p || S.pronti[id] <= 0) delete S.pronti[id];
    else if (S.pronti[id] > p.quanti) S.pronti[id] = p.quanti;
  }
  // se i pinguini sono diminuiti (impostazioni) si tolgono gli ultimi promessi
  let troppi = inPista() + tenuti() - S.imp.quantita;
  for (const p of [...S.coda].reverse()) {
    if (troppi <= 0) break;
    const togli = Math.min(troppi, S.pronti[p.id] || 0);
    if (togli) { S.pronti[p.id] -= togli; troppi -= togli; if (!S.pronti[p.id]) delete S.pronti[p.id]; }
  }
  let disp = liberi();
  for (const p of S.coda) {
    if (disp <= 0) break;
    const manca = p.quanti - (S.pronti[p.id] || 0);
    const dai = Math.min(manca, disp);
    if (dai > 0) { S.pronti[p.id] = (S.pronti[p.id] || 0) + dai; disp -= dai; }
  }
}

// stima: tra quanto tocca a ogni persona in coda (simula i rientri)
function stime(extra) {
  const adesso = Date.now(), dur = S.imp.durataMin * 60000, ricambio = RICAMBIO_MIN * 60000;
  const quando = [];
  for (let k = 0; k < Math.max(0, S.imp.quantita - inPista()); k++) quando.push(adesso);
  for (const n of S.noleggi) for (let k = 0; k < n.quanti; k++) quando.push(Math.max(adesso, n.scadenza) + ricambio);
  quando.sort((a, b) => a - b);
  const out = {};
  if (!quando.length) return out;
  for (const p of extra ? [...S.coda, extra] : S.coda) {
    let fine = adesso;
    for (let k = 0; k < p.quanti; k++) {
      const t = quando.shift();
      fine = Math.max(fine, t);
      quando.push(t + dur + ricambio); quando.sort((a, b) => a - b);
    }
    out[p.id] = fine - adesso;
  }
  return out;
}
const stimaPerNuovo = quanti => stime({ id: '__nuovo', quanti })['__nuovo'] ?? 0;

function nuovoNoleggio(nome, quanti, scadenza) {
  const adesso = Date.now();
  scadenza = scadenza ?? adesso + S.imp.durataMin * 60000;
  const n = { id: nuovoId(), nome: nome || '', quanti, inizio: scadenza - S.imp.durataMin * 60000, scadenza };
  S.noleggi.push(n);
  return n;
}

// quanti ne sono rientrati (solo se il noleggio ne ha più di uno)
async function quantiRientrati(n) {
  if (n.quanti <= 1) return 1;
  return scegli(conQuanti(nomeNoleggio(n), n.quanti), 'Quanti pinguini sono rientrati?', [
    { testo: `Tutti e ${n.quanti}`, valore: n.quanti, classe: 'primario' },
    ...Array.from({ length: n.quanti - 1 }, (_, i) => ({ testo: `Solo ${i + 1}`, valore: i + 1 })),
    { testo: 'Annulla', valore: null, classe: 'tenue' }]);
}
function segnaRientro(n, quanti) {
  prima();
  n.quanti -= quanti;
  if (n.quanti <= 0) S.noleggi = S.noleggi.filter(x => x !== n);
  assegna(); salva(); disegna();
  const chi = S.coda.find(p => S.pronti[p.id]);
  avviso(chi ? `Rientrato → chiama ${chi.nome.toUpperCase()}` : `Rientrato · ${liberi() === 1 ? '1 pinguino libero' : `${liberi()} pinguini liberi`}`, true);
}

// ---------------- azioni ----------------
// dai un pinguino a chi è al banco (senza passare dalla coda)
async function daiPinguino() {
  const l = liberi();
  if (l <= 0) {
    const r = await scegli('Nessun pinguino libero', S.coda.length
      ? `I pinguini che rientrano vanno a chi è in coda (${S.coda.length} ${S.coda.length === 1 ? 'persona' : 'persone'}). Metti il cliente in coda.`
      : 'Sono tutti in pista. Metti il cliente in coda: lo chiami quando ne rientra uno.', [
      { testo: '＋ Metti in coda', valore: 'coda', classe: 'primario' },
      { testo: '⏱ Segna un pinguino che era già in pista', valore: 'gia' },
      { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
    if (r === 'coda') return aggiungiInCoda();
    if (r === 'gia') return giaInPista();
    return;
  }
  const r = await chiediNome('Dai un pinguino', 'Nome del cliente (facoltativo: aiuta a sapere di chi è)', '', {
    conQuanti: true, maxQuanti: Math.min(4, l), ok: '▶ Consegna e fai partire il tempo', vuotoOk: true,
    extra: [{ testo: '⏱ Era già in pista (iPad acceso adesso)', valore: 'gia' }] });
  if (r === null) return;
  if (r.valore === 'gia') return giaInPista(r.nome, r.quanti, true);
  prima();
  const n = nuovoNoleggio(r.nome, r.quanti); S.avviati += r.quanti; assegna(); salva(); disegna();
  avviso(`${r.quanti > 1 ? `${r.quanti} pinguini` : 'Pinguino'} a ${nomeNoleggio(n)} · rientro entro le ${hhmm(n.scadenza)}`, true);
}

// iPad acceso a giornata iniziata: pinguini già fuori, si segna quanto manca (non contano tra i dati oggi)
async function giaInPista(nome = '', quanti = 1, chiesto = false) {
  const posto = S.imp.quantita - inPista();
  if (posto <= 0) { avviso(`Sono già segnati tutti i ${S.imp.quantita} pinguini in pista`); return; }
  if (!chiesto) {
    const r = await chiediNome('Pinguino già in pista', 'Nome del cliente (facoltativo)', '', { conQuanti: true, maxQuanti: Math.min(4, posto), ok: 'Avanti ›', vuotoOk: true });
    if (r === null) return;
    nome = r.nome; quanti = r.quanti;
  }
  const scelte = [5, 10, 15, 20, 30, 40, 50, 60].filter(m => m <= S.imp.durataMin);
  const m = await apri(el('div', {}, el('h3', {}, `${conQuanti(nome || 'Pinguino', quanti)} già in pista`),
    el('p', {}, 'Quanti minuti gli mancano, più o meno?'),
    el('div', { class: 'scelte' }, scelte.map(x => el('button', { onclick: () => chiudiFinestra(x) }, `${x}'`))),
    el('div', { class: 'bottoni' }, el('button', { class: 'pericolo', onclick: () => chiudiFinestra(0) }, 'Tempo già finito'),
      el('button', { class: 'tenue', onclick: () => chiudiFinestra(null) }, 'Annulla'))));
  if (m === null) return;
  prima();
  quanti = Math.min(quanti, S.imp.quantita - inPista());
  const n = nuovoNoleggio(nome, quanti, Date.now() + (m ? m * 60000 : -60000));
  assegna(); salva(); disegna();
  avviso(`${conQuanti(nomeNoleggio(n), quanti)} segnato in pista · rientro entro le ${hhmm(n.scadenza)}`, true);
}

// rientro: si sceglie di chi era (i più in ritardo in cima); se non si sa, va bene "non so di chi"
async function rientro() {
  if (!S.noleggi.length) { avviso('Nessun pinguino segnato in pista'); return; }
  const ordinati = [...S.noleggi].sort((a, b) => a.scadenza - b.scadenza);
  const adesso = Date.now();
  const lista = el('div', { class: 'lista-scelta' }, ordinati.map(n => {
    const resta = n.scadenza - adesso;
    return el('button', { class: resta <= 0 ? 'scad' : '', onclick: () => chiudiFinestra(n.id) },
      el('span', {}, conQuanti(nomeNoleggio(n), n.quanti)),
      el('small', {}, resta <= 0 ? `finito da ${minuti(-resta)}` : `entro le ${hhmm(n.scadenza)}`));
  }));
  const r = await apri(el('div', {}, el('h3', {}, '🐧 Di chi è il pinguino rientrato?'),
    el('p', {}, 'In cima quelli col tempo già finito.'), lista,
    el('div', { class: 'bottoni' },
      el('button', { class: 'giallo', onclick: () => chiudiFinestra('__nonso') }, 'Non so di chi (tolgo il più in ritardo)'),
      el('button', { class: 'tenue', onclick: () => chiudiFinestra(null) }, 'Annulla'))));
  if (r === null) return;
  const n = r === '__nonso' ? ordinati[0] : S.noleggi.find(x => x.id === r);
  if (!n) return;
  const q = r === '__nonso' ? 1 : await quantiRientrati(n);
  if (q === null) return;
  segnaRientro(n, q);
}

// tocco su un noleggio in pista
async function toccaNoleggio(id) {
  const n = S.noleggi.find(x => x.id === id); if (!n) return;
  const resta = n.scadenza - Date.now();
  const testo = el('p', {}, `${pinguini(n.quanti)} · partito alle ${hhmm(n.inizio)} · `,
    resta > 0 ? `rientro entro le ${hhmm(n.scadenza)} (mancano ${minuti(resta)})` : el('b', { style: 'color:#ff8a98' }, `tempo finito da ${minuti(-resta)}`));
  const r = await scegli(conQuanti(nomeNoleggio(n), n.quanti), testo, [
    { testo: n.quanti > 1 ? '🐧 RIENTRATI' : '🐧 È RIENTRATO', valore: 'rientro', classe: 'verde' },
    { testo: '✏️ Cambia nome', valore: 'nome' },
    { testo: 'Annulla (segnato per sbaglio)', valore: 'annulla', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'rientro') {
    const q = await quantiRientrati(n);
    if (q !== null) segnaRientro(n, q);
  } else if (r === 'nome') {
    const nuovo = await chiediNome('Cambia nome', 'Nome del cliente', n.nome, { ok: 'Salva', vuotoOk: true });
    if (nuovo === null) return;
    prima(); n.nome = nuovo.nome; salva(); disegna();
  } else if (r === 'annulla') {
    prima(); S.noleggi = S.noleggi.filter(x => x !== n); S.avviati = Math.max(0, S.avviati - n.quanti); assegna(); salva(); disegna();
    avviso('Tolto dalla pista', true);
  }
}

async function aggiungiInCoda() {
  const r = await chiediNome('Metti in coda', 'Come si chiama il cliente?', '', { conQuanti: true, ok: '＋ Metti in coda', stima: true });
  if (r === null) return;
  prima();
  const p = { id: nuovoId(), nome: r.nome, quanti: r.quanti, ts: Date.now() };
  S.coda.push(p); assegna(); salva(); disegna();
  const st = stime()[p.id] ?? 0, pos = S.coda.indexOf(p) + 1;
  if ((S.pronti[p.id] || 0) >= p.quanti) avviso(`${p.nome}: c'è un pinguino libero, consegnalo subito`, true);
  else avviso(`${p.nome} è ${pos}° in coda · pinguino tra circa ${minuti(st)}`, true);
}

async function toccaPersona(id) {
  const p = persona(id); if (!p) return;
  if (S.pronti[id]) return chiamata(id);
  const pos = S.coda.indexOf(p) + 1, st = stime()[id] ?? 0;
  const r = await scegli(conQuanti(p.nome, p.quanti), `${pos}° in coda · in attesa ${daQuanto(Date.now() - p.ts)} · pinguino tra circa ${minuti(st)}`, [
    pos > 1 ? { testo: '⬆ Metti per primo', valore: 'su' } : null,
    { testo: '✏️ Cambia nome o numero di pinguini', valore: 'modifica' },
    { testo: 'Togli dalla coda', valore: 'togli', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'su') { prima(); S.coda = [p, ...S.coda.filter(x => x !== p)]; S.pronti = {}; assegna(); salva(); disegna(); avviso(`${p.nome} ora è il primo`, true); }
  else if (r === 'modifica') {
    const m = await chiediNome('Modifica', 'Nome del cliente', p.nome, { conQuanti: true, quanti: p.quanti, ok: 'Salva' });
    if (m === null) return;
    prima(); p.nome = m.nome; p.quanti = m.quanti; assegna(); salva(); disegna();
  } else if (r === 'togli') { prima(); S.coda = S.coda.filter(x => x !== p); assegna(); salva(); disegna(); avviso(`${p.nome} tolto dalla coda`, true); }
}

// ci sono pinguini pronti per questa persona: chiamala
async function chiamata(id) {
  const p = persona(id); if (!p) return;
  const pr = S.pronti[id] || 0, tutti = pr >= p.quanti;
  const testo = el('p', {}, 'Chiama ', el('b', {}, p.nome.toUpperCase()), ` · ${tutti ? (p.quanti === 1 ? 'il suo pinguino è pronto' : `i suoi ${p.quanti} pinguini sono pronti`) : `pronti ${pr} di ${p.quanti}`}`,
    ` · in coda ${daQuanto(Date.now() - p.ts)}`);
  const r = await scegli(`📣 Chiama ${p.nome}`, testo, [
    { testo: tutti ? `✅ ${p.nome} è qui: CONSEGNA E FAI PARTIRE` : `✅ Consegna i ${pr} pronti e fai partire`, valore: 'consegna', classe: 'verde' },
    { testo: '🔁 Non risponde: lo rimetto in fondo alla coda', valore: 'fondo', classe: 'giallo' },
    { testo: 'Non c\'è più: togli dalla coda', valore: 'togli', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'consegna') {
    prima();
    const n = nuovoNoleggio(p.nome, pr); S.avviati += pr; delete S.pronti[id];
    p.quanti -= pr;
    if (p.quanti <= 0) { S.coda = S.coda.filter(x => x !== p); S.serviti++; S.attesaTot += Math.round((Date.now() - p.ts) / 60000); }
    assegna(); salva(); disegna();
    avviso(`${pr > 1 ? `${pr} pinguini` : 'Pinguino'} a ${p.nome} · rientro entro le ${hhmm(n.scadenza)}`, true);
  } else if (r === 'fondo') {
    prima(); delete S.pronti[id];
    S.coda = [...S.coda.filter(x => x !== p), p]; assegna(); salva(); disegna(); avviso(`${p.nome} rimesso in fondo alla coda`, true);
  } else if (r === 'togli') {
    prima(); S.coda = S.coda.filter(x => x !== p); assegna(); salva(); disegna(); avviso(`${p.nome} tolto dalla coda`, true);
  }
}

async function impostazioni() {
  const tmp = { ...S.imp };
  const riga = (etichetta, chiave, min, max, passo) => {
    const b = el('b', {}, tmp[chiave]);
    const cambia = d => { tmp[chiave] = Math.min(max, Math.max(min, tmp[chiave] + d)); b.textContent = tmp[chiave]; };
    return el('div', { class: 'riga-imp' }, el('span', {}, etichetta),
      el('div', { class: 'piu-meno' }, el('button', { onclick: () => cambia(-passo), 'aria-label': 'meno' }, '−'), b, el('button', { onclick: () => cambia(passo), 'aria-label': 'più' }, '+')));
  };
  const media = S.serviti ? Math.round(S.attesaTot / S.serviti) : 0;
  const corpo = el('div', {},
    riga('Pinguini disponibili (se uno si rompe, toglilo)', 'quantita', 1, 60, 1),
    riga('Durata noleggio (minuti)', 'durataMin', 5, 180, 5),
    riga('Arancio negli ultimi (minuti)', 'ultimiMin', 1, 15, 1),
    el('p', {}, `Oggi: ${S.avviati} pinguini dati · ${S.serviti} persone servite dalla coda${S.serviti ? ` · attesa media ${media} min` : ''}.`),
    el('p', { class: 'piccolo' }, `Versione ${VERSIONE}. I dati restano su questo iPad e il giorno dopo si riparte puliti. Per non far spegnere lo schermo: Impostazioni dell'iPad › Schermo e luminosità › Blocco automatico › Mai.`));
  const r = await scegli('Impostazioni', corpo, [
    { testo: 'Salva', valore: 'salva', classe: 'primario' },
    { testo: '🧹 Svuota tutto (pista e coda)', valore: 'azzera', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'salva') {
    prima(); S.imp = tmp; assegna(); salva(); disegna();
    avviso(inPista() > tmp.quantita ? `⚠ Segnati in pista ${inPista()} pinguini ma ne hai ${tmp.quantita}: controlla la lista` : 'Impostazioni salvate', true);
  } else if (r === 'azzera') {
    const ok = await scegli('Svuotare tutto?', 'Tolgo tutti i pinguini in pista e tutta la coda. I numeri di oggi ripartono da zero.', [
      { testo: 'Sì, svuota tutto', valore: 'si', classe: 'pericolo' }, { testo: 'No', valore: null, classe: 'tenue' }]);
    if (ok === 'si') { prima(); nuovaGiornata(); avviso('Tutto svuotato', true); }
  }
}
function nuovaGiornata() { const imp = S.imp; S = statoVuoto(); S.imp = imp; salva(); disegna(); }

// ---------------- disegno ----------------
function disegna() {
  assegna();
  const adesso = Date.now(), ultimi = S.imp.ultimiMin * 60000;
  // pinguini in pista (prima quelli che devono rientrare prima)
  const box = $('#noleggi'); box.replaceChildren();
  for (const n of [...S.noleggi].sort((a, b) => a.scadenza - b.scadenza)) {
    const resta = n.scadenza - adesso;
    const classe = resta <= 0 ? 'scaduto' : resta <= ultimi ? 'ultimi' : 'uso';
    const t = resta <= 0 ? `FINITO da ${Math.max(1, Math.round(-resta / 60000))}'` : `mancano ${Math.ceil(resta / 60000)}'`;
    box.append(el('button', { class: `noleggio ${classe}`, onclick: () => toccaNoleggio(n.id) },
      el('span', { class: `nome ${n.nome ? '' : 'senza'}` }, `🐧 ${conQuanti(nomeNoleggio(n), n.quanti)}`),
      el('span', { class: 't' }, t),
      el('span', { class: 'da' }, `rientro entro le ${hhmm(n.scadenza)}`)));
  }
  $('#pista-vuota').hidden = S.noleggi.length > 0;
  $('#btn-rientro').disabled = !S.noleggi.length;
  $('#conta-pista').textContent = inPista() ? `${pinguini(inPista())} su ${S.imp.quantita}` : '';
  // chiamate
  const pronti = S.coda.filter(p => S.pronti[p.id]);
  const c = $('#chiamate'); c.replaceChildren();
  for (const p of pronti.slice(0, 3)) {
    const pr = S.pronti[p.id];
    c.append(el('button', { class: 'chiama', onclick: () => chiamata(p.id) },
      el('span', { class: 'megafono' }, '📣'),
      el('span', { class: 'testo' }, el('small', {}, 'CHIAMA'), el('b', {}, p.nome.toUpperCase())),
      el('span', { class: 'quali' }, pr >= p.quanti ? (p.quanti === 1 ? 'pinguino pronto' : `${p.quanti} pinguini pronti`) : `pronti ${pr} di ${p.quanti}`),
      el('span', { class: 'vai' }, 'Consegna ›')));
  }
  if (pronti.length > 3) c.append(el('div', { class: 'piccolo', style: 'text-align:center' }, `…e altri ${pronti.length - 3} da chiamare (in giallo nella coda)`));
  // coda
  const st = stime(), l = $('#coda'); l.replaceChildren();
  S.coda.forEach((p, i) => {
    const pronto = !!S.pronti[p.id];
    l.append(el('li', { class: pronto ? 'pronto' : '' }, el('button', { onclick: () => toccaPersona(p.id) },
      el('span', { class: 'pos' }, i + 1),
      el('span', { class: 'chi' }, el('b', {}, conQuanti(p.nome, p.quanti)), el('span', {}, `in coda dalle ${hhmm(p.ts)} (${daQuanto(adesso - p.ts)})`)),
      el('span', { class: 'stima' }, pronto ? el('b', {}, 'CHIAMA') : [el('b', {}, `~${minuti(st[p.id] ?? 0)}`), 'attesa']))));
  });
  $('#coda-vuota').hidden = S.coda.length > 0;
  const chiedono = S.coda.reduce((a, p) => a + p.quanti, 0);
  $('#conta-coda').textContent = S.coda.length ? `${S.coda.length} ${S.coda.length === 1 ? 'persona' : 'persone'} · ${pinguini(chiedono)}` : '';
  // numeri in testata
  const scaduti = S.noleggi.filter(x => x.scadenza <= adesso).reduce((a, n) => a + n.quanti, 0);
  const b = (num, testo) => el('div', {}, el('b', {}, num), el('span', {}, testo));
  $('#numeri').replaceChildren(b(liberi(), 'liberi'), b(inPista(), 'in pista'), b(scaduti, 'tempo finito'), b(S.coda.length, 'in coda'), b(S.avviati, 'dati oggi'));
  $('#ora').textContent = hhmm(adesso);
}

// ---------------- finestre (niente alert/confirm del browser) ----------------
let chiudiFinestra = null;
function apri(contenuto) {
  return new Promise(ok => {
    if (chiudiFinestra) chiudiFinestra(null);
    const f = $('#finestra'); f.replaceChildren(contenuto);
    $('#velo').hidden = false;
    chiudiFinestra = v => { $('#velo').hidden = true; f.replaceChildren(); chiudiFinestra = null; ok(v); };
  });
}
$('#velo').addEventListener('click', e => { if (e.target.id === 'velo' && chiudiFinestra) chiudiFinestra(null); });
function bottoni(lista) {
  return el('div', { class: 'bottoni' }, lista.filter(Boolean).map(b => el('button', { class: b.classe || '', onclick: () => chiudiFinestra(b.valore) }, b.testo)));
}
function scegli(titolo, testo, lista) {
  return apri(el('div', {}, el('h3', {}, titolo), typeof testo === 'string' ? el('p', {}, testo) : testo, bottoni(lista)));
}
// nome (+ quanti pinguini). Restituisce {nome, quanti, valore} oppure null
function chiediNome(titolo, etichetta, iniziale, o = {}) {
  let quanti = o.quanti || 1;
  const max = o.maxQuanti || 4;
  const input = el('input', { type: 'text', value: iniziale || '', maxlength: 24, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': etichetta });
  const stima = el('div', { class: 'stima-grande' });
  const aggiornaStima = () => {
    if (!o.stima) return;
    const ms = stimaPerNuovo(quanti);
    stima.textContent = ms <= 0 ? '🐧 C\'è un pinguino libero adesso' : `⏱ Pinguino tra circa ${minuti(ms)} · ${S.coda.length + 1}° in coda`;
  };
  const scelte = o.conQuanti ? el('div', { class: 'scelte' }, Array.from({ length: max }, (_, i) => i + 1).map(q =>
    el('button', { class: q === quanti ? 'si' : '', onclick: () => { quanti = q; scelte.querySelectorAll('button').forEach((x, i) => x.className = i + 1 === q ? 'si' : ''); aggiornaStima(); } }, q))) : null;
  const errore = el('div', { class: 'piccolo', style: 'color:#ff8a98;min-height:20px' });
  const conferma = () => {
    const nome = maiuscola(input.value);
    if (!nome && !o.vuotoOk) { errore.textContent = 'Scrivi il nome (basta il nome di battesimo)'; input.focus(); return; }
    chiudiFinestra({ nome, quanti, valore: 'ok' });
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); conferma(); } });
  const corpo = el('div', {}, el('h3', {}, titolo),
    el('div', { class: 'campo' }, el('label', {}, etichetta), input),
    o.conQuanti ? el('div', { class: 'campo' }, el('label', {}, 'Quanti pinguini?'), scelte) : null,
    stima, errore,
    el('div', { class: 'bottoni' },
      el('button', { class: 'primario', onclick: conferma }, o.ok || 'OK'),
      ...(o.extra || []).map(b => el('button', { class: b.classe || '', onclick: () => chiudiFinestra({ nome: maiuscola(input.value), quanti, valore: b.valore }) }, b.testo)),
      el('button', { class: 'tenue', onclick: () => chiudiFinestra(null) }, 'Annulla')));
  aggiornaStima();
  const p = apri(corpo);
  setTimeout(() => input.focus(), 60);
  return p;
}

// ---------------- avvisi in basso (con "Annulla") ----------------
function avviso(testo, conAnnulla = false) {
  const box = $('#avvisi');
  const a = el('div', { class: 'avviso' }, el('span', {}, testo),
    conAnnulla && ultimaCopia ? el('button', { onclick: () => { a.remove(); annullaUltima(); } }, 'Annulla') : null);
  box.replaceChildren(a);
  setTimeout(() => a.remove(), conAnnulla ? 7000 : 4000);
}

// ---------------- avvio ----------------
function controllaGiorno() {
  // a giornata nuova (dopo le 5 di mattina) si riparte puliti, tenendo le impostazioni
  if (S.giorno !== oggi() && new Date().getHours() >= 5) nuovaGiornata();
}
$('#btn-aggiungi').addEventListener('click', aggiungiInCoda);
$('#btn-avvia').addEventListener('click', daiPinguino);
$('#btn-rientro').addEventListener('click', rientro);
$('#btn-imp').addEventListener('click', impostazioni);
controllaGiorno();
disegna();
setInterval(() => { controllaGiorno(); if ($('#velo').hidden) disegna(); else $('#ora').textContent = hhmm(Date.now()); }, 5000);
window.addEventListener('storage', e => { if (e.key === CHIAVE) { try { S = JSON.parse(e.newValue); disegna(); } catch {} } });

// schermo sempre acceso (dove l'iPad lo permette)
let blocco = null;
async function tieniAcceso() {
  try { if ('wakeLock' in navigator && !blocco && document.visibilityState === 'visible') { blocco = await navigator.wakeLock.request('screen'); blocco.addEventListener('release', () => { blocco = null; }); } } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tieniAcceso(); disegna(); } });
document.addEventListener('pointerdown', tieniAcceso, { once: true });
tieniAcceso();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
