/* =========================================================
   COMPOSANTS RÉTRACTABLES UNIFORMES (FILTRES & SOMMAIRES · 3.3)
   - Fermés par défaut pour libérer immédiatement l'écran
   - Design Liquid Glass harmonisé sur tout le site
   - 100 % DOM pur + ARIA complet
   ========================================================= */

import { L } from './i18n.js';

function formatToggleAction(isOpen, sectionLabel) {
  return isOpen
    ? L(`Masquer ${sectionLabel}`, `Hide ${sectionLabel}`, `Ocultar ${sectionLabel}`)
    : L(`Afficher ${sectionLabel}`, `Show ${sectionLabel}`, `Mostrar ${sectionLabel}`);
}

function createSvgIcon(paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of paths) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  }
  return svg;
}

export function createFilterIcon() {
  return createSvgIcon([
    ['polygon', { points: '22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3' }]
  ]);
}

export function createTocIcon() {
  return createSvgIcon([
    ['line', { x1: '8', y1: '6', x2: '21', y2: '6' }],
    ['line', { x1: '8', y1: '12', x2: '21', y2: '12' }],
    ['line', { x1: '8', y1: '18', x2: '21', y2: '18' }],
    ['line', { x1: '3', y1: '6', x2: '3.01', y2: '6' }],
    ['line', { x1: '3', y1: '12', x2: '3.01', y2: '12' }],
    ['line', { x1: '3', y1: '18', x2: '3.01', y2: '18' }]
  ]);
}

/**
 * Construit un panneau de filtres rétractable fermé par défaut (3.3).
 */
export function createCollapsibleFilterBar({
  label = L('Filtres', 'Filters', 'Filtros'),
  activeSummary = '',
  contentEl = null,
  extraButton = null,
  defaultOpen = false
} = {}) {
  const resolvedLabel = String(label || L('Filtres', 'Filters', 'Filtros')).trim();
  const wrap = document.createElement('div');
  wrap.className = 'collapsible-filter-wrap';

  const row = document.createElement('div');
  row.className = 'collapsible-toolbar-row';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'collapsible-trigger-btn';
  const initialOpen = Boolean(defaultOpen);
  btn.setAttribute('aria-expanded', String(initialOpen));
  const initialAction = formatToggleAction(initialOpen, resolvedLabel);
  btn.setAttribute('aria-label', initialAction);
  btn.title = initialAction;

  const lblSpan = document.createElement('span');
  lblSpan.textContent = resolvedLabel;

  const badge = document.createElement('span');
  badge.className = `collapsible-active-tag${activeSummary ? '' : ' hidden'}`;
  badge.textContent = activeSummary;

  const chev = document.createElement('span');
  chev.className = 'collapsible-chev';
  chev.setAttribute('aria-hidden', 'true');
  chev.textContent = initialOpen ? '▴' : '▾';

  btn.append(createFilterIcon(), lblSpan, badge, chev);
  row.appendChild(btn);
  if (extraButton) row.appendChild(extraButton);

  const drawer = document.createElement('div');
  drawer.className = `collapsible-drawer${initialOpen ? '' : ' hidden'}`;
  if (contentEl) drawer.appendChild(contentEl);

  const syncExpandedMeta = (isOpen) => {
    btn.setAttribute('aria-expanded', String(isOpen));
    chev.textContent = isOpen ? '▴' : '▾';
    const actionTxt = formatToggleAction(isOpen, resolvedLabel);
    btn.setAttribute('aria-label', actionTxt);
    btn.title = actionTxt;
  };

  btn.addEventListener('click', () => {
    const willOpen = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    syncExpandedMeta(willOpen);
  });

  wrap.append(row, drawer);

  return {
    wrap,
    button: btn,
    drawer,
    setActiveSummary(text) {
      const clean = String(text || '').trim();
      badge.textContent = clean;
      badge.classList.toggle('hidden', !clean);
    },
    close() {
      drawer.classList.add('hidden');
      syncExpandedMeta(false);
    }
  };
}

/**
 * Construit un sommaire rétractable fermé par défaut (3.3 & 6.3).
 */
export function createCollapsibleToc({
  label = L('Sommaire', 'Contents', 'Índice'),
  items = [],
  onSelect = null,
  defaultOpen = false
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'collapsible-toc-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'collapsible-trigger-btn collapsible-toc-trigger';
  const initialOpen = Boolean(defaultOpen);

  const lblSpan = document.createElement('span');
  const cleanLabel = String(label || L('Sommaire', 'Contents', 'Índice')).trim();
  const alreadyCounted = /\(\d+\)\s*$/.test(cleanLabel);
  lblSpan.textContent = (items.length && !alreadyCounted) ? `${cleanLabel} (${items.length})` : cleanLabel;

  const chev = document.createElement('span');
  chev.className = 'collapsible-chev';
  chev.setAttribute('aria-hidden', 'true');

  const syncExpandedMeta = (isOpen) => {
    btn.setAttribute('aria-expanded', String(isOpen));
    chev.textContent = isOpen ? '▴' : '▾';
    const actionTxt = formatToggleAction(isOpen, cleanLabel);
    btn.setAttribute('aria-label', actionTxt);
    btn.title = actionTxt;
  };
  syncExpandedMeta(initialOpen);

  btn.append(createTocIcon(), lblSpan, chev);

  const drawer = document.createElement('div');
  drawer.className = `collapsible-drawer collapsible-toc-drawer${initialOpen ? '' : ' hidden'}`;

  for (const item of items) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `missal-jump-chip${item.active ? ' active' : ''}`;
    if (item.subtitle) {
      const strong = document.createElement('span');
      strong.className = 'toc-chip-main';
      strong.textContent = item.label;
      const sub = document.createElement('span');
      sub.className = 'toc-chip-sub';
      sub.textContent = item.subtitle;
      chip.append(strong, sub);
    } else {
      chip.textContent = item.label;
    }
    chip.addEventListener('click', () => {
      drawer.classList.add('hidden');
      syncExpandedMeta(false);
      onSelect?.(item);
    });
    drawer.appendChild(chip);
  }

  btn.addEventListener('click', () => {
    const willOpen = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    syncExpandedMeta(willOpen);
  });

  wrap.append(btn, drawer);
  return { wrap, button: btn, drawer };
}
