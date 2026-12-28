/* =========================================================
   MODULE 3 : SOMME THÉOLOGIQUE INTÉGRALE (SAINT THOMAS D'AQUIN)
   - FR : Traduction abbé Claude-Joseph Drioux · 5 Parties · 613 questions
   - EN : Fathers of the English Dominican Province (1920) · 5 Parts · 613 questions (chunked)
   - ES : Edición digital en español · 4 Partes completas de Santo Tomás (Ia–IIIa · 512 cuestiones, chunked)
   - Chargement 100 % paresseux · 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { createCollapsibleFilterBar, createCollapsibleToc } from '../collapsible-ui.js';
import { L, getLanguage } from '../i18n.js';

const LAST_READING_KEY = 'mpq_last_reading_v1';

let indexCache = null;
let indexLang = '';
const questionCache = new Map();
const chunkCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  onSaveToCarnet: async (_payload) => {},
  showToast: (_msg) => {}
};

let state = {
  screen: 'catalog', // 'catalog' | 'reader'
  partFilter: 'Ia',
  searchQuery: '',
  questionId: '',
  targetArticleIdx: -1
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function norm(s) {
  return String(s || '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function capitalizeFirst(s) {
  const str = String(s || '');
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getSummaIndexUrl(lang = getLanguage()) {
  return lang === 'fr' ? './data/summa/index.json' : `./data/i18n/${lang}/summa/index.json`;
}

function getSummaChunkUrl(chunkId, lang = getLanguage()) {
  return `./data/i18n/${lang}/summa/chunks/${encodeURIComponent(chunkId)}.json`;
}

function formatPartDisplay(part, lang = getLanguage()) {
  if (part === 'Suppl') return L('Supplément', 'Supplement', 'Suplemento', lang);
  return part;
}

function isSupplementQuestionId(qId) {
  return /^suppl(?:[-_]|$)/i.test(String(qId || '').trim());
}

async function loadIndex(lang = getLanguage()) {
  if (indexCache && indexLang === lang) return indexCache;
  const r = await fetch(getSummaIndexUrl(lang));
  if (!r.ok) {
    throw new Error(L(
      'Index de la Somme indisponible hors connexion.',
      'Summa Theologiae index unavailable offline.',
      'Índice de la Suma Teológica no disponible sin conexión.',
      lang
    ));
  }
  indexCache = await r.json();
  indexLang = lang;
  return indexCache;
}

async function loadChunk(chunkId, lang = getLanguage()) {
  const cacheKey = `${lang}:${chunkId}`;
  if (chunkCache.has(cacheKey)) return chunkCache.get(cacheKey);
  const r = await fetch(getSummaChunkUrl(chunkId, lang));
  if (!r.ok) {
    throw new Error(L(
      'Question indisponible hors connexion.',
      'Question unavailable offline.',
      'Cuestión no disponible sin conexión.',
      lang
    ));
  }
  const data = await r.json();
  chunkCache.set(cacheKey, data);
  return data;
}

async function loadQuestion(qMeta, lang = getLanguage()) {
  const qId = typeof qMeta === 'string' ? qMeta : qMeta?.id;
  if (lang === 'fr') {
    if (questionCache.has(qId)) return questionCache.get(qId);
    const r = await fetch(`./data/summa/q/${encodeURIComponent(qId)}.json`);
    if (!r.ok) throw new Error('Question indisponible hors connexion.');
    const data = await r.json();
    questionCache.set(qId, data);
    return data;
  }
  const chunkId = typeof qMeta === 'object' ? qMeta?.chunk : '';
  if (!chunkId) {
    throw new Error(L(
      'Question indisponible hors connexion.',
      'Question unavailable offline.',
      'Cuestión no disponible sin conexión.',
      lang
    ));
  }
  const chunkObj = await loadChunk(chunkId, lang);
  const qData = chunkObj?.[qId];
  if (!qData) {
    throw new Error(L(
      'Question introuvable dans cette édition.',
      'Question not found in this edition.',
      'Cuestión no encontrada en esta edición.',
      lang
    ));
  }
  return qData;
}

function saveLastSummaReading(qMeta) {
  const lang = getLanguage();
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'summa',
        id: qMeta.id,
        title: L(
          `Somme ${qMeta.part} q. ${qMeta.q}`,
          `Summa ${qMeta.part} q. ${qMeta.q}`,
          `Suma ${qMeta.part} q. ${qMeta.q}`,
          lang
        ),
        ts: Date.now()
      })
    );
  } catch {
    // Ignoré
  }
}

function normalizePartToken(raw) {
  const rawNorm = norm(raw).replace(/\s+/g, '');
  if (!rawNorm) return '';
  if (rawNorm === 'i-ii' || rawNorm === 'ia-iiae' || rawNorm === '1-2' || rawNorm === '1a-2ae') return 'Ia-IIae';
  if (rawNorm === 'ii-ii' || rawNorm === 'iia-iiae' || rawNorm === '2-2' || rawNorm === '2a-2ae') return 'IIa-IIae';
  const s = rawNorm.replace(/[._-]+/g, '');
  if (s === 'i' || s === 'ia' || s === '1a' || s === 'prima' || s === 'primapars' || s === 'primera' || s === 'primeraparte' || s === 'first' || s === 'firstpart') return 'Ia';
  if (s === 'iaiiae' || s === '1a2ae' || s === 'primasecundae' || s === 'primeradelasegunda') return 'Ia-IIae';
  if (s === 'iiaiiae' || s === '2a2ae' || s === 'secundasecundae' || s === 'segundadelasegunda') return 'IIa-IIae';
  if (s === 'iii' || s === 'iiia' || s === '3a' || s === 'tertia' || s === 'tertiapars' || s === 'tercera' || s === 'terceraparte' || s === 'third' || s === 'thirdpart') return 'IIIa';
  if (s.startsWith('sup')) return 'Suppl';
  return '';
}

function parseSummaReference(raw, questions) {
  const trimmed = norm(raw);
  if (!trimmed || !questions?.length) return null;

  // Ex: "IIa-IIae q. 83 a. 2", "II-II q. 82", "I-II q. 1", "Supplément q. 1", "Suplemento q. 1", "q. 83"
  const mFull = trimmed.match(/^(iia[\s-]*iiae|ia[\s-]*iiae|2a[\s-]*2ae|1a[\s-]*2ae|ii[\s-]+ii|i[\s-]+ii|2[\s-]+2|1[\s-]+2|iiia|iii|3a|ia|1a|i|suppl?(?:ement|emento)?\.?|supl(?:emento)?\.?)\s*[,]?\s*(?:q\.?|c\.?|quest(?:ion)?\.?|cuest(?:ion)?\.?)?\s*(\d+)(?:\s*[,]?\s*(?:a\.?|art(?:icle|iculo)?\.?)\s*(\d+))?/i);
  if (mFull) {
    const part = normalizePartToken(mFull[1]);
    const qNum = Number(mFull[2]);
    const artIdx = mFull[3] ? Math.max(0, Number(mFull[3]) - 1) : -1;
    if (part && Number.isFinite(qNum)) {
      const exact = questions.find((x) => x.part === part && x.q === qNum);
      if (exact) return { question: exact, artIdx };
      if (part === 'Suppl') return { supplUnavailable: true, requestedId: `suppl-q${qNum}`, artIdx };
    }
  }

  if (/^(?:suppl?(?:ement|emento)?|supl(?:emento)?)$/i.test(trimmed) && !questions.some((x) => x.part === 'Suppl')) {
    return { supplUnavailable: true, requestedId: 'suppl-q1', artIdx: -1 };
  }

  const mQOnly = trimmed.match(/^(?:q\.?|c\.?|question|cuestion)\s*(\d+)(?:\s*[,]?\s*(?:a\.?|art(?:icle|iculo)?\.?)\s*(\d+))?$/i);
  if (mQOnly) {
    const qNum = Number(mQOnly[1]);
    const artIdx = mQOnly[2] ? Math.max(0, Number(mQOnly[2]) - 1) : -1;
    const inCurrent = questions.find((x) => x.part === state.partFilter && x.q === qNum);
    if (inCurrent) return { question: inCurrent, artIdx };
    const anyPart = questions.find((x) => x.q === qNum);
    if (anyPart) return { question: anyPart, artIdx };
  }

  const byId = questions.find((x) => norm(x.id) === trimmed);
  if (byId) return { question: byId, artIdx: -1 };
  if (isSupplementQuestionId(trimmed)) return { supplUnavailable: true, requestedId: trimmed, artIdx: -1 };

  return null;
}

async function downloadPartOffline(questions, partLabel, statusEl, btn) {
  if (!questions?.length) return;
  const lang = getLanguage();
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;

  let urls;
  if (lang === 'fr') {
    urls = [getSummaIndexUrl(lang), ...questions.map((q) => `./data/summa/q/${encodeURIComponent(q.id)}.json`)];
  } else {
    const uniqueChunks = [...new Set(questions.map((q) => q.chunk).filter(Boolean))];
    urls = [getSummaIndexUrl(lang), ...uniqueChunks.map((c) => getSummaChunkUrl(c, lang))];
  }
  const total = urls.length;
  try {
    for (let i = 0; i < urls.length; i += 6) {
      const batch = urls.slice(i, i + 6);
      await Promise.all(
        batch.map(async (u) => {
          try {
            const resp = await fetch(u);
            if (resp && resp.ok) okCount += 1;
            else failCount += 1;
          } catch {
            failCount += 1;
          } finally {
            done += 1;
          }
        })
      );
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement ${partLabel} : ${done} / ${total} questions…`,
          `Downloading ${partLabel}: ${done} / ${total} files…`,
          `Descargando ${partLabel}: ${done} / ${total} archivos…`,
          lang
        );
      }
    }
    if (failCount === 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `${partLabel} prête pour le mode avion ✓ (${questions.length} questions)`,
          `${partLabel} ready for offline mode ✓ (${questions.length} questions)`,
          `${partLabel} lista para el modo sin conexión ✓ (${questions.length} cuestiones)`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        `Somme (${partLabel}) prête hors connexion ✓`,
        `Summa (${partLabel}) ready offline ✓`,
        `Suma (${partLabel}) lista sin conexión ✓`,
        lang
      ));
    } else if (okCount > 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement partiel : ${okCount}/${total} fichiers enregistrés (${failCount} indisponibles).`,
          `Partial download: ${okCount}/${total} files saved (${failCount} unavailable).`,
          `Descarga parcial: ${okCount}/${total} archivos guardados (${failCount} no disponibles).`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Téléchargement partiel (vérifiez votre connexion).',
        'Partial download (check your connection).',
        'Descarga parcial (comprueba tu conexión).',
        lang
      ));
    } else {
      if (statusEl) {
        statusEl.textContent = L(
          'Téléchargement impossible hors connexion.',
          'Unable to download while offline.',
          'No es posible descargar sin conexión.',
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Connexion Internet requise pour le téléchargement.',
        'Internet connection required for download.',
        'Se requiere conexión a Internet para descargar.',
        lang
      ));
    }
  } finally {
    btn.disabled = false;
  }
}

function classifySummaParagraph(text, lang = getLanguage()) {
  const s = String(text || '').trim();
  if (!s) return { tag: '', body: '' };

  if (lang === 'en') {
    if (/^Objection\s*\d+[\.:]?/i.test(s)) {
      return {
        tag: s.match(/^Objection\s*\d+/i)[0],
        body: s.replace(/^Objection\s*\d+[\.:]?\s*/i, '')
      };
    }
    if (/^Reply\s+to\s+Objection\s*\d+[\.:]?/i.test(s)) {
      return {
        tag: s.match(/^Reply\s+to\s+Objection\s*\d+/i)[0],
        body: s.replace(/^Reply\s+to\s+Objection\s*\d+[\.:]?\s*/i, '')
      };
    }
    if (/^On\s+the\s+contrary\b/i.test(s) || /^Sed\s+contra\b/i.test(s)) {
      return {
        tag: 'On the contrary (Sed contra)',
        body: s.replace(/^(?:On\s+the\s+contrary|Sed\s+contra)[.,:\s]*/i, '')
      };
    }
    if (/^I\s+answer\s+that\b/i.test(s)) {
      return { tag: 'Response (Respondeo)', body: s };
    }
    return { tag: '', body: s };
  }

  if (lang === 'es') {
    if (/^Objeciones\b/i.test(s)) {
      return { tag: 'Objeciones', body: s };
    }
    if (/^Objeci[óo]n\s*\d+[\.:]?/i.test(s)) {
      return {
        tag: s.match(/^Objeci[óo]n\s*\d+/i)[0],
        body: s.replace(/^Objeci[óo]n\s*\d+[\.:]?\s*/i, '')
      };
    }
    if (/^(?:Respuesta|Soluci[óo]n)\s+a\s+l(?:a|as)\s+objeci[óo]n(?:es)?\s*\d*/i.test(s) || /^A\s+las\s+objeciones\b/i.test(s)) {
      const m = s.match(/^(?:(?:Respuesta|Soluci[óo]n)\s+a\s+l(?:a|as)\s+objeci[óo]n(?:es)?\s*\d*|A\s+las\s+objeciones)[\.:]?/i);
      return {
        tag: m[0].replace(/[\.:]+$/, ''),
        body: capitalizeFirst(s.slice(m[0].length).trim())
      };
    }
    if (/^Contra\s+esto\s*[:.]?/i.test(s) || /^Sed\s+contra\b/i.test(s)) {
      return {
        tag: 'En contrario (Sed contra)',
        body: capitalizeFirst(s.replace(/^(?:Contra\s+esto|Sed\s+contra)[.,:\s]*/i, ''))
      };
    }
    if (/^En\s+cambio\s*[,:.]/i.test(s)) {
      return { tag: 'En contrario (Sed contra)', body: s };
    }
    if (/^Respondo\s*[:.]?/i.test(s)) {
      return {
        tag: 'Respuesta (Respondeo)',
        body: capitalizeFirst(s.replace(/^Respondo[.,:\s]*/i, ''))
      };
    }
    if (/^Conclusi[óo]n\b/i.test(s)) {
      return {
        tag: 'Conclusión',
        body: capitalizeFirst(s.replace(/^Conclusi[óo]n[.,:\s]*/i, ''))
      };
    }
    return { tag: '', body: s };
  }

  // Français (comportement original exact, espace insécable avant « : » inclus)
  if (/^Objection\s*(?:N°|n°)?\s*\d+/i.test(s)) {
    return {
      tag: s.match(/^Objection\s*(?:N°|n°)?\s*\d+/i)[0].trim(),
      body: s.replace(/^Objection\s*(?:N°|n°)?\s*\d+(?:\s*[\.\:]\s*|\s+)/i, '')
    };
  }
  if (/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+/i.test(s)) {
    return {
      tag: s.match(/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+/i)[0].trim(),
      body: s.replace(/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+(?:\s*[\.\:]\s*|\s+)/i, '')
    };
  }
  if (/^Mais\s+c[’']est\s+le\s+contraire/i.test(s) || /^Sed\s+contra/i.test(s)) return { tag: 'En sens contraire (Sed contra)', body: s.replace(/^(?:Mais\s+c[’']est\s+le\s+contraire|Sed\s+contra)[\.\:\s]*/i, '') };
  if (/^Conclusion\b/i.test(s)) return { tag: 'Conclusion', body: s.replace(/^Conclusion[\.\:\s]*/i, '') };
  if (/^Il\s+faut\s+répondre\b/i.test(s) || /^Réponse\s*:/i.test(s)) return { tag: 'Réponse (Respondeo)', body: s };
  return { tag: '', body: s };
}

