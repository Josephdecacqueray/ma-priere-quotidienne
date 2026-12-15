/* =========================================================
   MODULE 3 : SOMME THÉOLOGIQUE INTÉGRALE (SAINT THOMAS D'AQUIN)
   - Traduction française de l'abbé Claude-Joseph Drioux (domaine public)
   - 5 Parties (Ia, Ia-IIae, IIa-IIae, IIIa, Supplément) · 613 questions
   - Chargement 100 % paresseux (1 fichier JSON par question)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

const INDEX_URL = './data/summa/index.json';
const LAST_READING_KEY = 'mpq_last_reading_v1';
import { createCollapsibleFilterBar, createCollapsibleToc } from '../collapsible-ui.js';

let indexCache = null;
const questionCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  showToast: () => {}
};

let state = {
  screen: 'catalog', // 'catalog' | 'reader'
  partFilter: 'Ia',
  searchQuery: '',
  questionId: ''
};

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

function formatPartDisplay(part) {
  return part === 'Suppl' ? 'Supplément' : part;
}

async function loadIndex() {
  if (!indexCache) {
    const r = await fetch(INDEX_URL);
    if (!r.ok) throw new Error('Index de la Somme indisponible hors connexion.');
    indexCache = await r.json();
  }
  return indexCache;
}

async function loadQuestion(qId) {
  if (questionCache.has(qId)) return questionCache.get(qId);
  const r = await fetch(`./data/summa/q/${encodeURIComponent(qId)}.json`);
  if (!r.ok) throw new Error('Question indisponible hors connexion.');
  const data = await r.json();
  questionCache.set(qId, data);
  return data;
}

function saveLastSummaReading(qMeta) {
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'summa',
        id: qMeta.id,
        title: `Somme ${qMeta.part} q. ${qMeta.q}`,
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
  if (s === 'i' || s === 'ia' || s === '1a' || s === 'prima' || s === 'primapars') return 'Ia';
  if (s === 'iaiiae' || s === '1a2ae' || s === 'primasecundae') return 'Ia-IIae';
  if (s === 'iiaiiae' || s === '2a2ae' || s === 'secundasecundae') return 'IIa-IIae';
  if (s === 'iii' || s === 'iiia' || s === '3a' || s === 'tertia' || s === 'tertiapars') return 'IIIa';
  if (s.startsWith('sup')) return 'Suppl';
  return '';
}

function parseSummaReference(raw, questions) {
  const trimmed = norm(raw);
  if (!trimmed || !questions?.length) return null;

  // Ex: "IIa-IIae q. 83 a. 2", "II-II q. 82", "I-II q. 1", "Supplément q. 1", "q. 83"
  const mFull = trimmed.match(/^(iia[\s-]*iiae|ia[\s-]*iiae|2a[\s-]*2ae|1a[\s-]*2ae|ii[\s-]+ii|i[\s-]+ii|2[\s-]+2|1[\s-]+2|iiia|iii|3a|ia|1a|i|suppl?(?:ement)?\.?)\s*[,]?\s*(?:q\.?|quest(?:ion)?\.?)?\s*(\d+)(?:\s*[,]?\s*(?:a\.?|art(?:icle)?\.?)\s*(\d+))?/i);
  if (mFull) {
    const part = normalizePartToken(mFull[1]);
    const qNum = Number(mFull[2]);
    const artIdx = mFull[3] ? Math.max(0, Number(mFull[3]) - 1) : -1;
    if (part && Number.isFinite(qNum)) {
      const exact = questions.find((x) => x.part === part && x.q === qNum);
      if (exact) return { question: exact, artIdx };
    }
  }

  const mQOnly = trimmed.match(/^(?:q\.?|question)\s*(\d+)(?:\s*[,]?\s*(?:a\.?|art(?:icle)?\.?)\s*(\d+))?$/i);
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

  return null;
}

async function downloadPartOffline(questions, partLabel, statusEl, btn) {
  if (!questions?.length) return;
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  const urls = [INDEX_URL, ...questions.map((q) => `./data/summa/q/${encodeURIComponent(q.id)}.json`)];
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
      if (statusEl) statusEl.textContent = `Téléchargement ${partLabel} : ${done} / ${total} questions…`;
    }
    if (failCount === 0) {
      if (statusEl) statusEl.textContent = `${partLabel} prête pour le mode avion ✓ (${questions.length} questions)`;
      hostCallbacks.showToast?.(`Somme (${partLabel}) prête hors connexion ✓`);
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = `Téléchargement partiel : ${okCount}/${total} fichiers enregistrés (${failCount} indisponibles).`;
      hostCallbacks.showToast?.('Téléchargement partiel (vérifiez votre connexion).');
    } else {
      if (statusEl) statusEl.textContent = 'Téléchargement impossible hors connexion.';
      hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
    }
  } finally {
    btn.disabled = false;
  }
}

function classifySummaParagraph(text) {
  const t = String(text || '').trim();
  if (/^Objection\s*(?:N°|n°)?\s*\d+/i.test(t)) return { tag: t.match(/^Objection\s*(?:N°|n°)?\s*\d+[\.\:]?/i)[0], body: t.replace(/^Objection\s*(?:N°|n°)?\s*\d+[\.\:]?\s*/i, '') };
  if (/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+/i.test(t)) return { tag: t.match(/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+[\.\:]?/i)[0], body: t.replace(/^Réponse\s+à\s+l[’']objection\s*(?:N°|n°)?\s*\d+[\.\:]?\s*/i, '') };
  if (/^Mais\s+c[’']est\s+le\s+contraire/i.test(t) || /^Sed\s+contra/i.test(t)) return { tag: 'En sens contraire (Sed contra)', body: t.replace(/^(?:Mais\s+c[’']est\s+le\s+contraire|Sed\s+contra)[\.\:\s]*/i, '') };
  if (/^Conclusion\b/i.test(t)) return { tag: 'Conclusion', body: t.replace(/^Conclusion[\.\:\s]*/i, '') };
  if (/^Il\s+faut\s+répondre\b/i.test(t) || /^Réponse\s*:/i.test(t)) return { tag: 'Réponse (Respondeo)', body: t };
  return { tag: '', body: t };
}

