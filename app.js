/* Pinguini e coda – Lodi on Ice (iPad)
   App di appoggio alla cassa: segna chi aspetta un pinguino e avvia i pinguini.
   NIENTE annunci, niente soldi: il pinguino è già pagato in cassa (buono pinguino).
   Tutto resta sull'iPad (localStorage): funziona anche senza internet. */
'use strict';

const VERSIONE = '2026-12-10';
const CHIAVE = 'lodi_pinguini_coda_v4';
const RICAMBIO_MIN = 2;   // minuti stimati tra rientro e nuova consegna (per la stima dell'attesa)

// ---------------- stato ----------------
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const statoVuoto = () => ({
  giorno: oggi(),
  imp: { quantita: 30, durataMin: 60, ultimiMin: 5, chiamate: true, sollecitoMin: 2 },  // pinguini 1-30
  pinguini: {},      // numero -> { nome, inizio, scadenza }
  riservati: {},     // numero -> id della persona in coda a cui spetta
  guasti: [],        // numeri fuori servizio
  coda: [],          // { id, nome, quanti, tipo: 'tutti'|'p'|'o', ts }
  avviati: 0,        // pinguini avviati oggi
  chiamate: {},      // numero -> { volte, ultima } richiami a voce del pinguino scaduto
  serviti: 0,        // persone servite dalla coda oggi
  attesaTot: 0,      // minuti di attesa sommati (per l'attesa media)
});
let S;
try { S = JSON.parse(localStorage.getItem(CHIAVE)) || statoVuoto(); } catch { S = statoVuoto(); }
S = Object.assign(statoVuoto(), S);
S.imp = Object.assign(statoVuoto().imp, S.imp);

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
const numeriTutti = () => Array.from({ length: S.imp.quantita }, (_, i) => i + 1);
const nomeN = n => `Pinguino ${n}`;
const iconaN = () => '🐧';
const vaBene = () => true;
const elencoN = nums => nums.map(nomeN).join(', ');
const persona = id => S.coda.find(p => p.id === id);
const riservatiDi = id => Object.keys(S.riservati).filter(n => S.riservati[n] === id).map(Number).sort((a, b) => a - b);
const nomeConQuanti = p => p.quanti > 1 ? `${p.nome} ×${p.quanti}` : p.nome;
const daQuanto = ms => ms < 60000 ? 'adesso' : `da ${minuti(ms)}`;
function minuti(ms) {
  const m = Math.round(ms / 60000);
  if (m <= 0) return 'subito';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

// ---------------- regole ----------------
// I pinguini liberi vanno in ordine alla gente in coda (il primo della coda prende il primo libero).
function assegna() {
  for (const n of Object.keys(S.riservati)) {
    const p = persona(S.riservati[n]);
    if (!p || S.pinguini[n] || S.guasti.includes(Number(n))) delete S.riservati[n];
  }
  for (const p of S.coda) {   // chi ha già più del dovuto (quanti abbassato) restituisce
    const r = riservatiDi(p.id);
    while (r.length > p.quanti) delete S.riservati[r.pop()];
  }
  const liberi = numeriTutti().filter(n => !S.pinguini[n] && !S.riservati[n] && !S.guasti.includes(n));
  for (const p of S.coda) {
    let mancano = p.quanti - riservatiDi(p.id).length;
    for (let i = 0; i < liberi.length && mancano > 0;) {
      if (vaBene(p, liberi[i])) { S.riservati[liberi.splice(i, 1)[0]] = p.id; mancano--; } else i++;
    }
    if (!liberi.length) break;
  }
}

// stima: tra quanto tocca a ogni persona in coda (simula i rientri)
function stime() {
  const adesso = Date.now(), dur = S.imp.durataMin * 60000, ricambio = RICAMBIO_MIN * 60000;
  const quando = numeriTutti().filter(n => !S.guasti.includes(n)).map(n => ({ n,
    t: S.pinguini[n] ? Math.max(adesso, S.pinguini[n].scadenza) + ricambio : adesso }));
  const out = {};
  for (const p of S.coda) {
    let fine = adesso;
    for (let k = 0; k < p.quanti; k++) {
      const adatti = quando.filter(q => vaBene(p, q.n)).sort((a, b) => a.t - b.t);
      if (!adatti.length) break;
      fine = Math.max(fine, adatti[0].t);
      adatti[0].t += dur + ricambio;
    }
    out[p.id] = fine - adesso;
  }
  return out;
}
function stimaPerNuovo(quanti, tipo = 'tutti') {
  const finto = { id: '__nuovo', nome: '', quanti, tipo, ts: Date.now() };
  S.coda.push(finto); const st = stime(); S.coda.pop();
  return st.__nuovo ?? 0;
}

function avviaPinguino(n, nome) {
  const adesso = Date.now();
  delete S.chiamate[n];
  S.pinguini[n] = { nome: nome || '', inizio: adesso, scadenza: adesso + S.imp.durataMin * 60000 };
  delete S.riservati[n];
  S.avviati++;
}

// ---------------- azioni ----------------
async function toccaPinguino(n) {
  const nol = S.pinguini[n];
  if (S.guasti.includes(n)) {
    const r = await scegli(`${nomeN(n)}`, 'È segnato FUORI SERVIZIO.', [
      { testo: '✅ Di nuovo in servizio', valore: 'ok', classe: 'verde' }, { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
    if (r === 'ok') { prima(); S.guasti = S.guasti.filter(x => x !== n); assegna(); salva(); disegna(); avviso(`${nomeN(n)} di nuovo in servizio`, true); }
    return;
  }
  if (S.riservati[n]) return chiamata(S.riservati[n]);
  if (!nol) {
    // libero e nessuno in coda: avvio diretto
    const nome = await chiediNome(`Avvia ${nomeN(n)}`, 'Nome di chi lo usa:', '', { conQuanti: false, ok: `${iconaN(n)} Avvia ${nomeN(n)}`, vuotoOk: true, extra: [{ testo: '⏱ Era già in pista (iPad acceso adesso)', valore: '__gia' }, { testo: '🔧 Fuori servizio', valore: '__guasto', classe: 'tenue' }] });
    if (nome === null) return;
    prima();
    if (nome.valore === '__gia') { ultimaCopia = null; return giaInPista(n, nome.nome); }
    if (nome.valore === '__guasto') { S.guasti.push(n); salva(); disegna(); avviso(`${nomeN(n)} fuori servizio`, true); return; }
    avviaPinguino(n, nome.nome); salva(); disegna();
    avviso(`${nomeN(n)} avviato${nome.nome ? ` · ${nome.nome}` : ''} · rientro alle ${hhmm(S.pinguini[n].scadenza)}`, true);
    return;
  }
  const resta = nol.scadenza - Date.now();
  const testo = el('p', {}, nol.nome ? el('b', {}, nol.nome) : 'Senza nome', ` · partito alle ${hhmm(nol.inizio)} · `,
    resta > 0 ? `rientro alle ${hhmm(nol.scadenza)} (mancano ${minuti(resta)})` : el('b', { style: 'color:#ff8a98' }, `tempo finito da ${minuti(-resta)}`));
  const r = await scegli(`${nomeN(n)}`, testo, [
    { testo: `${iconaN(n)} È RIENTRATO`, valore: 'rientro', classe: 'primario' },
    resta <= 0 ? { testo: '📣 Fallo richiamare dalla cassa adesso', valore: 'voce' } : null,
    { testo: '✏️ Cambia nome', valore: 'nome' },
    { testo: 'Annulla avvio (toccato per sbaglio)', valore: 'annulla', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'voce') {
    const c = S.chiamate[n] || { volte: 0 };
    if (await chiamaPinguino(n, Math.min(c.volte, 2))) { S.chiamate[n] = { volte: c.volte + 1, ultima: Date.now() }; salva(); disegna(); }
  } else if (r === 'rientro') {
    prima(); delete S.pinguini[n]; delete S.chiamate[n]; assegna(); salva(); disegna();
    const chi = S.riservati[n] ? persona(S.riservati[n]) : null;
    avviso(chi ? `${nomeN(n)} rientrato → chiama ${chi.nome.toUpperCase()}` : `${nomeN(n)} rientrato, ora è libero`, true);
  } else if (r === 'nome') {
    const nuovo = await chiediNome(`${nomeN(n)}`, 'Nome del cliente', nol.nome, { conQuanti: false, ok: 'Salva', vuotoOk: true });
    if (nuovo === null) return;
    prima(); S.pinguini[n].nome = nuovo.nome; salva(); disegna();
  } else if (r === 'annulla') {
    prima(); delete S.pinguini[n]; S.avviati = Math.max(0, S.avviati - 1); assegna(); salva(); disegna();
    avviso(`${nomeN(n)} di nuovo libero`, true);
  }
}

// iPad acceso a giornata iniziata: il pinguino era già fuori, si segna quanto gli manca (non conta tra gli avviati)
async function giaInPista(n, nome) {
  const scelte = [5, 10, 15, 20, 30, 40, 50, 60].filter(m => m <= S.imp.durataMin);
  const tasti = el('div', { class: 'scelte' }, scelte.map(m => el('button', { onclick: () => chiudiFinestra(m) }, `${m}'`)));
  const r = await apri(el('div', {}, el('h3', {}, `${nomeN(n)} già in pista`),
    el('p', {}, 'Quanti minuti gli mancano, più o meno? (guarda l\'ora di uscita sul buono)'), tasti,
    el('div', { class: 'bottoni' }, el('button', { class: 'pericolo', onclick: () => chiudiFinestra(0) }, 'Tempo già finito'),
      el('button', { class: 'tenue', onclick: () => chiudiFinestra(null) }, 'Annulla'))));
  if (r === null) return;
  prima();
  const scadenza = Date.now() + (r ? r * 60000 : -60000);
  S.pinguini[n] = { nome: nome || '', inizio: scadenza - S.imp.durataMin * 60000, scadenza };
  delete S.riservati[n]; assegna(); salva(); disegna();
  avviso(`${nomeN(n)} segnato in pista · rientro alle ${hhmm(scadenza)}`, true);
}

async function aggiungiInCoda() {
  const r = await chiediNome('Metti in coda', 'Come si chiama il cliente?', '', { conQuanti: true, ok: '＋ Metti in coda', stima: true });
  if (r === null) return;
  prima();
  const p = { id: nuovoId(), nome: r.nome, quanti: r.quanti, tipo: r.tipo, ts: Date.now() };
  S.coda.push(p); assegna(); salva(); disegna();
  const st = stime()[p.id] ?? 0, pos = S.coda.indexOf(p) + 1;
  if (riservatiDi(p.id).length >= p.quanti) avviso(`${p.nome}: c'è ${elencoN(riservatiDi(p.id))} libero, consegnalo subito`, true);
  else avviso(`${p.nome} è ${pos}° in coda · tocca a lui tra circa ${minuti(st)}`, true);
}

async function toccaPersona(id) {
  const p = persona(id); if (!p) return;
  if (riservatiDi(id).length) return chiamata(id);
  const pos = S.coda.indexOf(p) + 1, st = stime()[id] ?? 0;
  const r = await scegli(nomeConQuanti(p), `${pos}° in coda · in attesa ${daQuanto(Date.now() - p.ts)} · tocca a lui tra circa ${minuti(st)}`, [
    pos > 1 ? { testo: '⬆ Metti per primo', valore: 'su' } : null,
    { testo: '✏️ Cambia nome o numero di pinguini', valore: 'modifica' },
    { testo: 'Togli dalla coda', valore: 'togli', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'su') { prima(); S.coda = [p, ...S.coda.filter(x => x !== p)]; S.riservati = {}; assegna(); salva(); disegna(); avviso(`${p.nome} ora è il primo`, true); }
  else if (r === 'modifica') {
    const m = await chiediNome('Modifica', 'Nome del cliente', p.nome, { conQuanti: true, quanti: p.quanti, tipo: p.tipo, ok: 'Salva' });
    if (m === null) return;
    prima(); p.nome = m.nome; p.quanti = m.quanti; p.tipo = m.tipo; S.riservati = {}; assegna(); salva(); disegna();
  } else if (r === 'togli') { prima(); S.coda = S.coda.filter(x => x !== p); assegna(); salva(); disegna(); avviso(`${p.nome} tolto dalla coda`, true); }
}

// il pinguino (o i pinguini) di questa persona è pronto: chiamala
async function chiamata(id) {
  const p = persona(id); if (!p) return;
  const nums = riservatiDi(id), tutti = nums.length >= p.quanti;
  const testo = el('p', {}, 'Chiama ', el('b', {}, p.nome.toUpperCase()), ' · ', el('b', {}, elencoN(nums)),
    tutti ? '' : ` (pronti ${nums.length} di ${p.quanti}: per gli altri aspetta)`, ` · in coda ${daQuanto(Date.now() - p.ts)}`);
  const r = await scegli(`📣 Chiama ${p.nome}`, testo, [
    { testo: tutti ? `✅ ${p.nome} è qui: CONSEGNA E AVVIA` : `✅ Consegna i ${nums.length} pronti e avvia`, valore: 'consegna', classe: 'verde' },
    { testo: '🔁 Non risponde: lo rimetto in fondo alla coda', valore: 'fondo', classe: 'giallo' },
    { testo: 'Non c\'è più: togli dalla coda', valore: 'togli', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'consegna') {
    prima();
    for (const n of nums) avviaPinguino(n, p.nome);
    p.quanti -= nums.length;
    if (p.quanti <= 0) { S.coda = S.coda.filter(x => x !== p); S.serviti++; S.attesaTot += Math.round((Date.now() - p.ts) / 60000); }
    assegna(); salva(); disegna();
    avviso(`${elencoN(nums)} avviat${nums.length === 1 ? 'o' : 'i'} per ${p.nome} · rientro alle ${hhmm(S.pinguini[nums[0]].scadenza)}`, true);
  } else if (r === 'fondo') {
    prima(); for (const n of nums) delete S.riservati[n];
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
  const tastoChiamate = el('button', { class: tmp.chiamate ? 'si' : '', onclick: () => { tmp.chiamate = !tmp.chiamate; tastoChiamate.className = tmp.chiamate ? 'si' : ''; tastoChiamate.textContent = tmp.chiamate ? '📣 Chiamate automatiche: ACCESE' : '🔇 Chiamate automatiche: SPENTE'; } },
    tmp.chiamate ? '📣 Chiamate automatiche: ACCESE' : '🔇 Chiamate automatiche: SPENTE');
  const corpo = el('div', {},
    el('div', { class: 'scelte chiamate-imp' }, tastoChiamate, el('button', { onclick: () => provaCollegamento() }, '🔌 Prova collegamento')),
    el('p', { class: 'piccolo' }, 'Un pinguino col tempo finito viene chiamato a voce DALLA CASSA (impianto) SOLO se c\'è qualcuno in coda che aspetta un pinguino (poi sollecito e ultima chiamata, massimo 3 volte). Serve internet sull\'iPad e sulla cassa.'),
    riga('Numero di pinguini', 'quantita', 1, 30, 1),
    riga('Sollecito dopo (minuti)', 'sollecitoMin', 1, 10, 1),
    riga('Durata noleggio (minuti)', 'durataMin', 5, 180, 5),
    riga('Giallo negli ultimi (minuti)', 'ultimiMin', 1, 15, 1),
    el('p', {}, `Oggi: ${S.avviati} pinguini avviati · ${S.serviti} persone servite dalla coda${S.serviti ? ` · attesa media ${media} min` : ''}.`),
    el('p', { class: 'piccolo' }, `Versione ${VERSIONE}. I dati restano su questo iPad. Per non far spegnere lo schermo: Impostazioni dell'iPad › Schermo e luminosità › Blocco automatico › Mai.`));
  const r = await scegli('Impostazioni', corpo, [
    { testo: 'Salva', valore: 'salva', classe: 'primario' },
    { testo: '🧹 Nuova giornata (svuota pinguini e coda)', valore: 'azzera', classe: 'pericolo' },
    { testo: 'Chiudi', valore: null, classe: 'tenue' }]);
  if (r === 'salva') {
    prima(); S.imp = tmp;
    for (const n of Object.keys(S.pinguini)) if (Number(n) > tmp.quantita) delete S.pinguini[n];
    S.guasti = S.guasti.filter(n => n <= tmp.quantita);
    assegna(); salva(); disegna(); avviso('Impostazioni salvate', true);
  } else if (r === 'azzera') {
    const ok = await scegli('Nuova giornata?', 'Tolgo tutti i pinguini in pista e tutta la coda. I numeri di oggi ripartono da zero.', [
      { testo: 'Sì, svuota tutto', valore: 'si', classe: 'pericolo' }, { testo: 'No', valore: null, classe: 'tenue' }]);
    if (ok === 'si') { prima(); nuovaGiornata(); avviso('Nuova giornata: tutto libero', true); }
  }
}
function nuovaGiornata() {
  const imp = S.imp, guasti = S.guasti;
  S = statoVuoto(); S.imp = imp; S.guasti = guasti; salva(); disegna();
}

// ---------------- disegno ----------------
function disegna() {
  assegna();
  const adesso = Date.now(), ultimi = S.imp.ultimiMin * 60000;
  // griglia
  const g = $('#griglia'); g.replaceChildren();
  for (const n of numeriTutti()) {
    const nol = S.pinguini[n], ris = S.riservati[n] ? persona(S.riservati[n]) : null;
    let classe = 'libero', nome = '', t = 'libero';
    if (S.guasti.includes(n)) { classe = 'guasto'; t = 'fuori servizio'; }
    else if (nol) {
      const resta = nol.scadenza - adesso;
      nome = nol.nome;
      if (resta <= 0) { classe = 'scaduto'; t = `finito +${Math.max(1, Math.round(-resta / 60000))}'${S.chiamate[n] ? ` · 📣${S.chiamate[n].volte}` : ''}`; }
      else { classe = resta <= ultimi ? 'ultimi' : 'uso'; t = `${Math.ceil(resta / 60000)}' · ${hhmm(nol.scadenza)}`; }
    } else if (ris) { classe = 'riservato'; nome = ris.nome; t = 'da consegnare'; }
    g.append(el('button', { class: `pinguino ${classe}`, onclick: () => toccaPinguino(n), 'aria-label': `${nomeN(n)}: ${nome} ${t}` },
      el('span', { class: 'n' }, el('i', { class: 'ic' }, iconaN(n)), n), nome ? el('span', { class: 'nome' }, nome) : null, el('span', { class: 't' }, t)));
  }
  // chiamate
  const pronti = S.coda.filter(p => riservatiDi(p.id).length);
  const c = $('#chiamate'); c.replaceChildren();
  for (const p of pronti.slice(0, 3)) {
    const nums = riservatiDi(p.id);
    c.append(el('button', { class: 'chiama', onclick: () => chiamata(p.id) },
      el('span', { class: 'megafono' }, '📣'),
      el('span', { class: 'testo' }, el('small', {}, 'CHIAMA'), el('b', {}, p.nome.toUpperCase())),
      el('span', { class: 'quali' }, `${elencoN(nums)}${nums.length < p.quanti ? ` (${nums.length}/${p.quanti})` : ''}`),
      el('span', { class: 'vai' }, 'Consegna ›')));
  }
  if (pronti.length > 3) c.append(el('div', { class: 'piccolo', style: 'text-align:center' }, `…e altri ${pronti.length - 3} da chiamare (in giallo nella coda)`));
  // coda
  const st = stime(), l = $('#coda'); l.replaceChildren();
  S.coda.forEach((p, i) => {
    const pronto = riservatiDi(p.id).length > 0;
    l.append(el('li', { class: pronto ? 'pronto' : '' }, el('button', { onclick: () => toccaPersona(p.id) },
      el('span', { class: 'pos' }, i + 1),
      el('span', { class: 'chi' }, el('b', {}, nomeConQuanti(p)), el('span', {}, `in coda dalle ${hhmm(p.ts)} (${daQuanto(adesso - p.ts)})`)),
      el('span', { class: 'stima' }, pronto ? el('b', {}, 'CHIAMA') : [el('b', {}, `~${minuti(st[p.id] ?? 0)}`), 'attesa']))));
  });
  $('#coda-vuota').hidden = S.coda.length > 0;
  const chiedono = S.coda.reduce((a, p) => a + p.quanti, 0);
  $('#conta-coda').textContent = S.coda.length ? `${S.coda.length} ${S.coda.length === 1 ? 'persona' : 'persone'} · ne chiedono ${chiedono}` : '';
  // numeri in testata
  const fuori = Object.keys(S.pinguini).length, scaduti = Object.values(S.pinguini).filter(x => x.scadenza <= adesso).length;
  const liberi = numeriTutti().filter(n => !S.pinguini[n] && !S.guasti.includes(n)).length;
  const box = (num, testo) => el('div', {}, el('b', {}, num), el('span', {}, testo));
  $('#numeri').replaceChildren(box(liberi, 'liberi'), box(fuori, 'in pista'), box(scaduti, 'tempo finito'), box(S.coda.length, 'in coda'), box(S.avviati, 'avviati oggi'));
  $('#ora').textContent = hhmm(adesso);
}

// ---------------- finestre (niente alert/confirm del browser) ----------------
let chiudiFinestra = null;
function apri(contenuto) {
  return new Promise(ok => {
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
  let quanti = o.quanti || 1, tipo = o.tipo || 'tutti';
  const input = el('input', { type: 'text', value: iniziale || '', maxlength: 24, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': etichetta });
  const stima = el('div', { class: 'stima-grande' });
  const aggiornaStima = () => {
    if (!o.stima) return;
    const ms = stimaPerNuovo(quanti, tipo);
    stima.textContent = ms <= 0 ? '✅ Ce n\'è uno libero adesso' : `⏱ Tocca a lui tra circa ${minuti(ms)} · ${S.coda.length + 1}° in coda`;
  };
  const scelte = o.conQuanti ? el('div', { class: 'scelte' }, [1, 2, 3, 4].map(q => {
    const b = el('button', { class: q === quanti ? 'si' : '', onclick: () => { quanti = q; scelte.querySelectorAll('button').forEach((x, i) => x.className = i + 1 === q ? 'si' : ''); aggiornaStima(); } }, q);
    return b;
  })) : null;
  const errore = el('div', { class: 'piccolo', style: 'color:#ff8a98;min-height:20px' });
  const conferma = () => {
    const nome = input.value.trim().replace(/\s+/g, ' ');
    if (!nome && !o.vuotoOk) { errore.textContent = 'Scrivi il nome (basta il nome di battesimo)'; input.focus(); return; }
    chiudiFinestra({ nome: nome ? nome.charAt(0).toUpperCase() + nome.slice(1) : '', quanti, tipo, valore: 'ok' });
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); conferma(); } });
  const corpo = el('div', {}, el('h3', {}, titolo),
    el('div', { class: 'campo' }, el('label', {}, etichetta), input),
    o.conQuanti ? el('div', { class: 'campo' }, el('label', {}, 'Quanti pinguini?'), scelte) : null,
    stima, errore,
    el('div', { class: 'bottoni' },
      el('button', { class: 'primario', onclick: conferma }, o.ok || 'OK'),
      ...(o.extra || []).map(b => el('button', { class: b.classe || '', onclick: () => { const v = input.value.trim().replace(/\s+/g, ' '); chiudiFinestra({ nome: v ? v.charAt(0).toUpperCase() + v.slice(1) : '', quanti, tipo, valore: b.valore }); } }, b.testo)),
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

// ---------------- richiami a voce: li dice la CASSA (PC collegato all'impianto), NON l'iPad ----------------
// L'iPad manda al centralino "pinguino N, livello L" (solo numero e livello, mai nomi) e la cassa di Lodi lo legge ogni 3 s.
// Si chiama SOLO se in coda c'è qualcuno che aspetta un pinguino.
const MAX_CHIAMATE = 3;
const CENTRALINO = 'https://piste-assistenza.leonardlab.workers.dev/api/richiami?pista=lodi&chiave=wAg16XYbq6s3oTC6nqfHiun2';
const statoInvio = { ultimoOk: 0, errore: '' };
async function mandaRichiamo(n, livello) {
  try {
    const r = await fetch(CENTRALINO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numero: n, livello }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('risposta ' + r.status);
    statoInvio.ultimoOk = Date.now(); statoInvio.errore = '';
    return true;
  } catch (e) {
    statoInvio.errore = navigator.onLine ? 'centralino non raggiungibile' : 'iPad senza internet';
    avviso(`⚠ Richiamo del pinguino ${n} NON mandato alla cassa (${statoInvio.errore})`);
    return false;
  }
}
async function chiamaPinguino(n, livello) {
  const ok = await mandaRichiamo(n, livello);
  if (ok) avviso(`📣 Pinguino ${n}: richiamo mandato alla cassa`);
  return ok;
}
async function provaCollegamento() {
  try {
    const r = await fetch(CENTRALINO + '&dopo=999999999', { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    avviso(r.ok ? '✅ Collegamento con la cassa OK (nessun annuncio fatto)' : `⚠ Il centralino risponde male (${r.status})`);
  } catch { avviso(navigator.onLine ? '⚠ Centralino non raggiungibile' : '⚠ L\'iPad è senza internet: i richiami non arrivano alla cassa'); }
}
// c'è qualcuno in coda che sta ancora aspettando un pinguino (non tutti già pronti per lui)?
const qualcunoAspetta = () => S.coda.some(p => riservatiDi(p.id).length < p.quanti);
let controllando = false;
async function controllaChiamate() {
  if (controllando || !S.imp.chiamate || !qualcunoAspetta()) return;
  controllando = true;
  try {
    const adesso = Date.now(), pausa = Math.max(1, S.imp.sollecitoMin || 2) * 60000;
    for (const n of Object.keys(S.pinguini).map(Number).sort((a, b) => S.pinguini[a].scadenza - S.pinguini[b].scadenza)) {
      if (!S.pinguini[n] || S.pinguini[n].scadenza > adesso) continue;
      const c = S.chiamate[n] || { volte: 0, ultima: 0 };
      if (c.volte >= MAX_CHIAMATE || adesso - c.ultima < pausa) continue;
      if (!await mandaRichiamo(n, Math.min(c.volte, 2))) break;   // senza rete: riprova al prossimo giro
      S.chiamate[n] = { volte: c.volte + 1, ultima: adesso }; salva(); disegna();
    }
  } finally { controllando = false; }
}

// ---------------- avvio ----------------
function controllaGiorno() {
  // a giornata nuova (dopo le 5 di mattina) si riparte puliti, tenendo impostazioni e pinguini guasti
  if (S.giorno !== oggi() && new Date().getHours() >= 5) nuovaGiornata();
}
$('#btn-aggiungi').addEventListener('click', aggiungiInCoda);
$('#btn-imp').addEventListener('click', impostazioni);
controllaGiorno();
disegna();
setInterval(() => { controllaGiorno(); controllaChiamate(); if ($('#velo').hidden) disegna(); else $('#ora').textContent = hhmm(Date.now()); }, 5000);
// se un altro foglio dello stesso iPad cambia i dati (non dovrebbe), ricarica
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
