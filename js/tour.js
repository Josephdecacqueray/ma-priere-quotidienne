/* =========================================================
   VISITE GUIDÉE DE PREMIÈRE VISITE (LIQUID GLASS)
   - Étape 1 : Bienvenue + Choix explicite du Missel
     (Temps ordinaire vs Missel de 1962), modifiable dans Paramètres
   - Chargée dynamiquement à la première visite ou sur demande
   - 100 % DOM pur (zéro innerHTML) · Multilingue FR / EN / ES
   ========================================================= */

import { getLanguage, t } from './i18n.js';
import { SPACE_PROFILES } from './personalization.js';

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
      chooseProfileLabel: 'Choose your starting space',
      chooseProfileHint: 'Everything remains accessible in “All tools” and customizable anytime.',
      profileSelectedToast: (label) => `Space set to “${label}” ✓`,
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
          body: 'Welcome to your calm, offline-ready Catholic prayer companion. First, choose the Missal you follow:',
          tip: 'Works 100% offline on iPhone, Android, and desktop.',
          portrait: './img/vierge-en-priere.webp',
          accent: 'gold',
          hasRiteChooser: true
        },
        {
          kicker: 'Your Pace, Your Clarity',
          title: 'Choose what you want to see every day',
          body: 'Pick a starter layout tailored to your prayer life — from pure simplicity to full liturgy, study, or choir:',
          tip: 'Hidden tools are never deleted — open “All tools” anytime.',
          iconShapes: [
            ['rect', { x: '3.5', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '13.7', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '3.5', y: '13.7', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '13.7', y: '13.7', width: '6.8', height: '6.8', rx: '2' }]
          ],
          accent: 'green',
          hasProfileChooser: true
        },
        {
          kicker: 'Account & Continuity',
          title: 'Keep your notebook across all your devices',
          body: 'Open Settings at the top right to sign in or create a free account with any e-mail address and sync your prayers, intentions, novenas, and preferences.',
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
      chooseProfileLabel: 'Elige tu espacio inicial',
      chooseProfileHint: 'Todo sigue disponible en «Todas las herramientas» y personalizable en cualquier momento.',
      profileSelectedToast: (label) => `Espacio ajustado a «${label}» ✓`,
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
          body: 'Tu espacio católico de oración, sereno y sin conexión. Elige primero el Misal que sigues cada día:',
          tip: 'Funciona 100 % sin conexión en móvil y ordenador.',
          portrait: './img/vierge-en-priere.webp',
          accent: 'gold',
          hasRiteChooser: true
        },
        {
          kicker: 'A tu medida',
          title: 'Elige qué deseas ver cada día',
          body: 'Escoge un perfil inicial adaptado a tu ritmo — desde la sencillez total hasta la liturgia, el estudio o el coro:',
          tip: 'Nada se borra: abre «Todas las herramientas» en un toque.',
          iconShapes: [
            ['rect', { x: '3.5', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '13.7', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '3.5', y: '13.7', width: '6.8', height: '6.8', rx: '2' }],
            ['rect', { x: '13.7', y: '13.7', width: '6.8', height: '6.8', rx: '2' }]
          ],
          accent: 'green',
          hasProfileChooser: true
        },
        {
          kicker: 'Cuenta y Continuidad',
          title: 'Tu cuaderno en todos tus dispositivos',
          body: 'Abre Ajustes arriba a la derecha para iniciar sesión o crear una cuenta gratuita con cualquier correo electrónico y sincronizar tus oraciones, intenciones y novenas.',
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
    chooseProfileLabel: 'Choisissez votre profil d’espace',
    chooseProfileHint: 'Modifiable à tout moment dans « Personnaliser ». Rien n’est jamais supprimé.',
    profileSelectedToast: (label) => `Espace réglé sur « ${label} » ✓`,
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
        body: 'Votre compagnon de prière catholique, clair et disponible hors connexion. Choisissez d’abord votre Missel\u00A0:',
        tip: 'Tout fonctionne même en mode avion, sur téléphone comme sur ordinateur.',
        portrait: './img/vierge-en-priere.webp',
        accent: 'gold',
        hasRiteChooser: true
      },
      {
        kicker: 'Un espace à votre rythme',
        title: 'Choisissez quoi afficher au quotidien',
        body: 'Sélectionnez un profil de départ adapté à vos besoins — de la simplicité absolue jusqu’à l’étude ou la chorale.',
        tip: 'Les outils masqués restent accessibles en 1 geste dans « Tous les outils ».',
        iconShapes: [
          ['rect', { x: '3.5', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
          ['rect', { x: '13.7', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
          ['rect', { x: '3.5', y: '13.7', width: '6.8', height: '6.8', rx: '2' }],
          ['rect', { x: '13.7', y: '13.7', width: '6.8', height: '6.8', rx: '2' }]
        ],
        accent: 'green',
        hasProfileChooser: true
      },
      {
        kicker: 'Compte & Continuité',
        title: 'Retrouvez votre carnet sur tous vos appareils',
        body: 'Ouvrez les Paramètres en haut à droite pour créer un compte gratuit avec n’importe quelle adresse e-mail et synchroniser vos prières, intentions, neuvaines et préférences sans jamais rien perdre.',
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

  // Choix du profil d'espace (Étape 2 — 1 geste pour adapter l'interface à tous les publics)
  if (step.hasProfileChooser) {
    const profWrap = el('div', 'tour-rite-chooser tour-profile-chooser');
    profWrap.setAttribute('role', 'radiogroup');
    profWrap.setAttribute('aria-label', copy.chooseProfileLabel);
    const grid = el('div', 'tour-profile-grid');
    SPACE_PROFILES.forEach((prof) => {
      const selected = state.selectedProfile === prof.id;
      const btn = el('button', `tour-rite-card tour-profile-btn${selected ? ' is-selected' : ''}`);
      btn.type = 'button';
      btn.dataset.tourProfile = prof.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      const headRow = el('div', 'tour-rite-card-head');
      headRow.appendChild(el('strong', 'tour-rite-card-title', prof.shortLabel));
      const check = el('span', 'tour-rite-check', selected ? '✓' : '');
      check.setAttribute('aria-hidden', 'true');
      headRow.appendChild(check);
      btn.appendChild(headRow);
      btn.appendChild(el('span', 'tour-rite-card-sub', prof.audience));
      btn.addEventListener('click', () => {
        state.selectedProfile = prof.id;
        grid.querySelectorAll('.tour-profile-btn').forEach((cardBtn) => {
          const isSel = cardBtn.dataset.tourProfile === prof.id;
          cardBtn.classList.toggle('is-selected', isSel);
          cardBtn.setAttribute('aria-checked', String(isSel));
          const chk = cardBtn.querySelector('.tour-rite-check');
          if (chk) chk.textContent = isSel ? '✓' : '';
        });
        state.onSelectProfile?.(prof.id);
        state.showToast?.(copy.profileSelectedToast(prof.shortLabel));
      });
      grid.appendChild(btn);
    });
    profWrap.appendChild(grid);
    profWrap.appendChild(el('p', 'tour-rite-hint', copy.chooseProfileHint));
    scrollBody.appendChild(profWrap);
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

export function openGuidedTour({ currentRite = '1962', currentProfile = 'liturgie', onSelectRite, onSelectProfile, onFinish, onOpen, onClose, showToast } = {}) {
  const existing = document.getElementById('guided-tour-overlay');
  if (existing) existing.remove();

  currentStep = 0;
  let copy = getTourCopy(getLanguage());
  const state = {
    selectedRite: currentRite === 'ordinary' ? 'ordinary' : '1962',
    selectedProfile: currentProfile || 'liturgie',
    onSelectRite,
    onSelectProfile,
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
