/* =========================================================
   VISITE GUIDÉE DE PREMIÈRE VISITE (LIQUID GLASS)
   - Étape 1 : Bienvenue + Choix explicite du Missel
     (Temps ordinaire vs Missel de 1962), modifiable dans Paramètres
   - Chargée dynamiquement à la première visite ou sur demande
   - 100 % DOM pur (zéro innerHTML) · Multilingue FR / EN / ES
   ========================================================= */

import { getLanguage, t } from './i18n.js';

const TOUR_SEEN_KEY = 'mpq_tour_seen_v1';

let currentStep = 0;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function buildStepSvg(shapes) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

function getTourCopy(lang = getLanguage()) {
  const l = ['en', 'es'].includes(lang) ? lang : 'fr';
  const appTitle = t('app.title', null, l);
  const ordinaryTitle = t('home.ordinaryTime', null, l);
  const missal1962Title = t('home.missal1962', null, l);
  const heroAlt = t('header.heroAlt', null, l);

  if (l === 'en') {
    return {
      lang: l,
      dialogAriaLabel: `Guided tour of ${appTitle}`,
      heroAlt,
      stepOf: (i, n) => `Step ${i} / ${n}`,
      skip: 'Skip',
      prev: 'Back',
      next: 'Next',
      start: 'Get started',
      chooseMissalLabel: 'Choose your Missal',
      chooseMissalHint: 'You can change this choice anytime in Settings.',
      ordinaryTitle,
      ordinarySub: 'Ordinary Roman Calendar · Daily Mass & Readings',
      missal1962Title,
      missal1962Sub: 'Extraordinary Form · Traditional Roman Missal & Breviary',
      riteSelectedToast: (rite) => (
        rite === 'ordinary'
          ? 'Calendar & readings set to Ordinary Time ✓'
          : 'Calendar & readings set to 1962 Missal ✓'
      ),
      steps: [
        {
          kicker: 'Welcome',
          title: appTitle,
          body: 'Welcome to your sober, offline-ready Catholic prayer companion. Start by choosing the Missal you wish to follow each day:',
          tip: 'Everything works offline on mobile and desktop.',
          portrait: './img/vierge-en-priere.webp',
          accent: 'gold',
          hasRiteChooser: true
        },
        {
          kicker: 'Liturgy, Sacred Chants & Library',
          title: 'Daily Readings, Chants & Catholic Classics',
          body: 'Access daily Mass readings, the Divine Office, Rosary mysteries, over 5,000 sacred polyphonies & Gregorian chants, the Bible, Catechism, Summa Theologiae, and Imitation of Christ.',
          tip: 'Drop bookmarks anywhere in your readings and share any score in one tap.',
          iconShapes: [
            ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
            ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }]
          ],
          accent: 'green'
        },
        {
          kicker: 'Account & Continuity',
          title: 'Keep your notebook across all your devices',
          body: 'Tap the profile icon at the top left to sign in or create a free account with any e-mail address and sync your prayers, intentions, novenas, and preferences.',
          tip: 'You can reopen this introduction anytime from Settings.',
          iconShapes: [
            ['path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }],
            ['circle', { cx: '12', cy: '7', r: '4' }]
          ],
          accent: 'red'
        }
      ]
    };
  }
  if (l === 'es') {
    return {
      lang: l,
      dialogAriaLabel: `Visita guiada de ${appTitle}`,
      heroAlt,
      stepOf: (i, n) => `Paso ${i} / ${n}`,
      skip: 'Omitir',
      prev: 'Anterior',
      next: 'Siguiente',
      start: 'Comenzar',
      chooseMissalLabel: 'Elige tu Misal',
      chooseMissalHint: 'Podrás cambiar esta opción en cualquier momento en Ajustes.',
      ordinaryTitle,
      ordinarySub: 'Calendario romano ordinario · Misa y lecturas del día',
      missal1962Title,
      missal1962Sub: 'Forma extraordinaria · Misal y Breviario romanos de 1962',
      riteSelectedToast: (rite) => (
        rite === 'ordinary'
          ? 'Calendario y lecturas ajustados al Tiempo ordinario ✓'
          : 'Calendario y lecturas ajustados al Misal 1962 ✓'
      ),
      steps: [
        {
          kicker: 'Bienvenido',
          title: appTitle,
          body: 'Bienvenido a tu cuaderno de oración católica, sobrio y disponible sin conexión. Elige primero el Misal que deseas seguir cada día:',
          tip: 'Todo funciona incluso en modo avión, en móvil y en ordenador.',
          portrait: './img/vierge-en-priere.webp',
          accent: 'gold',
          hasRiteChooser: true
        },
        {
          kicker: 'Liturgia, Cantos y Biblioteca',
          title: 'Lecturas del día, Cantos sagrados y Biblioteca',
          body: 'Encuentra cada día las lecturas de la Misa, el Breviario, el Santo Rosario, más de 5 000 cantos sagrados y polifonías, la Biblia, el Catecismo, la Suma Teológica y la Imitación de Cristo.',
          tip: 'Coloca marcadores en cualquier lectura y comparte partituras en un toque.',
          iconShapes: [
            ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
            ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }]
          ],
          accent: 'green'
        },
        {
          kicker: 'Cuenta y Continuidad',
          title: 'Tu cuaderno en todos tus dispositivos',
          body: 'Toca el icono de perfil arriba a la izquierda para iniciar sesión o crear una cuenta gratuita con cualquier correo electrónico y sincronizar tus oraciones, intenciones y novenas.',
          tip: 'Puedes volver a ver esta presentación desde Ajustes en cualquier momento.',
          iconShapes: [
            ['path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }],
            ['circle', { cx: '12', cy: '7', r: '4' }]
          ],
          accent: 'red'
        }
      ]
    };
  }
  return {
    lang: 'fr',
    dialogAriaLabel: `Visite guidée de ${appTitle}`,
    heroAlt,
    stepOf: (i, n) => `Étape ${i} / ${n}`,
    skip: 'Passer',
    prev: 'Précédent',
    next: 'Suivant',
    start: 'Commencer',
    chooseMissalLabel: 'Choisissez votre Missel',
    chooseMissalHint: 'Modifiable à tout moment dans les Paramètres.',
    ordinaryTitle,
    ordinarySub: 'Calendrier romain ordinaire · Messe et lectures du jour',
    missal1962Title,
    missal1962Sub: 'Forme extraordinaire · Missel et Bréviaire romains de 1962',
    riteSelectedToast: (rite) => (
      rite === 'ordinary'
        ? 'Calendrier & lectures réglés sur le Temps ordinaire ✓'
        : 'Calendrier & lectures réglés sur le Missel 1962 ✓'
    ),
    steps: [
      {
        kicker: 'Bienvenue',
        title: appTitle,
        body: 'Votre carnet de prière catholique, sobre et disponible hors connexion. Choisissez dès maintenant le Missel que vous souhaitez suivre au quotidien :',
        tip: 'Tout fonctionne même en mode avion, sur mobile comme sur ordinateur.',
        portrait: './img/vierge-en-priere.webp',
        accent: 'gold',
        hasRiteChooser: true
      },
      {
        kicker: 'Liturgie, Chants & Bibliothèque',
        title: 'Lectures du jour, Chants sacrés & Bibliothèque',
        body: 'Retrouvez chaque jour les lectures de la Messe, les Heures du Bréviaire, le Chapelet, les chants grégoriens et polyphoniques, la Bible, le Catéchisme, saint Thomas et l’Imitation de Jésus-Christ.',
        tip: 'Posez des marque-pages partout dans vos lectures et partagez vos partitions en un geste.',
        iconShapes: [
          ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
          ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }]
        ],
        accent: 'green'
      },
      {
        kicker: 'Compte & Continuité',
        title: 'Retrouvez votre carnet sur tous vos appareils',
        body: 'Utilisez l’icône de profil en haut à gauche pour créer un compte gratuit avec n’importe quelle adresse e-mail et synchroniser vos prières, intentions, neuvaines et préférences sans jamais rien perdre.',
        tip: 'Vous pouvez revoir cette présentation à tout moment dans les Paramètres.',
        iconShapes: [
          ['path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }],
          ['circle', { cx: '12', cy: '7', r: '4' }]
        ],
        accent: 'red'
      }
    ]
  };
}

