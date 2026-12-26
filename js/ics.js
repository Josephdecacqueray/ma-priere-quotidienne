import { L, t, getLanguage } from './i18n.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function escapeIcsText(str) {
  return String(str ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function sanitizeIcsToken(str, fallback = 'novena') {
  const clean = String(str ?? '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 64);
  return clean || fallback;
}

function sanitizeIcsUrl(rawUrl) {
  const trimmed = String(rawUrl ?? '').replace(/[\r\n\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    parsed.hash = '';
    parsed.search = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Pliage RFC 5545 à 75 octets UTF-8 maximum par ligne sans couper un caractère multi-octets.
 */
function foldIcsLine(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const parts = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      parts.push(current);
      current = ch;
      currentBytes = chBytes;
      maxBytes = 74; // Lignes suivantes préfixées d'un espace ASCII (1 octet)
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join('\r\n ');
}

function formatUtcStamp(date) {
  return (
    date.getUTCFullYear() +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    'T' +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    'Z'
  );
}

/**
 * Génère un fichier calendrier .ics RFC 5545 avec récurrence quotidienne sur N jours
 * et alarme VALARM pour notification native hors-ligne.
 */
export function generateNovenaIcs(novena, prayerTitle = '', appUrl = '') {
  const nowLocal = new Date();
  const localToday = `${nowLocal.getFullYear()}-${pad2(nowLocal.getMonth() + 1)}-${pad2(nowLocal.getDate())}`;
  const rawDate = String(novena?.startDate || localToday);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate.replace(/-/g, '')
    : localToday.replace(/-/g, '');

  const [hhStr, mmStr] = String(novena?.reminder?.time || '08:00').split(':');
  const hhParsed = /^\d{1,2}$/.test(String(hhStr ?? '').trim()) ? Number(hhStr) : 8;
  const mmParsed = /^\d{1,2}$/.test(String(mmStr ?? '').trim()) ? Number(mmStr) : 0;
  const hhNum = Math.max(0, Math.min(23, hhParsed));
  const mmNum = Math.max(0, Math.min(59, mmParsed));
  const hh = pad2(hhNum);
  const mm = pad2(mmNum);

  const totalDays = Math.max(1, Math.min(365, Number(novena?.totalDays) || 9));
  const dtStart = `${startDate}T${hh}${mm}00`;
  const dtStamp = formatUtcStamp(new Date());
  const safeId = sanitizeIcsToken(novena?.id, 'novena');
  const uid = `${safeId}-${startDate}@ma-priere-quotidienne`;
  const safeUrl = sanitizeIcsUrl(appUrl);

  const defaultNovena = L('Neuvaine', 'Novena', 'Novena');
  const novenaTitle = novena?.title || defaultNovena;
  const summary = L(
    `Prière : ${novenaTitle}`,
    `Prayer: ${novenaTitle}`,
    `Oración: ${novenaTitle}`
  );
  const descParts = [];
  if (prayerTitle) {
    descParts.push(L(`Prière : ${prayerTitle}`, `Prayer: ${prayerTitle}`, `Oración: ${prayerTitle}`));
  }
  if (novena?.intention) {
    descParts.push(L(`Intention : ${novena.intention}`, `Intention: ${novena.intention}`, `Intención: ${novena.intention}`));
  }
  if (safeUrl) {
    descParts.push(L(`Ouvrir l’application : ${safeUrl}`, `Open the app: ${safeUrl}`, `Abrir la aplicación: ${safeUrl}`));
  }
  const description = descParts.join('\n') || L('Moment de prière quotidienne.', 'Daily prayer moment.', 'Momento de oración diaria.');
  const alarmDesc = `${summary} — ${L(
    `Rappel quotidien — ${t('app.title')}`,
    `Daily reminder — ${t('app.title')}`,
    `Recordatorio diario — ${t('app.title')}`
  )}`;
  const prodLang = getLanguage().toUpperCase();

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Ma priere quotidienne//PWA//${prodLang}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    'DURATION:PT10M',
    `RRULE:FREQ=DAILY;COUNT=${totalDays}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(safeUrl ? [`URL:${safeUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(alarmDesc)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].map(foldIcsLine);

  return `${lines.join('\r\n')}\r\n`;
}

export function downloadNovenaIcs(novena, prayerTitle = '', appUrl = '') {
  const icsContent = generateNovenaIcs(novena, prayerTitle, appUrl);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const defaultSlug = L('neuvaine', 'novena', 'novena');
  const safeName = (novena?.title || defaultSlug)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  a.href = url;
  a.download = `${safeName || defaultSlug}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function buildReminderMessage(novena, prayerTitle = '', currentDay = 1) {
  const defaultNovena = L('Neuvaine', 'Novena', 'Novena');
  const novenaTitle = novena?.title || defaultNovena;
  const totalDays = novena?.totalDays || 9;
  const parts = [
    L(
      `Neuvaine « ${novenaTitle} » (Jour ${currentDay}/${totalDays})`,
      `Novena “${novenaTitle}” (Day ${currentDay}/${totalDays})`,
      `Novena «${novenaTitle}» (Día ${currentDay}/${totalDays})`
    )
  ];
  if (prayerTitle) {
    parts.push(L(`Prière : ${prayerTitle}`, `Prayer: ${prayerTitle}`, `Oración: ${prayerTitle}`));
  }
  if (novena?.intention) {
    parts.push(L(`Intention : ${novena.intention}`, `Intention: ${novena.intention}`, `Intención: ${novena.intention}`));
  }
  return parts.join(' — ');
}

function isAppleTouchPlatform() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function buildSmsLink(phone, novena, prayerTitle = '', currentDay = 1) {
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
  const body = encodeURIComponent(buildReminderMessage(novena, prayerTitle, currentDay));
  // RFC 5724 standard (?body=) pour Android/universel ; &body= sur iOS Safari
  const sep = isAppleTouchPlatform() ? '&' : '?';
  return cleanPhone ? `sms:${cleanPhone}${sep}body=${body}` : `sms:${sep}body=${body}`;
}

export function buildMailtoLink(email, novena, prayerTitle = '', currentDay = 1) {
  const cleanEmail = String(email || '').replace(/[\r\n]/g, '').trim();
  const defaultNovena = L('Neuvaine', 'Novena', 'Novena');
  const novenaTitle = novena?.title || defaultNovena;
  const totalDays = novena?.totalDays || 9;
  const subject = encodeURIComponent(L(
    `Rappel prière — ${novenaTitle} (Jour ${currentDay}/${totalDays})`,
    `Prayer reminder — ${novenaTitle} (Day ${currentDay}/${totalDays})`,
    `Recordatorio de oración — ${novenaTitle} (Día ${currentDay}/${totalDays})`
  ));
  const body = encodeURIComponent(buildReminderMessage(novena, prayerTitle, currentDay));
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${subject}&body=${body}`;
}