function renderCatalog(container, idx) {
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', `Docteur Angélique · ${idx.questionsCount} questions`));
  hero.appendChild(el('h1', 'prayer-cover-title', 'Somme théologique'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Saint Thomas d’Aquin — Traduction française intégrale de l’abbé Claude-Joseph Drioux (domaine public).'));
  frag.appendChild(hero);

  // Recherche ou saut par référence
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = 'Ex. IIa-IIae q. 83 ou sujet…';
  input.setAttribute('aria-label', 'Rechercher une question ou référence dans la Somme théologique');
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', 'Aller');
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
    if (matched?.question) {
      state.partFilter = matched.question.part;
      state.questionId = matched.question.id;
      state.targetArticleIdx = matched.artIdx ?? -1;
      state.screen = 'reader';
      renderSumma().then(() => {
        if (state.targetArticleIdx >= 0) {
          const aIdx = state.targetArticleIdx;
          state.targetArticleIdx = -1;
          requestAnimationFrame(() => {
            document.querySelector(`#summa-content [data-summa-art="${aIdx}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
      });
    } else {
      renderQuestionsList(listWrap, idx);
    }
  });
  searchForm.append(input, goBtn);
  frag.appendChild(searchForm);

  // Onglets des 5 Parties rétractables (fermés par défaut · 3.3)
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Parties de la Somme théologique');
  for (const part of idx.parts || []) {
    const active = state.partFilter === part.id;
    const btn = el('button', `pill-btn${active ? ' active' : ''}`, part.id === 'Suppl' ? 'Supplément' : part.id);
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
    label: 'Choisir la partie',
    activeSummary: state.partFilter === 'Suppl' ? 'Supplément' : state.partFilter,
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const curPartMeta = (idx.parts || []).find((p) => p.id === state.partFilter);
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
  const partLabel = formatPartDisplay(state.partFilter);
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', `Mode avion : télécharger ${partLabel} (${partQuestions.length} questions)`);
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadPartOffline(partQuestions, partLabel, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
}

function renderQuestionsList(wrap, idx) {
  const q = norm(state.searchQuery);
  const all = idx.questions || [];
  const filtered = all.filter((item) => {
    if (!q) return item.part === state.partFilter;
    const hay = norm(`${item.part} q ${item.q} question ${item.q} ${item.title}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucune question trouvée pour cette recherche.'));
    return;
  }

  const grid = el('div', 'module-grid');
  const shown = q ? filtered.slice(0, 80) : filtered;
  for (const item of shown) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.summaQ = item.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', `${formatPartDisplay(item.part)} · Q. ${item.q}`));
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
    wrap.appendChild(el('p', 'field-help', `${filtered.length} questions trouvées (80 affichées). Affinez la recherche.`));
  }
}

async function renderQuestionReader(container, idx, seq) {
  const qList = idx.questions || [];
  const rawIdx = qList.findIndex((x) => x.id === state.questionId);
  const qIdx = rawIdx >= 0 ? rawIdx : 0;
  const qMeta = qList[qIdx];
  if (!qMeta) return;
  state.questionId = qMeta.id;
  saveLastSummaReading(qMeta);

  container.replaceChildren(el('p', 'empty-sub', 'Chargement de la question…'));

  let qData;
  try {
    qData = await loadQuestion(qMeta.id);
  } catch (err) {
    if (seq !== renderSeq) return;
    const errBox = el('div', 'info-card');
    errBox.appendChild(el('strong', '', 'Question indisponible hors connexion'));
    errBox.appendChild(el('p', 'field-help', err?.message || 'Connectez-vous une fois ou utilisez le mode avion sur cette partie.'));
    const retryBtn = el('button', 'btn-primary-soft', 'Réessayer');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderSumma());
    const backBtn = el('button', 'btn-outline-ios', '← Retour au catalogue');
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
  const backBtn = el('button', 'btn-outline-ios', `← ${formatPartDisplay(qMeta.part)}`);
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
  frag.appendChild(ctrl);

  // En-tête de la question
  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${qData.partLabel || qMeta.part} · Question ${qData.q}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', qData.title || qMeta.title));

  // Prologue de la question
  if (Array.isArray(qData.intro) && qData.intro.length > 0) {
    const introBox = el('div', 'missal-section');
    for (const p of qData.intro) {
      introBox.appendChild(el('p', 'missal-body-text missal-para', p));
    }
    sheet.appendChild(introBox);
  }

  // Sommaire rétractable des articles (fermé par défaut · 3.3)
  const articles = Array.isArray(qData.articles) ? qData.articles : [];
  if (articles.length >= 2) {
    const toc = createCollapsibleToc({
      label: 'Sommaire des articles',
      items: articles.map((art, i) => ({
        idx: i,
        label: `Art. ${i + 1}`,
        subtitle: art.title ? String(art.title).replace(/^Article\s+\d+\s*[:.-]?\s*/i, '').slice(0, 68) : ''
      })),
      onSelect: (item) => {
        const target = container.querySelector(`[data-summa-art="${item.idx}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    sheet.appendChild(toc.wrap);
  }

  // Articles
  articles.forEach((art, i) => {
    const sec = el('section', 'missal-section summa-article-card');
    sec.dataset.summaArt = String(i);
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', art.title || `Article ${i + 1}`));
    sec.appendChild(h2);

    for (const rawP of art.paragraphs || []) {
      const { tag, body } = classifySummaParagraph(rawP);
      if (tag) {
        sec.appendChild(el('div', 'summa-section-tag', tag));
      }
      if (body) {
        sec.appendChild(el('p', 'missal-body-text missal-para', body));
      }
    }
    sheet.appendChild(sec);
  });

  // Pied de page navigation + crédit
  const bottomNav = el('div', 'module-controls-bar');
  if (qIdx > 0) {
    const prevQ = qList[qIdx - 1];
    const pb = el('button', 'btn-outline-ios', `← ${prevQ.part} Q. ${prevQ.q}`);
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
    const nb = el('button', 'btn-primary-soft', `${nextQ.part} Q. ${nextQ.q} →`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.questionId = nextQ.id;
      state.partFilter = nextQ.part;
      renderSumma();
    });
    bottomNav.appendChild(nb);
  }
  sheet.appendChild(bottomNav);
  sheet.appendChild(el('p', 'missal-source-credit', 'Saint Thomas d’Aquin, Somme théologique — Traduction française de l’abbé Claude-Joseph Drioux (1853–1856, domaine public).'));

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
  try {
    const idx = await loadIndex();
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
    box.appendChild(el('strong', '', 'Somme théologique indisponible'));
    box.appendChild(el('p', 'field-help', err?.message || 'Erreur de chargement.'));
    const retryBtn = el('button', 'btn-outline-ios', 'Réessayer');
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
}

export async function openSumma(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    showToast: opts.showToast || hostCallbacks.showToast,
    directReturn: Boolean(opts.returnLabel)
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;

  if (opts.historySubState) {
    state.screen = opts.historySubState.screen || 'catalog';
    state.partFilter = opts.historySubState.partFilter || state.partFilter;
    state.questionId = opts.historySubState.questionId || '';
    state.targetArticleIdx = -1;
  } else if (opts.initialQuestionId || opts.initialRef) {
    state.targetArticleIdx = Number.isInteger(opts.initialArticleIndex) ? opts.initialArticleIndex : -1;
    try {
      const idx = await loadIndex();
      if (opts.initialQuestionId) {
        const found = (idx.questions || []).find((q) => q.id === opts.initialQuestionId);
        if (found) {
          state.partFilter = found.part;
          state.questionId = found.id;
          state.screen = 'reader';
        }
      } else if (opts.initialRef) {
        const matched = parseSummaReference(opts.initialRef, idx.questions);
        if (matched?.question) {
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