export function hasSeenTour() {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, '1');
  } catch {
    // Ignoré
  }
}

function renderStep(overlay, state, copy, onClose) {
  const step = copy.steps[currentStep];
  const card = overlay.querySelector('.tour-card');
  if (!card) return;
  card.replaceChildren();

  const topBar = el('div', 'tour-top-bar');
  topBar.appendChild(el('span', 'tour-step-counter', copy.stepOf(currentStep + 1, copy.steps.length)));
  const skipBtn = el('button', 'tour-skip-btn', copy.skip);
  skipBtn.id = 'btn-tour-skip';
  skipBtn.type = 'button';
  skipBtn.addEventListener('click', () => {
    markTourSeen();
    onClose();
  });
  topBar.appendChild(skipBtn);
  card.appendChild(topBar);

  const scrollBody = el('div', 'tour-scroll-body');

  if (step.portrait) {
    const cameo = el('div', 'tour-portrait-cameo');
    const img = document.createElement('img');
    img.src = step.portrait;
    img.alt = copy.heroAlt;
    img.width = 76;
    img.height = 76;
    cameo.appendChild(img);
    scrollBody.appendChild(cameo);
  } else {
    const iconWrap = el('div', `tour-icon-orb tour-orb-${step.accent}`);
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.appendChild(buildStepSvg(step.iconShapes));
    scrollBody.appendChild(iconWrap);
  }

  scrollBody.appendChild(el('span', 'tour-kicker', step.kicker));
  scrollBody.appendChild(el('h2', 'tour-title', step.title));
  scrollBody.appendChild(el('p', 'tour-body', step.body));

  // Choix explicite du Missel dès la première arrivée (Temps ordinaire vs Missel de 1962)
  if (step.hasRiteChooser) {
    const chooserWrap = el('div', 'tour-rite-chooser');
    chooserWrap.setAttribute('role', 'radiogroup');
    chooserWrap.setAttribute('aria-label', copy.chooseMissalLabel);

    const options = [
      { id: 'ordinary', title: copy.ordinaryTitle, sub: copy.ordinarySub },
      { id: '1962', title: copy.missal1962Title, sub: copy.missal1962Sub }
    ];

    const grid = el('div', 'tour-rite-grid');
    options.forEach((opt) => {
      const selected = state.selectedRite === opt.id;
      const btn = el('button', `tour-rite-card${selected ? ' is-selected' : ''}`);
      btn.type = 'button';
      btn.dataset.tourRite = opt.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));

      const headRow = el('div', 'tour-rite-card-head');
      headRow.appendChild(el('strong', 'tour-rite-card-title', opt.title));
      const check = el('span', 'tour-rite-check', selected ? '✓' : '');
      check.setAttribute('aria-hidden', 'true');
      headRow.appendChild(check);
      btn.appendChild(headRow);
      btn.appendChild(el('span', 'tour-rite-card-sub', opt.sub));

      btn.addEventListener('click', () => {
        state.selectedRite = opt.id;
        grid.querySelectorAll('.tour-rite-card').forEach((cardBtn) => {
          const isSel = cardBtn.dataset.tourRite === opt.id;
          cardBtn.classList.toggle('is-selected', isSel);
          cardBtn.setAttribute('aria-checked', String(isSel));
          const chk = cardBtn.querySelector('.tour-rite-check');
          if (chk) chk.textContent = isSel ? '✓' : '';
        });
        state.onSelectRite?.(opt.id);
        state.showToast?.(copy.riteSelectedToast(opt.id));
      });
      grid.appendChild(btn);
    });
    chooserWrap.appendChild(grid);
    chooserWrap.appendChild(el('p', 'tour-rite-hint', copy.chooseMissalHint));
    scrollBody.appendChild(chooserWrap);
  }

  scrollBody.appendChild(el('p', 'tour-tip', step.tip));
  card.appendChild(scrollBody);
  scrollBody.scrollTop = 0;

  const footer = el('div', 'tour-footer');

  const dots = el('div', 'tour-dots');
  dots.setAttribute('aria-hidden', 'true');
  copy.steps.forEach((_, i) => {
    dots.appendChild(el('span', `tour-dot${i === currentStep ? ' active' : ''}`));
  });
  footer.appendChild(dots);

  const actions = el('div', 'tour-actions');
  if (currentStep > 0) {
    const prevBtn = el('button', 'btn-outline-ios tour-btn-prev', copy.prev);
    prevBtn.id = 'btn-tour-prev';
    prevBtn.type = 'button';
    prevBtn.addEventListener('click', () => {
      currentStep -= 1;
      renderStep(overlay, state, copy, onClose);
    });
    actions.appendChild(prevBtn);
  }

  const isLast = currentStep === copy.steps.length - 1;
  const nextBtn = el('button', 'btn-primary-ios tour-btn-next', isLast ? copy.start : copy.next);
  nextBtn.id = 'btn-tour-next';
  nextBtn.type = 'button';
  nextBtn.addEventListener('click', () => {
    if (isLast) {
      markTourSeen();
      onClose();
    } else {
      currentStep += 1;
      renderStep(overlay, state, copy, onClose);
    }
  });
  actions.appendChild(nextBtn);
  footer.appendChild(actions);
  card.appendChild(footer);
}

