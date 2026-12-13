/* =========================================================
   MOTEUR DE RECHERCHE GLOBAL PLEIN TEXTE (v13)
   - Indexe et recherche dans 100 % de l'application :
     Prières personnelles, Neuvaines, Intentions, Recueil (235),
     Chapelet, Lectures du jour, Bréviaire, Chants sacrés,
     La prière (66 textes + 10 guides), Imitation (114 chap.),
     CEC intégral (2 865 §§), Bible intégrale (73 livres),
     Somme théologique intégrale (613 questions / ~3 100 articles).
   - Chargement progressif léger + cache mémoire, 100 % hors ligne.
   ========================================================= */

const STOPWORDS = new Set([
  'les', 'des', 'une', 'que', 'qui', 'pour', 'dans', 'par', 'sur', 'avec', 'est', 'sont',
  'mais', 'plus', 'comme', 'tout', 'tous', 'toute', 'toutes', 'elle', 'elles', 'ils', 'lui',
  'nous', 'vous', 'leur', 'leurs', 'ainsi', 'donc', 'etre', 'avoir', 'fait', 'cette', 'cet',
  'ces', 'aux', 'pas', 'car', 'aussi', 'peut', 'point', 'bien', 'meme', 'sans', 'sous',
  'entre', 'vers', 'chez', 'dont', 'quoi', 'quand', 'alors', 'encore', 'apres', 'avant',
  'autre', 'autres', 'quel', 'quelle', 'quels', 'quelles', 'cela', 'celui', 'celle', 'ceux',
  'celles', 'son', 'ses', 'notre', 'votre', 'nos', 'vos', 'tres', 'peu', 'trop', 'rien',
  'non', 'oui', 'soit', 'etait', 'etant', 'ete', 'ont', 'avait', 'avaient', 'sera', 'serait',
  'doit', 'doivent', 'faut', 'dire', 'dit', 'selon', 'parce', 'puisque',
  'objection', 'reponse', 'conclusion', 'solution', 'article'
]);

const SUMMA_BUCKETS = [
  ['a-b', 'ab'],
  ['c', 'c'],
  ['d-e', 'de'],
  ['f-i', 'fghi'],
  ['j-m', 'jklm'],
  ['n-p', 'nop'],
  ['q-r', 'qr'],
  ['s-z', 'stuvwxyz0123456789']
];

export function normalizeQuery(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function splitTerms(qNorm) {
  return qNorm
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

function bucketForWord(word) {
  const ch = word[0] || 's';
  for (const [name, chars] of SUMMA_BUCKETS) {
    if (chars.includes(ch)) return name;
  }
  return 's-z';
}

function makeSnippet(text, qNorm, terms, maxLen = 155) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  if (raw.length <= maxLen) return raw;
  const low = normalizeQuery(raw);
  let pos = low.indexOf(qNorm);
  if (pos < 0) {
    for (const t of terms) {
      const p = low.indexOf(t);
      if (p >= 0 && (pos < 0 || p < pos)) pos = p;
    }
  }
  if (pos < 0) return `${raw.slice(0, maxLen).trim()}…`;
  const start = Math.max(0, pos - 42);
  const end = Math.min(raw.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < raw.length ? '…' : '';
  return `${prefix}${raw.slice(start, end).trim()}${suffix}`;
}

function matchesAllTerms(haystackNorm, qNorm, terms) {
  if (haystackNorm.includes(qNorm)) return 3;
  if (terms.length === 0) return 0;
  let score = 0;
  for (const t of terms) {
    if (!haystackNorm.includes(t)) return 0;
    score += 1;
  }
  return score;
}

const cache = {
  core: null,
  corePromise: null,
  polyphony: null,
  polyphonyPromise: null,
  cec: null,
  cecPromise: null,
  bibleNt: null,
  bibleNtPromise: null,
  bibleAt: null,
  bibleAtPromise: null,
  summaDocs: null,
  summaDocsPromise: null,
  summaShards: new Map()
};

async function fetchJsonCached(key, url) {
  if (cache[key]) return cache[key];
  const pKey = `${key}Promise`;
  if (!cache[pKey]) {
    cache[pKey] = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) cache[key] = d;
        return d;
      })
      .catch(() => null)
      .finally(() => { cache[pKey] = null; });
  }
  return cache[pKey];
}

