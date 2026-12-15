/* =========================================================
   PRÉFÉRENCES AUDIO LÉGÈRES (timbre de lecture des partitions)
   - Séparé de chant-audio-svg.js (~85 Ko) pour ne jamais charger
     le moteur SVG/Web Audio dès le démarrage de l'application.
   ========================================================= */

export const AUDIO_TIMBRE_KEY = 'mpq_audio_timbre';

export const AUDIO_TIMBRES = [
  { id: 'organ', label: 'Orgue doux' },
  { id: 'choir', label: 'Chœur sacré' },
  { id: 'piano', label: 'Piano feutré' }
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