export function openGuidedTour({ currentRite = '1962', onSelectRite, onFinish, onOpen, onClose, showToast } = {}) {
  const existing = document.getElementById('guided-tour-overlay');
  if (existing) existing.remove();

  currentStep = 0;
  let copy = getTourCopy(getLanguage());
  const state = {
    selectedRite: currentRite === 'ordinary' ? 'ordinary' : '1962',
    onSelectRite,
    showToast
  };

  const overlay = el('div', 'tour-overlay');
  overlay.id = 'guided-tour-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', copy.dialogAriaLabel);

  const card = el('div', 'tour-card tour-card-structured');
  overlay.appendChild(card);

  const onLangChanged = () => {
    if (!overlay.isConnected) {
      window.removeEventListener('mpq:lang-changed', onLangChanged);
      return;
    }
    copy = getTourCopy(getLanguage());
    overlay.setAttribute('aria-label', copy.dialogAriaLabel);
    renderStep(overlay, state, copy, close);
  };

  const close = () => {
    window.removeEventListener('mpq:lang-changed', onLangChanged);
    overlay.remove();
    onClose?.();
    onFinish?.();
  };

  window.addEventListener('mpq:lang-changed', onLangChanged);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      markTourSeen();
      close();
    }
  });

  renderStep(overlay, state, copy, close);
  document.body.appendChild(overlay);
  onOpen?.(close);
}