function renderEsSupplementNotice(container, idx) {
  const frag = document.createDocumentFragment();
  const ctrl = el('div', 'module-controls-bar');
  const backBtn = el('button', 'btn-outline-ios', '← Volver al catálogo');
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    state.screen = 'catalog';
    state.partFilter = 'IIIa';
    state.questionId = '';
    renderSumma();
  });
  ctrl.appendChild(backBtn);
  frag.appendChild(ctrl);

  const box = el('article', 'prayer-sheet');
  box.appendChild(el('span', 'module-kicker', 'Suma Teológica · Edición en español (512 cuestiones)'));
  box.appendChild(el('h1', 'prayer-cover-title', 'Suplemento no incluido en la edición española'));
  box.appendChild(el(
    'p',
    'missal-body-text missal-para',
    'Santo Tomás de Aquino dejó inconclusa la Suma Teológica al final de la Tercera Parte (IIIa, q. 90); el Suplemento (Supplementum) fue compilado posteriormente por sus discípulos a partir de su Comentario a las Sentencias.'
  ));
  box.appendChild(el(
    'p',
    'missal-body-text missal-para',
    'La edición en español disponible en esta aplicación abarca íntegramente las cuatro Partes redactadas por Santo Tomás: Primera Parte (Ia), Primera de la Segunda (Ia-IIae), Segunda de la Segunda (IIa-IIae) y Tercera Parte (IIIa) — 512 cuestiones completas.'
  ));

  const actions = el('div', 'module-controls-bar');
  const lastThomas = (idx.questions || []).find((q) => q.id === 'iiia-q90');
  if (lastThomas) {
    const goLastBtn = el('button', 'btn-primary-soft', 'Leer IIIa · Q. 90 →');
    goLastBtn.type = 'button';
    goLastBtn.addEventListener('click', () => {
      state.partFilter = 'IIIa';
      state.questionId = lastThomas.id;
      state.screen = 'reader';
      renderSumma();
    });
    actions.appendChild(goLastBtn);
  }
  const catBtn = el('button', 'btn-outline-ios', 'Explorar las 4 Partes (Ia–IIIa)');
  catBtn.type = 'button';
  catBtn.addEventListener('click', () => {
    state.screen = 'catalog';
    state.partFilter = 'Ia';
    state.questionId = '';
    renderSumma();
  });
  actions.appendChild(catBtn);
  box.appendChild(actions);

  frag.appendChild(box);
  container.replaceChildren(frag);
  applyScrollRestore(0);
}