async function loadCoreIndex() {
  const d = await fetchJsonCached('core', './data/search/core.json');
  if (d && !d._normReady) {
    for (const it of d.imitation || []) {
      it._n = normalizeQuery(`${it.title} ${it.t}`);
    }
    for (const it of d.laPriereTexts || []) {
      it._n = normalizeQuery(`${it.title} ${it.ref} ${it.src} ${it.t}`);
    }
    for (const it of d.laPriereGuides || []) {
      it._n = normalizeQuery(`${it.title} ${it.sub} ${it.t}`);
    }
    for (const it of d.polyphony || []) {
      it._n = normalizeQuery(`${it.title} ${it.composer} ${it.collection} ${it.season} ${it.voicing}`);
    }
    for (const it of d.gregorian || []) {
      it._n = normalizeQuery(`${it.title} ${it.cat}`);
    }
    for (const it of d.recueilExtra || []) {
      it._n = normalizeQuery(`${it.title} ${it.section} ${it.subtitle} ${it.author} ${it.t}`);
    }
    for (const it of d.breviary || []) {
      it._n = normalizeQuery(`${it.title} ${it.t}`);
    }
    d._normReady = true;
  }
  return d;
}

async function loadPolyphonySearchIndex() {
  const d = await fetchJsonCached('polyphony', './data/search/polyphony.json');
  if (d && Array.isArray(d.items) && !d._normReady) {
    // Each row: [id, title, composer, collection, period, season, voicing, incipit]
    const n = d.items.length;
    const nt = new Array(n);
    const nf = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const r = d.items[i];
      const tNorm = normalizeQuery(`${r[1]} ${r[2]} ${r[3]}`);
      const rNorm = normalizeQuery(`${r[4]} ${r[5]} ${r[6]} ${r[7]}`);
      nt[i] = tNorm;
      nf[i] = `${tNorm} ${rNorm}`;
    }
    d._nt = nt;
    d._nf = nf;
    d._normReady = true;
  }
  return d;
}

async function loadCecIndex() {
  const d = await fetchJsonCached('cec', './data/search/cec.json');
  if (Array.isArray(d) && !d._normReady) {
    for (const it of d) {
      it._n = normalizeQuery(it.t);
    }
    d._normReady = true;
  }
  return d;
}

async function loadBiblePart(key, url) {
  const d = await fetchJsonCached(key, url);
  if (d && !d._normReady) {
    d._nv = (d.v || []).map((row) => normalizeQuery(row[3]));
    d._normReady = true;
  }
  return d;
}

