/* =========================================================
   PRÉFÉRENCES AUDIO LÉGÈRES (timbre de lecture des partitions)
   - Séparé de chant-audio-svg.js (~85 Ko) pour ne jamais charger
     le moteur SVG/Web Audio dès le démarrage de l'application.
   ========================================================= */

import { L } from './i18n.js';

export const AUDIO_TIMBRE_KEY = 'mpq_audio_timbre';

export const AUDIO_TIMBRES = [
  { id: 'organ', get label() { return L('Orgue doux', 'Soft organ', 'Órgano suave'); } },
  { id: 'choir', get label() { return L('Chœur sacré', 'Sacred choir', 'Coro sacro'); } },
  { id: 'piano', get label() { return L('Piano feutré', 'Soft piano', 'Piano suave'); } }
];

export function getSavedAudioTimbre() {
  try {
    const v = localStorage.getItem(AUDIO_TIMBRE_KEY);
    if (v === 'organ' || v === 'choir' || v === 'piano') return v;
  } catch { /* ignoré */ }
  return 'organ';
}

export function saveAudioTimbre(timbreId) {
  const clean = (timbreId === 'choir' || timbreId === 'piano') ? timbreId : 'organ';
  try { localStorage.setItem(AUDIO_TIMBRE_KEY, clean); } catch { /* ignoré */ }
  return clean;
}