function renderCatalog(container, idx) {
  const lang = getLanguage();
  const parts = idx.parts || [];
  if (!parts.some((p) => p.id === state.partFilter) && parts.length > 0) {
    state.partFilter = parts[0].id;
  }

  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', L(
    `Docteur Angélique · ${idx.questionsCount} questions`,
    `Angelic Doctor · ${idx.questionsCount} questions`,
    `Doctor Angélico · ${idx.questionsCount} cuestiones`,
    lang
  )));
  hero.appendChild(el('h1', 'prayer-cover-title', L('Somme théologique', 'Summa Theologiae', 'Suma Teológica', lang)));
  hero.appendChild(el('p', 'lp-intro-subtitle', L(
    'Saint Thomas d’Aquin — Traduction française intégrale de l’abbé Claude-Joseph Drioux (domaine public).',
    'St. Thomas Aquinas — Complete English translation by the Fathers of the English Dominican Province (1920, public domain).',
    'Santo Tomás de Aquino — Edición en español de las 4 Partes redactadas por Santo Tomás (Ia, Ia-IIae, IIa-IIae, IIIa · 512 cuestiones; el Suplemento póstumo está disponible en francés e inglés).',
    lang
  )));
  frag.appendChild(hero);

  // Recherche ou saut par référence
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = L(
    'Ex. IIa-IIae q. 83 ou sujet…',
    'E.g. IIa-IIae q. 83 or topic…',
    'P. ej. IIa-IIae q. 83 o tema…',
    lang
  );
  input.setAttribute('aria-label', L(
    'Rechercher une question ou référence dans la Somme théologique',
    'Search a question or reference in the Summa Theologiae',
    'Buscar una cuestión o referencia en la Suma Teológica',
    lang
  ));
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', L('Aller', 'Go', 'Ir', lang));
  goBtn.type = 'submit';
  let descCardNode = null;
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    if (descCardNode) descCardNode.classList.toggle('hidden', Boolean(state.searchQuery.trim()));
    renderQuestionsList(listWrap, idx);
  });
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const matched = parseSummaReference(input.value, idx.questions);
    if (matched?.supplUnavailable && lang === 'es') {
      state.questionId = matched.requestedId || 'suppl-q1';
      state.screen = 'reader';
      renderSumma();
      return;
    }
    if (matched?.question) {
      const targetQid = matched.question.id;
      state.partFilter = matched.question.part;
      state.questionId = targetQid;
      state.targetArticleIdx = matched.artIdx ?? -1;
      state.screen = 'reader';
      renderSumma().then(() => {
        if (state.screen === 'reader' && state.questionId === targetQid && state.targetArticleIdx >= 0) {
          const aIdx = state.targetArticleIdx;
          state.targetArticleIdx = -1;
          requestAnimationFrame(() => {
            if (state.screen === 'reader' && state.questionId === targetQid) {
              document.querySelector(`#summa-content [data-summa-art="${aIdx}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          });
        }
      });
    } else {
      renderQuestionsList(listWrap, idx);
    }
  });
  searchForm.append(input, goBtn);
  frag.appendChild(searchForm);

  // Onglets des Parties rétractables (fermés par défaut · 3.3)
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', L(
    'Parties de la Somme théologique',
    'Parts of the Summa Theologiae',
    'Partes de la Suma Teológica',
    lang
  ));
  for (const part of parts) {
    const active = state.partFilter === part.id;
    const btn = el('button', `pill-btn${active ? ' active' : ''}`, formatPartDisplay(part.id, lang));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(active));
    btn.dataset.summaPart = part.id;
    btn.addEventListener('click', () => {
      state.partFilter = part.id;
      renderSumma();
    });
    pills.appendChild(btn);
  }
  const filterBar = createCollapsibleFilterBar({
    label: L('Choisir la partie', 'Choose part', 'Elegir la parte', lang),
    activeSummary: formatPartDisplay(state.partFilter, lang),
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const curPartMeta = parts.find((p) => p.id === state.partFilter);
  if (curPartMeta) {
    descCardNode = el('div', `info-card${state.searchQuery.trim() ? ' hidden' : ''}`);
    descCardNode.appendChild(el('strong', '', curPartMeta.label));
    descCardNode.appendChild(el('p', 'field-help', curPartMeta.sub));
    frag.appendChild(descCardNode);
  }

  const listWrap = el('div', '');
  renderQuestionsList(listWrap, idx);
  frag.appendChild(listWrap);

  // Téléchargement hors ligne de la partie courante
  const partQuestions = (idx.questions || []).filter((q) => q.part === state.partFilter);
  const partLabel = formatPartDisplay(state.partFilter, lang);
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L(
    `Mode avion : télécharger ${partLabel} (${partQuestions.length} questions)`,
    `Offline mode: download ${partLabel} (${partQuestions.length} questions)`,
    `Modo sin conexión: descargar ${partLabel} (${partQuestions.length} cuestiones)`,
    lang
  ));
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadPartOffline(partQuestions, partLabel, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
}

function renderQuestionsList(wrap, idx) {
  const lang = getLanguage();
  const q = norm(state.searchQuery);
  const all = idx.questions || [];
  const filtered = all.filter((item) => {
    if (!q) return item.part === state.partFilter;
    const hay = norm(`${item.part} q ${item.q} question cuestion ${item.q} ${item.title}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', L(
      'Aucune question trouvée pour cette recherche.',
      'No question found for this search.',
      'No se encontró ninguna cuestión para esta búsqueda.',
      lang
    )));
    return;
  }

  const grid = el('div', 'module-grid');
  const shown = q ? filtered.slice(0, 80) : filtered;
  for (const item of shown) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.summaQ = item.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', `${formatPartDisplay(item.part, lang)} · Q. ${item.q}`));
    if (item.articlesCount > 0) {
      head.appendChild(el('span', 'missal-badge-pill', `${item.articlesCount} art.`));
    }
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', item.title));
    card.addEventListener('click', () => {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      state.partFilter = item.part;
      state.questionId = item.id;
      state.screen = 'reader';
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderSumma();
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
  if (q && filtered.length > 80) {
    wrap.appendChild(el('p', 'field-help', L(
      `${filtered.length} questions trouvées (80 affichées). Affinez la recherche.`,
      `${filtered.length} questions found (showing 80). Refine your search.`,
      `${filtered.length} cuestiones encontradas (80 mostradas). Afina la búsqueda.`,
      lang
    )));
  }
}

async function renderQuestionReader(container, idx, seq) {
  const lang = getLanguage();
  const qList = idx.questions || [];

  if (lang === 'es' && isSupplementQuestionId(state.questionId)) {
    renderEsSupplementNotice(container, idx);
    return;
  }

  const rawIdx = qList.findIndex((x) => x.id === state.questionId);
  const qIdx = rawIdx >= 0 ? rawIdx : 0;
  const qMeta = qList[qIdx];
  if (!qMeta) return;
  state.questionId = qMeta.id;
  saveLastSummaReading(qMeta);

  container.replaceChildren(el('p', 'empty-sub', L(
    'Chargement de la question…',
    'Loading question…',
    'Cargando la cuestión…',
    lang
  )));

  let qData;
  try {
    qData = await loadQuestion(qMeta, lang);
  } catch (err) {
    if (seq !== renderSeq) return;
    const errBox = el('div', 'info-card');
    errBox.appendChild(el('strong', '', L(
      'Question indisponible hors connexion',
      'Question unavailable offline',
      'Cuestión no disponible sin conexión',
      lang
    )));
    errBox.appendChild(el('p', 'field-help', err?.message || L(
      'Connectez-vous une fois ou utilisez le mode avion sur cette partie.',
      'Connect once or use offline download on this part.',
      'Conéctate una vez o usa la descarga sin conexión en esta parte.',
      lang
    )));
    const retryBtn = el('button', 'btn-primary-soft', L('Réessayer', 'Retry', 'Reintentar', lang));
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderSumma());
    const backBtn = el('button', 'btn-outline-ios', L('← Retour au catalogue', '← Back to catalog', '← Volver al catálogo', lang));
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      state.screen = 'catalog';
      renderSumma();
    });
    errBox.append(retryBtn, backBtn);
    container.replaceChildren(errBox);
    return;
  }
  if (seq !== renderSeq) return;

  const frag = document.createDocumentFragment();

  // Barre de contrôle
  const ctrl = el('div', 'module-controls-bar');
  const backBtn = el('button', 'btn-outline-ios', `← ${formatPartDisplay(qMeta.part, lang)}`);
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    state.screen = 'catalog';
    renderSumma();
  });
  ctrl.appendChild(backBtn);
  if (qIdx > 0) {
    const prevQ = qList[qIdx - 1];
    const pb = el('button', 'btn-outline-ios', `‹ Q. ${prevQ.q}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.questionId = prevQ.id;
      state.partFilter = prevQ.part;
      renderSumma();
    });
    ctrl.appendChild(pb);
  }
  if (qIdx >= 0 && qIdx + 1 < qList.length) {
    const nextQ = qList[qIdx + 1];
    const nb = el('button', 'btn-outline-ios', `Q. ${nextQ.q} ›`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.questionId = nextQ.id;
      state.partFilter = nextQ.part;
      renderSumma();
    });
    ctrl.appendChild(nb);
  }
  const saveQBtn = el('button', 'btn-secondary-ios', L('+ Carnet', '+ Notebook', '+ Cuaderno', lang));
  saveQBtn.type = 'button';
  saveQBtn.addEventListener('click', async () => {
    if (saveQBtn.disabled) return;
    saveQBtn.disabled = true;
    try {
      const qN = qData.q ?? qData.num ?? qMeta.q;
      const bodyParts = [];
      if (Array.isArray(qData.intro) && qData.intro.length) bodyParts.push(qData.intro.join('\n\n'));
      for (const art of qData.articles || []) {
        bodyParts.push(`# ${art.title || ''}\n${(art.paragraphs || []).join('\n\n')}`);
      }
      await hostCallbacks.onSaveToCarnet?.({
        title: `${formatPartDisplay(qMeta.part, lang)} q. ${qN} — ${qData.title || qMeta.title}`,
        content: `${bodyParts.join('\n\n')}\n\n— ${L('Saint Thomas d’Aquin, Somme théologique', 'St. Thomas Aquinas, Summa Theologiae', 'Santo Tomás de Aquino, Suma Teológica', lang)}`,
        folder: L('Somme théologique', 'Summa Theologiae', 'Suma Teológica', lang)
      });
    } finally {
      saveQBtn.disabled = false;
    }
  });
  ctrl.appendChild(saveQBtn);
  frag.appendChild(ctrl);

  // En-tête de la question
  const qNum = qData.q ?? qData.num ?? qMeta.q;
  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${qData.partLabel || formatPartDisplay(qMeta.part, lang)} · ${L('Question', 'Question', 'Cuestión', lang)} ${qNum}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', qData.title || qMeta.title));

  // Prologue de la question
  if (Array.isArray(qData.intro) && qData.intro.length > 0) {
    const introBox = el('div', 'missal-section');
    for (const p of qData.intro) {
      introBox.appendChild(el('p', 'missal-body-text missal-para', p));
    }
    sheet.appendChild(introBox);
  }

  // Sommaire rétractable des articles (numérotation réelle issue du titre de chaque article)
  const articles = Array.isArray(qData.articles) ? qData.articles : [];
  if (articles.length >= 2) {
    const toc = createCollapsibleToc({
      label: L(`Sommaire des articles (${articles.length})`, `Articles overview (${articles.length})`, `Índice de artículos (${articles.length})`, lang),
      items: articles.map((art, i) => {
        const mNum = String(art.title || '').match(/^(?:Article|Art[íi]culo)\s+(\d+)/i);
        const displayNum = mNum ? mNum[1] : String(i + 1);
        return {
          idx: i,
          label: `Art. ${displayNum}`,
          subtitle: art.title ? String(art.title).replace(/^(?:Article|Art[íi]culo)\s+\d+\s*[:.-]?\s*/i, '').slice(0, 68) : ''
        };
      }),
      onSelect: (item) => {
        const target = container.querySelector(`[data-summa-art="${item.idx}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    sheet.appendChild(toc.wrap);
  }

  // Articles (avec liens rapides Objection ↔ Réponse / Respondeo)
  articles.forEach((art, i) => {
    const sec = el('section', 'missal-section summa-article-card');
    sec.dataset.summaArt = String(i);
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', art.title || L(`Article ${i + 1}`, `Article ${i + 1}`, `Artículo ${i + 1}`, lang)));
    sec.appendChild(h2);

    const classified = (art.paragraphs || []).map((rawP) => classifySummaParagraph(rawP, lang));
    const hasRespondeo = classified.some((c) => /Respondeo|Conclusión|Conclusion/i.test(c.tag));
    const hasReplies = classified.some((c) => /Réponse à l|Reply to Objection|Respuesta a l|Solución a l|A las objeciones/i.test(c.tag));
    if (hasRespondeo || hasReplies) {
      const quickBar = el('div', 'summa-art-quickbar');
      if (hasRespondeo) {
        const respJump = el('button', 'missal-jump-chip', L('Réponse (Respondeo) ↓', 'Response (Respondeo) ↓', 'Respuesta (Respondeo) ↓', lang));
        respJump.type = 'button';
        respJump.addEventListener('click', () => {
          sec.querySelector('.summa-respondeo-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        quickBar.appendChild(respJump);
      }
      if (hasReplies) {
        const repJump = el('button', 'missal-jump-chip', L('Solutions aux objections ↓', 'Replies to objections ↓', 'Respuestas a objeciones ↓', lang));
        repJump.type = 'button';
        repJump.addEventListener('click', () => {
          sec.querySelector('.summa-reply-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        quickBar.appendChild(repJump);
      }
      sec.appendChild(quickBar);
    }

    let markedResp = false;
    let markedReply = false;
    for (const { tag, body } of classified) {
      if (tag) {
        const tagEl = el('div', 'summa-section-tag', tag);
        if (!markedResp && /Respondeo|Conclusión|Conclusion/i.test(tag)) {
          tagEl.classList.add('summa-respondeo-anchor');
          markedResp = true;
        } else if (!markedReply && /Réponse à l|Reply to Objection|Respuesta a l|Solución a l|A las objeciones/i.test(tag)) {
          tagEl.classList.add('summa-reply-anchor');
          markedReply = true;
        }
        sec.appendChild(tagEl);
      }
      if (body) {
        sec.appendChild(el('p', 'missal-body-text missal-para', body));
      }
    }
    if (classified.length <= 1 && !hasRespondeo && !hasReplies && lang === 'fr') {
      sec.appendChild(el('p', 'field-help', L(
        'Le corps complet de cet article est absent de la numérisation historique Drioux ; il est consultable intégralement en anglais ou en espagnol (Paramètres → Langue).',
        'The full body of this article is missing from the historical Drioux French scan; switch language to English or Spanish to read it in full.',
        'El cuerpo completo de este artículo falta en la digitalización histórica de Drioux; está disponible íntegramente en inglés o español.',
        lang
      )));
    }
    sheet.appendChild(sec);
  });

  // Pied de page navigation + crédit
  const bottomNav = el('div', 'module-controls-bar');
  if (qIdx > 0) {
    const prevQ = qList[qIdx - 1];
    const pb = el('button', 'btn-outline-ios', `← ${formatPartDisplay(prevQ.part, lang)} Q. ${prevQ.q}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.questionId = prevQ.id;
      state.partFilter = prevQ.part;
      renderSumma();
    });
    bottomNav.appendChild(pb);
  }
  if (qIdx >= 0 && qIdx + 1 < qList.length) {
    const nextQ = qList[qIdx + 1];
    const nb = el('button', 'btn-primary-soft', `${formatPartDisplay(nextQ.part, lang)} Q. ${nextQ.q} →`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.questionId = nextQ.id;
      state.partFilter = nextQ.part;
      renderSumma();
    });
    bottomNav.appendChild(nb);
  }
  sheet.appendChild(bottomNav);
  sheet.appendChild(el('p', 'missal-source-credit', L(
    'Saint Thomas d’Aquin, Somme théologique — Traduction française de l’abbé Claude-Joseph Drioux (1853–1856, domaine public).',
    'St. Thomas Aquinas, Summa Theologiae — Fathers of the English Dominican Province (1920, public domain).',
    'Santo Tomás de Aquino, Suma Teológica — Edición digital en español (4 Partes completas: Ia, Ia-IIae, IIa-IIae, IIIa).',
    lang
  )));

  frag.appendChild(sheet);
  container.replaceChildren(frag);
  applyScrollRestore(0);
}