async function loadSummaShard(bucket) {
  if (cache.summaShards.has(bucket)) return cache.summaShards.get(bucket);
  const p = fetch(`./data/search/summa/idx-${bucket}.json`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  cache.summaShards.set(bucket, p);
  const res = await p;
  if (!res) cache.summaShards.delete(bucket);
  return res;
}

async function searchSummaFullText(qNorm, terms, maxHits = 8) {
  const docs = await fetchJsonCached('summaDocs', './data/search/summa/docs.json');
  if (!Array.isArray(docs)) return [];

  const meaningful = terms.filter((t) => t.length >= 3 && !STOPWORDS.has(t));
  const qNumMatch = qNorm.match(/(?:somme|thomas|ia-iiae|iia-iiae|iiia|suppl|ia)?\s*q\.?\s*(\d{1,3})\b/);

  // 1) Correspondance directe sur numéro de question ou titre
  const titleHits = [];
  for (let i = 0; i < docs.length; i += 1) {
    const d = docs[i]; // [qid, part, qnum, qtitle, artIdx, artTitle, excerpt]
    if (qNumMatch && Number(qNumMatch[1]) === d[2] && d[4] === 0) {
      titleHits.push({ idx: i, score: 100 });
      continue;
    }
    const tn = normalizeQuery(`${d[1]} q.${d[2]} ${d[3]} ${d[5]}`);
    const s = matchesAllTerms(tn, qNorm, terms);
    if (s > 0) {
      titleHits.push({ idx: i, score: s * 10 + (d[4] === 0 ? 2 : 0) });
    }
  }

  // 2) Index inversé plein texte (tous les articles des 613 questions)
  const scoreMap = new Map();
  for (const h of titleHits) {
    scoreMap.set(h.idx, (scoreMap.get(h.idx) || 0) + h.score);
  }

  if (meaningful.length > 0) {
    const uniqueBuckets = [...new Set(meaningful.map(bucketForWord))];
    const shardList = await Promise.all(uniqueBuckets.map((b) => loadSummaShard(b)));
    const shardByBucket = new Map(uniqueBuckets.map((b, i) => [b, shardList[i]]));

    let intersection = null;
    for (const term of meaningful) {
      const shard = shardByBucket.get(bucketForWord(term));
      if (!shard) {
        intersection = new Set();
        break;
      }
      const matchedDocIds = new Set();
      if (Array.isArray(shard[term])) {
        for (const id of shard[term]) matchedDocIds.add(id);
      }
      // Correspondance préfixe (ex. "eucharist" -> "eucharistie", "eucharistique")
      if (term.length >= 4 && matchedDocIds.size < 250) {
        for (const key of Object.keys(shard)) {
          if (key.startsWith(term) && key !== term) {
            for (const id of shard[key]) matchedDocIds.add(id);
            if (matchedDocIds.size >= 400) break;
          }
        }
      }
      if (intersection === null) {
        intersection = matchedDocIds;
      } else {
        const next = new Set();
        for (const id of intersection) {
          if (matchedDocIds.has(id)) next.add(id);
        }
        intersection = next;
      }
      if (intersection.size === 0) break;
    }

    if (intersection && intersection.size > 0) {
      for (const docIdx of intersection) {
        scoreMap.set(docIdx, (scoreMap.get(docIdx) || 0) + 5);
      }
    }
  }

  const ranked = Array.from(scoreMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, maxHits);

  return ranked.map(([idx]) => {
    const [qid, part, qnum, qtitle, artIdx, artTitle, excerpt] = docs[idx];
    return {
      qid,
      part,
      qnum,
      title: `${part}, q. ${qnum} — ${qtitle}`,
      subtitle: artTitle || excerpt,
      artIdx
    };
  });
}

function searchCecSync(cecItems, qNorm, terms, maxHits = 8) {
  if (!Array.isArray(cecItems)) return [];
  const paraMatch = qNorm.match(/(?:cec|catechisme|§|#)?\s*(\d{1,4})\b/);
  const exactNum = paraMatch ? Number(paraMatch[1]) : 0;
  const hits = [];

  if (exactNum >= 1 && exactNum <= 2865) {
    const exact = cecItems.find((it) => it.n === exactNum);
    if (exact) {
      hits.push({
        n: exact.n,
        title: `CEC § ${exact.n}`,
        snippet: makeSnippet(exact.t, qNorm, terms),
        section: exact.s,
        score: 100
      });
    }
  }

  if (terms.length > 0 && !(exactNum && terms.length === 1)) {
    for (const it of cecItems) {
      if (it.n === exactNum) continue;
      const sc = matchesAllTerms(it._n, qNorm, terms);
      if (sc > 0) {
        hits.push({
          n: it.n,
          title: `CEC § ${it.n}`,
          snippet: makeSnippet(it.t, qNorm, terms),
          section: it.s,
          score: sc
        });
      }
    }
  }
  hits.sort((a, b) => b.score - a.score || a.n - b.n);
  return hits.slice(0, maxHits);
}

function searchBibleSync(bibleData, qNorm, terms, maxHits = 6) {
  if (!bibleData || !Array.isArray(bibleData.v)) return [];
  const books = bibleData.books || [];
  const hits = [];
  const verses = bibleData.v;
  const norms = bibleData._nv || [];

  // Match titre de livre (ex: "psaume", "évangile selon saint jean", "apocalypse")
  for (let bi = 0; bi < books.length; bi += 1) {
    const [bid, bname, bshort] = books[bi];
    if (matchesAllTerms(normalizeQuery(`${bname} ${bshort}`), qNorm, terms) > 0) {
      const chMatch = qNorm.match(/\b(\d{1,3})\b/);
      hits.push({
        bookId: bid,
        chapter: chMatch ? Math.max(1, Number(chMatch[1])) : 1,
        title: `${bname}${chMatch ? ` ${chMatch[1]}` : ''}`,
        snippet: 'Ouvrir le livre dans la Sainte Bible',
        score: 50
      });
    }
  }

  // Recherche plein texte dans les versets (scan complet sans troncature avant tri)
  if (qNorm.length >= 3) {
    let bestPool = [];
    for (let i = 0; i < verses.length; i += 1) {
      const sc = matchesAllTerms(norms[i], qNorm, terms);
      if (sc > 0) {
        const [bi, ch, vs, txt] = verses[i];
        const b = books[bi] || ['GEN', 'Bible', 'Bible'];
        bestPool.push({
          bookId: b[0],
          chapter: ch,
          verse: vs,
          title: `${b[1]} ${ch}, ${vs}`,
          snippet: makeSnippet(txt, qNorm, terms),
          score: sc + (norms[i].includes(qNorm) ? 2 : 0)
        });
      }
    }
    hits.push(...bestPool);
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, maxHits);
}

/**
 * Exécute une recherche plein texte complète sur TOUTE l'application.
 * Appelle `onUpdate(groups, { loadingDeep })` immédiatement pour les résultats locaux
 * puis à nouveau dès que les corpus profonds (Imitation, CEC, Bible, Somme) sont prêts.
 */
export async function runGlobalFullTextSearch({
  query,
  localState,
  classicPrayers = [],
  rosaryGroups = [],
  missalCal = [],
  enabledModules = null,
  isCancelled = () => false,
  onUpdate
}) {
  const isModOn = (key) => (!enabledModules || enabledModules[key] !== false);
  const raw = String(query || '').trim();
  const qNorm = normalizeQuery(raw);
  if (!qNorm) {
    onUpdate([], { loadingDeep: false, totalHits: 0 });
    return;
  }
  const terms = splitTerms(qNorm);

  const groups = [];

  // 1. Prières personnelles du Carnet
  const myPrayers = (localState?.prayers || [])
    .filter((p) => matchesAllTerms(normalizeQuery(`${p.title || ''} ${p.content || ''} ${p.folder || ''}`), qNorm, terms) > 0)
    .slice(0, 8)
    .map((p) => ({
      title: p.title || 'Prière sans titre',
      subtitle: p.type === 'text' ? makeSnippet(p.content, qNorm, terms) : (p.type === 'pdf' ? 'Document PDF' : 'Photo de prière'),
      action: { type: 'prayer', id: p.id }
    }));
  if (myPrayers.length) groups.push({ id: 'prayers', label: 'Mon carnet de prières', hits: myPrayers });

  // 2. Mes neuvaines
  const myNovenas = (localState?.novenas || [])
    .filter((n) => matchesAllTerms(normalizeQuery(`${n.title || ''} ${n.intention || ''}`), qNorm, terms) > 0)
    .slice(0, 6)
    .map((n) => ({
      title: n.title || 'Neuvaine',
      subtitle: n.intention ? makeSnippet(n.intention, qNorm, terms) : `${n.totalDays || 9} jours`,
      action: { type: 'novena', id: n.id }
    }));
  if (myNovenas.length) groups.push({ id: 'novenas', label: 'Mes neuvaines', hits: myNovenas });

  // 3. Mes intentions
  const myIntentions = (localState?.intentions || [])
    .filter((it) => matchesAllTerms(normalizeQuery(it.text || ''), qNorm, terms) > 0)
    .slice(0, 6)
    .map((it) => ({
      title: makeSnippet(it.text, qNorm, terms, 120),
      subtitle: 'Ouvrir Mes intentions',
      action: { type: 'intentions' }
    }));
  if (myIntentions.length) groups.push({ id: 'intentions', label: 'Mes intentions', hits: myIntentions });

  // 4. Recueil de prières (base inline 35 — complété avec les 200 prières de saints dans la phase 2)
  const recueilHitsMap = new Map();
  for (const cp of classicPrayers) {
    const h = normalizeQuery(`${cp.title} ${cp.section} ${cp.subtitle || ''} ${cp.author || ''} ${cp.content || ''}`);
    if (matchesAllTerms(h, qNorm, terms) > 0) {
      recueilHitsMap.set(cp.key, {
        title: cp.title,
        subtitle: `${cp.section}${cp.subtitle ? ` · ${cp.subtitle}` : ''}`,
        action: { type: 'classic', key: cp.key }
      });
    }
  }
  const initialRecueil = Array.from(recueilHitsMap.values()).slice(0, 8);
  if (initialRecueil.length) groups.push({ id: 'recueil', label: 'Recueil de prières', hits: initialRecueil });

  // 5. Mystères du chapelet
  const rosaryHits = [];
  for (const grp of rosaryGroups) {
    for (const m of grp.mysteries || []) {
      const h = normalizeQuery(`${grp.title} ${m.title} ${m.fruit || ''} ${m.meditation || ''}`);
      if (matchesAllTerms(h, qNorm, terms) > 0) {
        rosaryHits.push({
          title: `${m.title} (${grp.title})`,
          subtitle: makeSnippet(m.meditation || m.fruit || '', qNorm, terms),
          action: { type: 'rosary', groupKey: grp.key }
        });
      }
    }
  }
  if (rosaryHits.length) groups.push({ id: 'rosary', label: 'Chapelet', hits: rosaryHits.slice(0, 6) });

  // 6. Lectures du jour (calendrier Missel 1962 & Forme ordinaire — clés minifiées t/d/tl/cm)
  const missalHits = [];
  for (const row of missalCal) {
    const e = row.entry || {};
    const title = e.t || e.title || e.d || row.iso;
    const extra = [e.d, e.tl, e.saint, Array.isArray(e.cm) ? e.cm.join(' ') : ''].filter(Boolean).join(' ');
    const h = normalizeQuery(`${title} ${extra} ${row.iso}`);
    if (matchesAllTerms(h, qNorm, terms) > 0) {
      missalHits.push({
        title,
        subtitle: e.d && e.d !== title ? `${row.iso} · ${e.d}` : row.iso,
        action: { type: 'missal', iso: row.iso }
      });
      if (missalHits.length >= 6) break;
    }
  }
  if (missalHits.length) groups.push({ id: 'missal', label: 'Lectures du jour', hits: missalHits });

  const countTotal = (gs) => gs.reduce((acc, g) => acc + g.hits.length, 0);
  const needDeep = qNorm.length >= 2;
  onUpdate([...groups], { loadingDeep: needDeep, totalHits: countTotal(groups) });

  if (!needDeep || isCancelled()) return;

  // Phase 2 : Index plein texte complet (Core + Polyphonie 5 258 + CEC + Bible + Somme théologique)
  const [core, polyIdx, cec, bibleNt, bibleAt, summaHits] = await Promise.all([
    loadCoreIndex(),
    isModOn('chants') ? loadPolyphonySearchIndex() : Promise.resolve(null),
    isModOn('catechism') ? loadCecIndex() : Promise.resolve(null),
    isModOn('bible') ? loadBiblePart('bibleNt', './data/search/bible-nt.json') : Promise.resolve(null),
    (isModOn('bible') && qNorm.length >= 3) ? loadBiblePart('bibleAt', './data/search/bible-at.json') : Promise.resolve(null),
    (isModOn('summa') && qNorm.length >= 2) ? searchSummaFullText(qNorm, terms, 8) : Promise.resolve([])
  ]);

  if (isCancelled()) return;

  const deepGroups = [...groups];

  // Compléter Recueil de prières avec les 200 prières de saints plein texte
  if (core?.recueilExtra?.length) {
    for (const pr of core.recueilExtra) {
      if (recueilHitsMap.has(pr.key)) continue;
      if (matchesAllTerms(pr._n, qNorm, terms) > 0) {
        recueilHitsMap.set(pr.key, {
          title: pr.title,
          subtitle: `${pr.author || pr.section} · ${makeSnippet(pr.t, qNorm, terms, 100)}`,
          action: { type: 'classic', key: pr.key }
        });
      }
    }
    const mergedRecueil = Array.from(recueilHitsMap.values()).slice(0, 10);
    const existingIdx = deepGroups.findIndex((g) => g.id === 'recueil');
    if (mergedRecueil.length) {
      if (existingIdx >= 0) deepGroups[existingIdx] = { id: 'recueil', label: 'Recueil de prières', hits: mergedRecueil };
      else deepGroups.push({ id: 'recueil', label: 'Recueil de prières', hits: mergedRecueil });
    }
  }

  // Imitation de Jésus-Christ (plein texte, 114 chapitres)
  if (isModOn('imitation') && core?.imitation?.length) {
    const imHits = [];
    for (const ch of core.imitation) {
      const sc = matchesAllTerms(ch._n, qNorm, terms);
      if (sc > 0) {
        imHits.push({
          title: `Livre ${ch.b}, chap. ${ch.c} — ${ch.title}`,
          subtitle: makeSnippet(ch.t, qNorm, terms),
          action: { type: 'imitation', book: ch.b, chapter: ch.c },
          _s: sc
        });
      }
    }
    imHits.sort((a, b) => b._s - a._s);
    if (imHits.length) deepGroups.push({ id: 'imitation', label: 'Imitation de Jésus-Christ', hits: imHits.slice(0, 8) });
  }

  // Catéchisme de l'Église catholique (CEC — 2 865 §§ plein texte)
  if (cec) {
    const cecHits = searchCecSync(cec, qNorm, terms, 8).map((h) => ({
      title: h.title,
      subtitle: h.snippet,
      action: { type: 'cec', para: h.n }
    }));
    if (cecHits.length) deepGroups.push({ id: 'cec', label: 'Catéchisme (CEC)', hits: cecHits });
  }

  // Somme théologique (613 questions / ~3 100 articles plein texte)
  if (summaHits.length) {
    deepGroups.push({
      id: 'summa',
      label: 'Somme théologique (saint Thomas)',
      hits: summaHits.map((h) => ({
        title: h.title,
        subtitle: h.subtitle,
        action: { type: 'summa', qid: h.qid, artIdx: h.artIdx }
      }))
    });
  }

  // Sainte Bible (NT + AT plein texte)
  const ntHits = searchBibleSync(bibleNt, qNorm, terms, 5);
  const atHits = searchBibleSync(bibleAt, qNorm, terms, 5);
  const bibleMerged = [...ntHits, ...atHits]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((h) => ({
      title: h.title,
      subtitle: h.snippet,
      action: { type: 'bible', bookId: h.bookId, chapter: h.chapter }
    }));
  if (bibleMerged.length) deepGroups.push({ id: 'bible', label: 'Sainte Bible', hits: bibleMerged });

  // La prière (66 textes + 10 guides plein texte)
  if (core) {
    if (isModOn('laPriere')) {
      const lpHits = [];
      for (const g of core.laPriereGuides || []) {
        if (matchesAllTerms(g._n, qNorm, terms) > 0) {
          lpHits.push({
            title: `Guide : ${g.title}`,
            subtitle: g.sub || makeSnippet(g.t, qNorm, terms, 110),
            action: { type: 'lp-guide', id: g.id }
          });
        }
      }
      for (const t of core.laPriereTexts || []) {
        if (matchesAllTerms(t._n, qNorm, terms) > 0) {
          lpHits.push({
            title: t.title,
            subtitle: `${t.ref} · ${makeSnippet(t.t, qNorm, terms, 100)}`,
            action: { type: 'lp-text', id: t.id }
          });
        }
      }
      if (lpHits.length) deepGroups.push({ id: 'la-priere', label: 'La prière & Guides', hits: lpHits.slice(0, 8) });
    }

    // Chants sacrés (5 258 Polyphonies vérifiées + Grégorien — scan intégral sans troncature avant tri)
    if (isModOn('chants')) {
      const chantsHits = [];
      if (polyIdx && Array.isArray(polyIdx.items)) {
        const scored = [];
        const items = polyIdx.items;
        const nt = polyIdx._nt || [];
        const nf = polyIdx._nf || [];
        for (let i = 0; i < items.length; i += 1) {
          const scFull = matchesAllTerms(nf[i], qNorm, terms);
          if (scFull > 0) {
            const scTitle = matchesAllTerms(nt[i], qNorm, terms);
            const r = items[i];
            const exactBoost = normalizeQuery(r[1]) === qNorm ? 25 : (normalizeQuery(r[1]).startsWith(qNorm) ? 10 : 0);
            scored.push({
              score: exactBoost + scTitle * 4 + scFull,
              title: r[1],
              subtitle: `${r[2]} · ${r[6]}${r[7] ? ` · « ${r[7].slice(0, 56)} »` : ''}`,
              action: { type: 'chant-poly', id: r[0] }
            });
          }
        }
        scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'fr'));
        for (const s of scored.slice(0, 10)) {
          chantsHits.push({ title: s.title, subtitle: s.subtitle, action: s.action });
        }
      } else {
        for (const w of core.polyphony || []) {
          if (matchesAllTerms(w._n, qNorm, terms) > 0) {
            chantsHits.push({
              title: w.title,
              subtitle: `${w.composer} · ${w.voicing}`,
              action: { type: 'chant-poly', id: w.id }
            });
            if (chantsHits.length >= 10) break;
          }
        }
      }
      for (const g of core.gregorian || []) {
        if (matchesAllTerms(g._n, qNorm, terms) > 0) {
          chantsHits.push({
            title: g.title,
            subtitle: `Grégorien · ${g.cat}`,
            action: { type: 'chant-greg', id: g.id }
          });
          if (chantsHits.length >= 14) break;
        }
      }
      if (chantsHits.length) deepGroups.push({ id: 'chants', label: 'Chants sacrés', hits: chantsHits.slice(0, 12) });
    }

    // Bréviaire / Prière des Heures
    if (isModOn('breviary')) {
      const brevHits = [];
      for (const b of core.breviary || []) {
        if (matchesAllTerms(b._n, qNorm, terms) > 0) {
          brevHits.push({
            title: b.title,
            subtitle: makeSnippet(b.t, qNorm, terms),
            action: { type: 'breviary', hour: b.hour }
          });
        }
      }
      if (brevHits.length) deepGroups.push({ id: 'breviary', label: 'Bréviaire · Prière des Heures', hits: brevHits.slice(0, 6) });
    }
  }

  onUpdate(deepGroups, { loadingDeep: false, totalHits: countTotal(deepGroups) });
}
