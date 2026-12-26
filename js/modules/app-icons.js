/* =========================================================
   ICÔNES VECTORIELLES OFFICIELLES V21 (CHOIX UTILISATEUR)
   - 100 % DOM pur (createElementNS, zéro innerHTML)
   - 1C Maison SF-Style · 2B Carnet signet · 3A Chapelet perles
   - 4A 3 livres Apple Music · 5A Horloge · 6B Missel fermé
   - 7A Clé de sol · ARDOR Croix simple · 9C Bible reliée
   - CEC Clés croisées FSSP · 11C Balance · Imitation Couronne d'épines + croix
   ========================================================= */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_SHAPES = {
  // 1C · Maison SF-Style
  home: [
    ['path', { d: 'M3 10.5 12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 20z', fill: 'currentColor', 'fill-opacity': '0.14' }],
    ['path', { d: 'M9.5 21.5V15h5v6.5' }]
  ],
  // 2B · Carnet avec signet
  carnet: [
    ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '3' }],
    ['path', { d: 'M9 3v9l2.5-1.8L14 12V3' }],
    ['path', { d: 'M8 16h8' }]
  ],
  // 3A · Boucle de perles + croix
  rosary: [
    ['circle', { cx: '12', cy: '8.5', r: '5.5', 'stroke-dasharray': '0.7 3.4', 'stroke-width': '2.45' }],
    ['path', { d: 'M12 14v7.5M9.5 17.8h5' }]
  ],
  // 4A · 3 livres verticaux Apple Music
  library: [
    ['rect', { x: '3.6', y: '4.2', width: '3.9', height: '15.8', rx: '1' }],
    ['rect', { x: '9.2', y: '6.1', width: '3.9', height: '13.9', rx: '1' }],
    ['path', { d: 'M15.4 5.2l3.7-1L21.7 18.8l-3.7 1z' }]
  ],
  // 5A · Horloge des heures
  breviary: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['path', { d: 'M12 7v5l3.5 2' }]
  ],
  // 6B · Missel fermé à croix
  missal: [
    ['path', { d: 'M5 4a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2z' }],
    ['path', { d: 'M5 18a2 2 0 0 1 2-2h12' }],
    ['path', { d: 'M12.5 6v6M10 8.5h5' }]
  ],
  // 7A · Clé de sol calligraphique
  chants: [
    ['path', { d: 'M12.6 15.6c-2 0-3-1.3-2.6-2.8.3-1.5 1.8-2.4 3.5-1.8 1.7.6 2.7 2.4 2 4.4-.6 2-2.7 3.2-5 2.6-2.5-.6-3.7-3.1-2.8-5.7.9-2.7 4.2-4.3 5.7-6.4 1-1.4.8-3-.3-3.1-1.1-.1-1.9 1.2-1.6 3.3l1.7 13.5c.2 1.5-.8 2.5-2.1 2.5-1.1 0-1.9-.8-1.7-1.8', 'stroke-width': '1.65' }]
  ],
  // ARDOR · Croix catholique simple (croix latine épurée)
  ardor: [
    ['path', { d: 'M12 3v18' }],
    ['path', { d: 'M6.5 9h11' }]
  ],
  // 9C · Volume relié avec croix (Sainte Bible)
  bible: [
    ['rect', { x: '5', y: '2.5', width: '14', height: '19', rx: '2' }],
    ['path', { d: 'M12 6.5v7M9.5 9.5h5' }],
    ['path', { d: 'M8 21.5V19h8v2.5' }]
  ],
  // CEC · Clés croisées traditionnelles façon FSSP (en sautoir, pannetons dentelés vers l'extérieur)
  catechism: [
    // Tiges croisées
    ['path', { d: 'M8.4 15.6 17.6 6.4', 'stroke-width': '1.75' }],
    ['path', { d: 'M15.6 15.6 6.4 6.4', 'stroke-width': '1.75' }],
    // Anneaux trilobés/travaillés en bas
    ['circle', { cx: '6.6', cy: '17.4', r: '2.6', 'stroke-width': '1.65' }],
    ['circle', { cx: '17.4', cy: '17.4', r: '2.6', 'stroke-width': '1.65' }],
    // Pannetons rectangulaires dentelés tournés vers l'extérieur
    ['path', { d: 'M17.6 6.4l2-2M16.2 7.8l1.6-1.6 2 2-1.2 1.2-1-.9-.9.9', 'stroke-width': '1.5' }],
    ['path', { d: 'M6.4 6.4l-2-2M7.8 7.8l-1.6-1.6-2 2 1.2 1.2 1-.9.9.9', 'stroke-width': '1.5' }],
    // Cordon d'union discret au croisement
    ['circle', { cx: '12', cy: '12', r: '1.15', fill: 'currentColor', stroke: 'none' }]
  ],
  // 11C · Balance Foi & Raison (Somme théologique)
  summa: [
    ['path', { d: 'M12 3v18M6 21h12M4 8h16' }],
    ['path', { d: 'M4 8l-2 5h4zM20 8l-2 5h4z' }]
  ],
  // Imitation de Jésus-Christ · Couronne d'épines avec croix catholique simple au milieu
  imitation: [
    // Couronne tressée
    ['circle', { cx: '12', cy: '12', r: '8.4', 'stroke-width': '1.75' }],
    ['circle', { cx: '12', cy: '12', r: '7.1', 'stroke-dasharray': '3 2.5', 'stroke-width': '1.1', opacity: '0.68' }],
    // Épines tout autour
    ['path', { d: 'M12 1.9l.8 2M18.9 5.1l-1.1 1.7M22.1 12l-2 .8M18.9 18.9l-1.7-1.1M12 22.1l-.8-2M5.1 18.9l1.1-1.7M1.9 12l2-.8M5.1 5.1l1.7 1.1', 'stroke-width': '1.35' }],
    // Croix catholique simple centrée à l'intérieur
    ['path', { d: 'M12 7.2v9.6M9.1 10.6h5.8', 'stroke-width': '1.8' }]
  ],
  // Utilitaires système iOS 27
  novenas: [
    ['rect', { x: '3', y: '4', width: '18', height: '18', rx: '3' }],
    ['line', { x1: '16', y1: '2', x2: '16', y2: '6' }],
    ['line', { x1: '8', y1: '2', x2: '8', y2: '6' }],
    ['line', { x1: '3', y1: '10', x2: '21', y2: '10' }]
  ],
  intentions: [
    ['path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]
  ],
  search: [
    ['circle', { cx: '11', cy: '11', r: '7.2' }],
    ['line', { x1: '20.5', y1: '20.5', x2: '16.2', y2: '16.2' }]
  ],
  plus: [
    ['line', { x1: '12', y1: '5', x2: '12', y2: '19' }],
    ['line', { x1: '5', y1: '12', x2: '19', y2: '12' }]
  ],
  close: [
    ['line', { x1: '18', y1: '6', x2: '6', y2: '18' }],
    ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }]
  ],
  settings: [
    ['circle', { cx: '12', cy: '12', r: '3' }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }]
  ],
  laPriere: [
    ['path', { d: 'M12 3v18' }],
    ['path', { d: 'M6.5 9h11' }]
  ],
  recueil: [
    ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '3' }],
    ['path', { d: 'M9 3v9l2.5-1.8L14 12V3' }],
    ['path', { d: 'M8 16h8' }]
  ],
  chevronRight: [
    ['polyline', { points: '9 18 15 12 9 6' }]
  ],
  allTools: [
    ['rect', { x: '3.5', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
    ['rect', { x: '13.7', y: '3.5', width: '6.8', height: '6.8', rx: '2' }],
    ['rect', { x: '3.5', y: '13.7', width: '6.8', height: '6.8', rx: '2' }],
    ['rect', { x: '13.7', y: '13.7', width: '6.8', height: '6.8', rx: '2' }]
  ],
  personalize: [
    ['line', { x1: '4', y1: '7', x2: '20', y2: '7' }],
    ['circle', { cx: '9', cy: '7', r: '2.2', fill: 'currentColor' }],
    ['line', { x1: '4', y1: '12', x2: '20', y2: '12' }],
    ['circle', { cx: '16', cy: '12', r: '2.2', fill: 'currentColor' }],
    ['line', { x1: '4', y1: '17', x2: '20', y2: '17' }],
    ['circle', { cx: '11', cy: '17', r: '2.2', fill: 'currentColor' }]
  ],
  timer: [
    ['circle', { cx: '12', cy: '13', r: '8' }],
    ['polyline', { points: '12 9 12 13 15 15' }],
    ['line', { x1: '9', y1: '2', x2: '15', y2: '2' }]
  ],
  bookmarks: [
    ['path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]
  ]
};

export function createAppIconSvg(name, size = 20, { strokeWidth = 1.85, className = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);

  const key = ICON_SHAPES[name] ? name : 'home';
  for (const [tag, attrs] of ICON_SHAPES[key]) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
}