let catalogScrollY = 0;
let pendingRestoreScrollY = null;

export function getSummaHistoryState() {
  return { screen: state.screen, partFilter: state.partFilter, questionId: state.questionId || '' };
}

function applyScrollRestore(defaultTop = 0) {
  const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : defaultTop;
  pendingRestoreScrollY = null;
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  if (y > 0) {
    requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  }
}

async function renderSumma() {
  const container = $('summa-content');
  if (!container) return;
  const seq = ++renderSeq;
  const lang = getLanguage();
  try {
    const idx = await loadIndex(lang);
    if (seq !== renderSeq) return;
    if (state.screen === 'reader' && state.questionId) {
      await renderQuestionReader(container, idx, seq);
    } else {
      state.screen = 'catalog';
      renderCatalog(container, idx);
      applyScrollRestore(0);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', L(
      'Somme théologique indisponible',
      'Summa Theologiae unavailable',
      'Suma Teológica no disponible',
      lang
    )));
    box.appendChild(el('p', 'field-help', err?.message || L('Erreur de chargement.', 'Loading error.', 'Error de carga.', lang)));
    const retryBtn = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', lang));
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderSumma());
    box.appendChild(retryBtn);
    container.replaceChildren(box);
  }
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-summa-back')?.addEventListener('click', () => {
    if (hostCallbacks.directReturn) {
      hostCallbacks.onExit?.();
      return;
    }
    if (state.screen === 'reader') {
      state.screen = 'catalog';
      pendingRestoreScrollY = catalogScrollY || 0;
      hostCallbacks.onReplaceHistory?.();
      renderSumma();
    } else {
      hostCallbacks.onExit?.();
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    indexCache = null;
    indexLang = '';
    const view = $('view-summa');
    if (view && !view.classList.contains('hidden')) {
      renderSumma();
    }
  });
}

