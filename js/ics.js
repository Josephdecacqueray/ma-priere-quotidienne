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
  const rawDate = String(novena?.startDate || new Date().toISOString().slice(0, 10));
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate.replace(/-/g, '')
    : new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const [hhStr, mmStr] = String(novena?.reminder?.time || '08:00').split(':');
  const hhNum = Math.max(0, Math.min(23, Number(hhStr) || 8));
  const mmNum = Math.max(0, Math.min(59, Number(mmStr) || 0));
  const hh = pad2(hhNum);
  const mm = pad2(mmNum);

  const startMinutes = hhNum * 60 + mmNum;
  const endMinutes = Math.min(23 * 60 + 55, startMinutes + 10);
  const endHh = pad2(Math.floor(endMinutes / 60));
  const endMm = pad2(endMinutes % 60);

  const totalDays = Math.max(1, Math.min(365, Number(novena?.totalDays) || 9));
  const dtStart = `${startDate}T${hh}${mm}00`;
  const dtEnd = `${startDate}T${endHh}${endMm}00`;
  const dtStamp = formatUtcStamp(new Date());
  const safeId = sanitizeIcsToken(novena?.id, 'novena');
  const uid = `${safeId}-${startDate}@ma-priere-quotidienne`;
  const safeUrl = sanitizeIcsUrl(appUrl);

  const summary = `Prière : ${novena?.title || 'Neuvaine'}`;
  const descParts = [];
  if (prayerTitle) descParts.push(`Prière : ${prayerTitle}`);
  if (novena?.intention) descParts.push(`Intention : ${novena.intention}`);
  if (safeUrl) descParts.push(`Ouvrir l’application : ${safeUrl}`);
  const description = descParts.join('\n') || 'Moment de prière quotidienne.';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ma priere quotidienne//PWA//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `RRULE:FREQ=DAILY;COUNT=${totalDays}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(safeUrl ? [`URL:${safeUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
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
  const safeName = (novena?.title || 'neuvaine')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  a.href = url;
  a.download = `${safeName || 'neuvaine'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function buildReminderMessage(novena, prayerTitle = '', currentDay = 1) {
  const parts = [`Neuvaine « ${novena?.title || 'Neuvaine'} » (Jour ${currentDay}/${novena?.totalDays || 9})`];
  if (prayerTitle) parts.push(`Prière : ${prayerTitle}`);
  if (novena?.intention) parts.push(`Intention : ${novena.intention}`);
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
  const subject = encodeURIComponent(`Rappel prière — ${novena?.title || 'Neuvaine'} (Jour ${currentDay}/${novena?.totalDays || 9})`);
  const body = encodeURIComponent(buildReminderMessage(novena, prayerTitle, currentDay));
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${subject}&body=${body}`;
}
