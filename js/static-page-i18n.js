/* =========================================================
   LOCALISATION DES PAGES STATIQUES (404, PRIVACY, TERMS)
   - Lit localStorage('mpq_lang') sans script inline (CSP script-src 'self')
   - Traduit 100 % du contenu en Français, Anglais (en) et Espagnol (es)
   ========================================================= */
(function () {
  var lang = 'fr';
  try {
    var saved = localStorage.getItem('mpq_lang');
    if (saved === 'en' || saved === 'es') lang = saved;
  } catch (_e) { /* ignoré */ }

  document.documentElement.lang = lang;
  if (lang === 'fr') return;

  var page = document.body && document.body.getAttribute('data-static-page');
  if (!page) return;

  var COPY = {
    '404': {
      en: {
        title: 'Page Not Found — My Daily Prayer',
        h1: 'Page not found (404)',
        p: 'The requested address does not exist or has been moved.',
        cta: 'Back to My Daily Prayer'
      },
      es: {
        title: 'Página no encontrada — Mi Oración Diaria',
        h1: 'Página no encontrada (404)',
        p: 'La dirección solicitada no existe o ha sido movida.',
        cta: 'Volver a Mi Oración Diaria'
      }
    },
    privacy: {
      en: {
        title: 'Privacy Policy — My Daily Prayer',
        back: '← Back to My Daily Prayer',
        h1: 'Privacy Policy',
        meta: 'Application My Daily Prayer (v23) — Last updated: December 2026',
        sections: [
          {
            h2: '1. Core Principle and Special-Category Data (GDPR Art. 9)',
            p: [
              'My Daily Prayer is a free personal prayer application designed to work offline-first on your device. It contains no advertising, no advertising trackers, and never sells or commercially shares your data.',
              'Because the app accompanies your spiritual life and may store personal intentions (religious beliefs or health/family intentions), this data falls under GDPR Article 9. By default without an account, 100% stays strictly on your device. Creating a sync account relies on your explicit consent (GDPR Art. 6.1.a and Art. 9.2.a), revocable at any time by deleting your account.'
            ]
          },
          {
            h2: '2. Data Processed, Purposes, and Legal Bases',
            li: [
              'Local storage (default, without an account): your prayers, intentions, novenas, bookmarks, pinned scores, PDF files, photos, and settings are stored locally on your device (IndexedDB / localStorage).',
              'Optional sync account (verified email or Google Sign-In): email address, Google sub identifier (if used), PBKDF2-SHA256 password hash (with optional HMAC server pepper), hashed recovery key, active sessions (HttpOnly secure cookie + device label, 30-day inactivity / 60-day hard limit), and synced text data. Cloud sync and Push require a verified email address. Legal basis: service performance (Art. 6.1.b) and explicit consent (Art. 9.2.a).',
              'Transactional emails and optional updates (explicit opt-in): verification codes (valid 1 hour) and password reset codes (valid 15 min) secure your account. News/update emails are sent ONLY if you explicitly check the optional opt-in box at sign-up (timestamped consent, 1-click unsubscribe via /api/unsubscribe with token rotation).',
              'Web Push notifications (optional): browser Push endpoint, RFC 8291 encryption keys, and time zone. To protect your privacy, lock-screen notifications use strictly generic text (“Day X/Y — Your prayer time awaits”) and never send personal intention details through Apple, Google, or Mozilla.',
              'Cookieless technical visit metrics: POST /api/analytics/visit counts daily visits via an ephemeral daily HMAC hash purged at UTC midnight (no multi-day tracking or cookies). Only anonymous daily aggregate counters are retained (Art. 6.1.f).',
              'Anti-abuse rate limiting: a salted SHA-256 hash of your IP address is temporarily stored (15 min to 24 h) to prevent brute-force attacks and spam (Art. 6.1.f).',
              '“Report a bug or suggest an improvement” form: message, optional contact (email/phone), and opt-in device context. Upon account deletion, your account link and reply contact are erased.'
            ]
          },
          {
            h2: '3. Retention Periods by Category',
            li: [
              'Account and synced data: kept while active; erased immediately on account deletion (unverified accounts are automatically purged after 7 days).',
              'Deleted notebook items: personal fields (title, text, intention, file name) are erased immediately; only the content-free ID is kept to prevent resurrection from older devices.',
              'Active sessions: 30 days inactivity / 60 days hard maximum; rotated token hashes kept 7 days for replay-attack detection.',
              'Feedback / bug reports: automatically purged after 12 months.',
              'Daily visitor hashes: purged every night at UTC midnight; anonymous daily counters kept for service statistics.',
              'Rate-limit hashed IPs: expired and purged automatically between 15 minutes and 24 hours.',
              'Encrypted backups (Disaster Recovery): retained at most 30 days and deleted automatically; a minimal tombstone registry of deleted account IDs ensures deleted accounts are never resurrected during a restore.'
            ]
          },
          {
            h2: '4. Google Sign-In and Google Drive (Optional)',
            p: ['If you sign in with Google, only your Google sub identifier and verified email are used. If you enable PDF/photo backup to Google Drive, the app requests exclusively https://www.googleapis.com/auth/drive.appdata.'],
            li: [
              'The app accesses only its own hidden, isolated folder in your Google Drive.',
              'Google Drive access tokens remain strictly in memory on your device.',
              'Deleting your My Daily Prayer account does not automatically delete files already copied to your personal Google Drive; you can manage or revoke access anytime in your Google account settings.',
              'Use of data received from Google APIs adheres to the Google API Services User Data Policy, including Limited Use requirements.'
            ]
          },
          {
            h2: '5. Subprocessors and Non-EU Transfers',
            li: [
              'Cloudflare (Pages, Workers, D1 database, Turnstile): hosts the app, API, synced accounts, and bot protection.',
              'Brevo / Resend: transactional and opt-in email delivery.',
              'GitHub (Actions & encrypted artifacts): public source hosting and automated daily AES-256-GCM backups (max 30-day retention).',
              'Google LLC (optional): Google Sign-In and Drive appDataFolder.',
              'Apple (APNs), Google (FCM), Mozilla (Autopush) (optional): end-to-end encrypted (RFC 8291) generic Web Push delivery.'
            ],
            p: ['Some providers operate global infrastructure that may involve transfers outside the EU, safeguarded by the EU–US Data Privacy Framework and/or European Commission Standard Contractual Clauses (SCCs).']
          },
          {
            h2: '6. Your Rights (GDPR), Export, and Deletion',
            p: [
              'Under the GDPR, you have the right to access, rectify, port, withdraw consent, object, and erase your personal data, and to file a complaint with your supervisory authority (CNIL in France).',
              'You can export your notebook as .json from Settings → Backup & Export or permanently delete your account from Settings → My Account at any time.'
            ]
          },
          {
            h2: '7. Data Controller and Direct Contact',
            p: ['Data Controller: Publisher of My Daily Prayer (non-profit personal project, France). Contact us directly via Settings → Suggestions & Bug Report or via the publisher email shown on official service communications (noreply@ma-priere-quotidienne.app).']
          }
        ],
        footerBrand: 'My Daily Prayer',
        footerHome: 'Home',
        footerOther: 'Terms of Use'
      },
      es: {
        title: 'Política de privacidad — Mi Oración Diaria',
        back: '← Volver a Mi Oración Diaria',
        h1: 'Política de privacidad',
        meta: 'Aplicación Mi Oración Diaria (v23) — Última actualización: diciembre de 2026',
        sections: [
          {
            h2: '1. Principio fundamental y datos sensibles (art. 9 RGPD)',
            p: [
              'Mi Oración Diaria es una aplicación gratuita de oración personal diseñada para funcionar primero sin conexión en tu dispositivo. No contiene publicidad ni rastreadores publicitarios y nunca vende ni comparte comercialmente tus datos.',
              'Dado que la aplicación acompaña tu vida espiritual y puede contener intenciones personales (convicciones religiosas o intenciones de salud/familia), estos datos entran en el artículo 9 del RGPD. Sin cuenta, el 100 % permanece en tu dispositivo. Crear una cuenta de sincronización se basa en tu consentimiento explícito (art. 6.1.a y art. 9.2.a RGPD), revocable en cualquier momento eliminando tu cuenta.'
            ]
          },
          {
            h2: '2. Datos tratados, finalidades y bases legales',
            li: [
              'Almacenamiento local (sin cuenta): tus oraciones, intenciones, novenas, marcadores, partituras, PDF, fotos y ajustes se guardan localmente en tu dispositivo (IndexedDB / localStorage).',
              'Cuenta opcional de sincronización (correo verificado o Google Sign-In): correo electrónico, identificador Google sub, hash PBKDF2-SHA256 de contraseña, clave de recuperación cifrada, sesiones activas (cookie HttpOnly segura + etiqueta del dispositivo, 30 días de inactividad / 60 días máximo absoluto) y datos de texto sincronizados. Base legal: art. 6.1.b y consentimiento explícito art. 9.2.a.',
              'Correos transaccionales y novedades (opt-in explícito): códigos de verificación (1 h) y restablecimiento (15 min). Los correos de novedades solo se envían si marcas voluntariamente la casilla opcional al registrarte (baja en 1 clic mediante /api/unsubscribe con rotación de token).',
              'Notificaciones Web Push (opcionales): endpoint Push, claves RFC 8291 y zona horaria. El texto en pantalla bloqueada es estrictamente genérico («Día X/Y — Tu momento de oración te espera») y nunca transmite tus intenciones personales a Apple, Google o Mozilla.',
              'Métricas técnicas sin cookies: POST /api/analytics/visit contabiliza visitas diarias mediante un HMAC diario efímero eliminado a medianoche UTC (sin seguimiento multidia ni cookies). Base legal: interés legítimo técnico (art. 6.1.f).',
              'Seguridad anti-abuso: una huella SHA-256 con sal de tu IP se guarda temporalmente (15 min a 24 h) contra fuerza bruta y spam.',
              'Formulario «Informar de un error o sugerir una mejora»: mensaje, contacto opcional y contexto técnico opcional. Al eliminar tu cuenta se borran el vínculo y el contacto.'
            ]
          },
          {
            h2: '3. Plazos de conservación por categoría',
            li: [
              'Datos de cuenta y texto sincronizado: mientras la cuenta esté activa; borrado inmediato al eliminar la cuenta (las cuentas no verificadas se purgan a los 7 días).',
              'Elementos eliminados: contenido personal borrado de inmediato; solo se conserva el ID técnico sin contenido para evitar resurrecciones.',
              'Sesiones activas: 30 días de inactividad / 60 días máximo absoluto; huellas rotadas conservadas 7 días contra robo de sesión.',
              'Mensajes de contacto/errores: purgados automáticamente a los 12 meses.',
              'Huellas de visitas diarias: purgadas cada noche a medianoche UTC.',
              'Contadores anti-abuso (IP cifrada): purgados automáticamente entre 15 minutos y 24 horas.',
              'Copias de seguridad cifradas: máximo 30 días; un registro mínimo de IDs de cuentas eliminadas impide resucitar una cuenta borrada.'
            ]
          },
          {
            h2: '4. Google Sign-In y Google Drive (opcionales)',
            p: ['Si usas Google Sign-In, solo se usan tu identificador sub y correo verificado. Para respaldar PDF y fotos en Google Drive solo se solicita https://www.googleapis.com/auth/drive.appdata.'],
            li: [
              'La aplicación accede únicamente a su propia carpeta oculta y aislada en Google Drive.',
              'Los tokens de Google Drive permanecen en memoria en tu dispositivo.',
              'Eliminar tu cuenta no borra automáticamente los archivos ya guardados en tu Google Drive personal; puedes revocarlos desde tu cuenta Google.',
              'El uso de datos de las API de Google cumple con la Política de Datos de Usuario de Google, incluidos los requisitos de Uso Limitado.'
            ]
          },
          {
            h2: '5. Subencargados técnicos y transferencias fuera de la UE',
            li: [
              'Cloudflare (Pages, Workers, D1, Turnstile): alojamiento, API y protección antispam.',
              'Brevo / Resend: envío de correos transaccionales y novedades (opt-in).',
              'GitHub (Actions y artefactos cifrados): código fuente y copias diarias cifradas AES-256-GCM (máx. 30 días).',
              'Google LLC (opcional): Google Sign-In y Drive appDataFolder.',
              'Apple (APNs), Google (FCM), Mozilla (Autopush) (opcional): envío cifrado (RFC 8291) de notificaciones Push genéricas.'
            ],
            p: ['Algunos proveedores operan infraestructura global que puede implicar transferencias fuera de la UE, amparadas por el Marco de Privacidad de Datos UE-EE. UU. y/o las Cláusulas Contractuales Tipo de la Comisión Europea.']
          },
          {
            h2: '6. Tus derechos (RGPD), exportación y eliminación',
            p: [
              'Según el RGPD dispones de derechos de acceso, rectificación, portabilidad, retirada del consentimiento, oposición y supresión, así como reclamación ante la autoridad de control.',
              'Puedes exportar tu cuaderno (.json) en Ajustes → Copia de seguridad o eliminar tu cuenta en Ajustes → Mi cuenta.'
            ]
          },
          {
            h2: '7. Responsable del tratamiento y contacto directo',
            p: ['Responsable: Editor de Mi Oración Diaria (proyecto personal sin ánimo de lucro, Francia). Contacto directo en Ajustes → Sugerencias e Informar de un error o en el correo oficial del servicio (noreply@ma-priere-quotidienne.app).']
          }
        ],
        footerBrand: 'Mi Oración Diaria',
        footerHome: 'Inicio',
        footerOther: 'Condiciones de uso'
      }
    },
    terms: {
      en: {
        title: 'Terms of Use — My Daily Prayer',
        back: '← Back to My Daily Prayer',
        h1: 'Terms of Use',
        meta: 'Application My Daily Prayer — Last updated: December 2026',
        sections: [
          {
            h2: '1. Purpose',
            p: ['My Daily Prayer is a free, ad-free Progressive Web App (PWA) for personal devotional use, designed to accompany daily prayer: personal prayer notebook, Daily Readings (1962 Roman Missal and Ordinary Form), 1962 Roman Breviary, Rosary, Novenas with reminders, Intentions, Prayer Treasury, Sacred Chants (Gregorian and Polyphony), and Catholic Library (Holy Bible, Summa Theologiae, Catechism of the Catholic Church, Imitation of Christ, and Prayer Guides).']
          },
          {
            h2: '2. Personal Use and User Content',
            li: [
              'You retain full ownership of all notes, intentions, prayers, bookmarks, PDF files, and images you save in the application.',
              'You are responsible for keeping your credentials and recovery key confidential if you enable cloud account sync.',
              'Online text sync is capped at 2 MB per account (PDF documents and large photos remain local or may be backed up to your personal Google Drive). We encourage you to periodically export your notebook as .json from Settings → Backup & Export.'
            ]
          },
          {
            h2: '3. Sources, Intellectual Property, and Liturgical Use',
            li: [
              'Biblical texts (Douay-Rheims 1899, Canon Crampon 1923, Biblia Libre, and Clementine Vulgate), the Summa Theologiae (English Dominican Fathers 1920, Drioux, Spanish digital edition), and The Imitation of Christ (Benham, Lamennais, Fray Luis de Granada) are in the public domain.',
              'Bilingual texts of the 1962 Roman Missal and 1962 Roman Breviary come from open sources (Divinum Officium / Missale Meum, MIT license).',
              'Gregorian chant scores (GABC) come from GregoBase (CC0-1.0 / Liber Usualis 1961), and sacred polyphony comes from open public-domain / compatible free-license collections (CPDL, JRP, CRIM, DCML, PDMX).',
              'The text of the Catechism of the Catholic Church remains the property of Libreria Editrice Vaticana and is provided for non-commercial personal spiritual consultation.',
              'This application is an aid to personal prayer and does not replace official liturgical books approved for public celebration.'
            ]
          },
          {
            h2: '4. Service Availability',
            p: ['The application is provided free of charge “as is”, with offline-first operation. While great care is taken to ensure the reliability of texts and synchronization, uninterrupted availability of third-party services cannot be guaranteed.']
          },
          {
            h2: '5. Privacy',
            p: ['The processing of your personal data is detailed in our Privacy Policy.']
          }
        ],
        footerBrand: 'My Daily Prayer',
        footerHome: 'Home',
        footerOther: 'Privacy Policy'
      },
      es: {
        title: 'Condiciones de uso — Mi Oración Diaria',
        back: '← Volver a Mi Oración Diaria',
        h1: 'Condiciones de uso',
        meta: 'Aplicación Mi Oración Diaria — Última actualización: diciembre de 2026',
        sections: [
          {
            h2: '1. Objeto',
            p: ['Mi Oración Diaria es una aplicación web progresiva (PWA) gratuita, sin publicidad y de uso personal, destinada a acompañar la vida de oración: cuaderno personal, Lecturas del día (Misal romano de 1962 y Forma ordinaria), Breviario romano de 1962, Rosario, Novenas con recordatorios, Intenciones, Tesoro de oraciones, Cantos sagrados (Gregoriano y Polifonía) y Biblioteca católica (Santa Biblia, Suma Teológica, Catecismo de la Iglesia Católica, Imitación de Cristo y Guías de oración).']
          },
          {
            h2: '2. Uso personal y contenidos del usuario',
            li: [
              'Conservas la plena propiedad de todas las notas, intenciones, oraciones, marcadores, archivos PDF e imágenes que guardes en la aplicación.',
              'Eres responsable de la confidencialidad de tus credenciales y de tu clave de recuperación si activas la sincronización de cuenta.',
              'La sincronización de texto en línea tiene un límite de 2 MB por cuenta (los documentos PDF y las fotos permanecen locales o pueden respaldarse en tu Google Drive personal). Te recomendamos exportar periódicamente tu cuaderno en formato .json desde Ajustes → Copia de seguridad y Exportación.'
            ]
          },
          {
            h2: '3. Fuentes, propiedad intelectual y uso litúrgico',
            li: [
              'Los textos bíblicos (Biblia Libre 73 libros, Douay-Rheims 1899, Crampon 1923 y Vulgata Clementina), la Suma Teológica y La Imitación de Cristo (Fray Luis de Granada, Benham, Lamennais) pertenecen al dominio público.',
              'Los textos bilingües del Misal romano de 1962 y del Breviario romano de 1962 proceden de fuentes libres (Divinum Officium / Missale Meum, licencia MIT).',
              'Las partituras gregorianas (GABC) proceden de GregoBase (CC0-1.0 / Liber Usualis 1961) y la polifonía sagrada de colecciones abiertas de dominio público / licencias libres compatibles (CPDL, JRP, CRIM, DCML, PDMX).',
              'El texto del Catecismo de la Iglesia Católica sigue siendo propiedad de la Libreria Editrice Vaticana y se ofrece únicamente para consulta espiritual personal sin fines comerciales.',
              'Esta aplicación constituye una ayuda para la oración personal y no sustituye a los libros litúrgicos oficiales aprobados para la celebración pública.'
            ]
          },
          {
            h2: '4. Disponibilidad del servicio',
            p: ['La aplicación se ofrece gratuitamente tal cual, con funcionamiento prioritario sin conexión. Aunque se pone el máximo cuidado en la fiabilidad de los textos y la sincronización, no puede garantizarse la disponibilidad ininterrumpida de servicios de terceros.']
          },
          {
            h2: '5. Privacidad',
            p: ['El tratamiento de tus datos personales se detalla en nuestra Política de privacidad.']
          }
        ],
        footerBrand: 'Mi Oración Diaria',
        footerHome: 'Inicio',
        footerOther: 'Política de privacidad'
      }
    }
  };

  var pack = COPY[page] && COPY[page][lang];
  if (!pack) return;
  document.title = pack.title;

  if (page === '404') {
    var h1 = document.querySelector('main h1');
    var p = document.querySelector('main p');
    var a = document.querySelector('main a');
    if (h1) h1.textContent = pack.h1;
    if (p) p.textContent = pack.p;
    if (a) a.textContent = pack.cta;
    return;
  }

  var main = document.querySelector('main');
  if (!main) return;
  var backHref = './';
  var otherHref = page === 'privacy' ? './terms.html' : './privacy.html';

  main.textContent = '';
  var back = document.createElement('a');
  back.className = 'back-link';
  back.href = backHref;
  back.textContent = pack.back;
  main.appendChild(back);

  var titleEl = document.createElement('h1');
  titleEl.textContent = pack.h1;
  main.appendChild(titleEl);

  var metaEl = document.createElement('p');
  metaEl.className = 'meta';
  metaEl.textContent = pack.meta;
  main.appendChild(metaEl);

  pack.sections.forEach(function (sec) {
    var h2 = document.createElement('h2');
    h2.textContent = sec.h2;
    main.appendChild(h2);
    if (sec.p) {
      sec.p.forEach(function (txt) {
        var pe = document.createElement('p');
        pe.textContent = txt;
        main.appendChild(pe);
      });
    }
    if (sec.li) {
      var ul = document.createElement('ul');
      sec.li.forEach(function (txt) {
        var li = document.createElement('li');
        li.textContent = txt;
        ul.appendChild(li);
      });
      main.appendChild(ul);
    }
  });

  var footer = document.createElement('footer');
  var s1 = document.createElement('span');
  s1.textContent = pack.footerBrand;
  var s2 = document.createElement('span');
  var homeA = document.createElement('a');
  homeA.href = backHref;
  homeA.textContent = pack.footerHome;
  var otherA = document.createElement('a');
  otherA.href = otherHref;
  otherA.textContent = pack.footerOther;
  s2.appendChild(homeA);
  s2.appendChild(document.createTextNode(' · '));
  s2.appendChild(otherA);
  footer.appendChild(s1);
  footer.appendChild(s2);
  main.appendChild(footer);
})();