export async function openSumma(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    onSaveToCarnet: opts.onSaveToCarnet || hostCallbacks.onSaveToCarnet,
    showToast: opts.showToast || hostCallbacks.showToast,
    directReturn: Boolean(opts.returnLabel)
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  const lang = getLanguage();

  if (opts.historySubState) {
    state.screen = opts.historySubState.screen || 'catalog';
    state.partFilter = opts.historySubState.partFilter || state.partFilter;
    state.questionId = opts.historySubState.questionId || '';
    state.targetArticleIdx = -1;
  } else if (opts.initialQuestionId || opts.initialRef) {
    state.targetArticleIdx = Number.isInteger(opts.initialArticleIndex) ? opts.initialArticleIndex : -1;
    try {
      const idx = await loadIndex(lang);
      if (opts.initialQuestionId) {
        const found = (idx.questions || []).find((q) => q.id === opts.initialQuestionId);
        if (found) {
          state.partFilter = found.part;
          state.questionId = found.id;
          state.screen = 'reader';
        } else if (lang === 'es' && isSupplementQuestionId(opts.initialQuestionId)) {
          state.questionId = opts.initialQuestionId;
          state.screen = 'reader';
        }
      } else if (opts.initialRef) {
        const matched = parseSummaReference(opts.initialRef, idx.questions);
        if (matched?.supplUnavailable && lang === 'es') {
          state.questionId = matched.requestedId || 'suppl-q1';
          state.screen = 'reader';
        } else if (matched?.question) {
          state.partFilter = matched.question.part;
          state.questionId = matched.question.id;
          if (state.targetArticleIdx < 0 && matched.artIdx >= 0) state.targetArticleIdx = matched.artIdx;
          state.screen = 'reader';
        } else {
          state.searchQuery = String(opts.initialRef);
          state.screen = 'catalog';
        }
      }
    } catch {
      // Le message hors connexion s'affichera proprement dans renderSumma()
    }
  } else {
    state.screen = 'catalog';
    state.targetArticleIdx = -1;
  }

  await renderSumma();
  if (state.targetArticleIdx >= 0) {
    const idxToScroll = state.targetArticleIdx;
    state.targetArticleIdx = -1;
    requestAnimationFrame(() => {
      const artEl = document.querySelector(`#summa-content [data-summa-art="${idxToScroll}"]`);
      artEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}
