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
  } catch (e) { /* ignoré */ }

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
        meta: 'Application My Daily Prayer — Last updated: December 2026',
        sections: [
          {
            h2: '1. Core Principle',
            p: ['My Daily Prayer is a free personal prayer application designed to work offline-first on your device. It contains no advertising, no advertising cookies, and never sells or commercially shares your data.']
          },
          {
            h2: '2. Data Processed and Purposes',
            li: [
              'Local storage (default, without an account): your prayers, intentions, novenas, bookmarks, pinned scores, PDF files, photos, and settings are stored locally on your device (IndexedDB / localStorage).',
              'Optional sync account (email or Google Sign-In): if you create an account, we store your email address, PBKDF2-SHA256 password hash, hashed recovery key, active sessions (valid 180 days), and synced data (text notebook, intentions, novenas, rosary state, preferences). Legal basis: performance of the requested service (GDPR Art. 6.1.b).',
              'Service and update emails: delivery of email verification codes, password resets, and occasional important announcements (with one-click unsubscribe in every email via /api/unsubscribe).',
              'Web Push notifications (optional): if you enable novena reminders, your browser Push endpoint, Web Push encryption keys (RFC 8291), and time zone are stored solely to deliver reminders at your chosen time.',
              'Anonymous visit metrics: upon opening, a POST /api/analytics/visit request counts daily visits without advertising cookies using a non-reversible daily SHA-256 hash (date, hashed IP, User-Agent), automatically purged after 7 days. Legal basis: legitimate technical interest (GDPR Art. 6.1.f).',
              '“Report a bug or suggest an improvement” form: your message, optional contact, and—only if you opt in—basic technical device context are archived for follow-up and sent to the administrator. If you delete your account, past feedback is anonymized.'
            ]
          },
          {
            h2: '3. Google Sign-In and Google Drive (Optional)',
            p: ['If you choose to sign in with Google, only your verified identity token (verified email address) is used to authenticate your account. If you voluntarily enable PDF and photo backup to Google Drive, the app requests exclusively the restricted scope https://www.googleapis.com/auth/drive.appdata.'],
            li: [
              'The app accesses only its own hidden, isolated folder in your Google Drive; it cannot read, edit, or delete any other file in your Drive.',
              'Google Drive access tokens remain strictly on your device, directly between your browser and Google servers.',
              'You can disconnect Google Drive at any time from Settings → My Account or from your Google account permissions.',
              'Use of data received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.'
            ]
          },
          {
            h2: '4. Technical Subprocessors and Backups',
            li: [
              'Cloudflare (Pages, Workers, D1 database, Turnstile anti-spam): hosts the app, API, and synced account data, and protects sensitive forms against automated abuse.',
              'Brevo / Resend (transactional email relay): delivers verification, password reset, and announcement emails.',
              'Encrypted backups (Disaster Recovery): an encrypted (AES-256-GCM) account backup may be created to prevent accidental loss; archives are retained for at most 30 days and then automatically deleted.'
            ]
          },
          {
            h2: '5. Your Rights (GDPR), Export, and Deletion',
            p: [
              'Under the General Data Protection Regulation (GDPR), you have the right to access, rectify, port, object to, and erase your personal data, as well as the right to lodge a complaint with your data protection authority.',
              'At any time, you can export your entire notebook as a .json file from Settings → Backup & Export, or permanently delete your account and all synced data from Settings → My Account (using your password or recovery key).'
            ]
          },
          {
            h2: '6. Contact and Data Controller',
            p: ['For any privacy question or to exercise your rights, write directly from the app via Settings → Suggestions & Bug Report (“Report a bug or suggest an improvement”).']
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
        meta: 'Aplicación Mi Oración Diaria — Última actualización: diciembre de 2026',
        sections: [
          {
            h2: '1. Principio fundamental',
            p: ['Mi Oración Diaria es una aplicación gratuita de oración personal, diseñada para funcionar primero sin conexión en tu dispositivo. No contiene publicidad ni cookies publicitarias, y nunca vende ni comparte comercialmente tus datos.']
          },
          {
            h2: '2. Datos tratados y finalidades',
            li: [
              'Almacenamiento local (por defecto, sin cuenta): tus oraciones, intenciones, novenas, marcadores, partituras fijadas, archivos PDF, fotos y ajustes se guardan localmente en tu dispositivo (IndexedDB / localStorage).',
              'Cuenta opcional de sincronización (correo electrónico o Google Sign-In): si creas una cuenta, guardamos tu correo electrónico, el hash PBKDF2-SHA256 de tu contraseña, tu clave de recuperación cifrada, tus sesiones activas (válidas 180 días) y tus datos sincronizados (cuaderno de texto, intenciones, novenas, estado del rosario, preferencias). Base legal: ejecución del servicio solicitado (art. 6.1.b RGPD).',
              'Correos de servicio y novedades: envío de códigos de verificación, restablecimiento de contraseña y anuncios importantes de la aplicación (con enlace para darse de baja en un clic mediante /api/unsubscribe).',
              'Notificaciones Web Push (opcionales): si activas los recordatorios de novena, el punto de acceso Push del navegador, las claves de cifrado Web Push (RFC 8291) y tu zona horaria se conservan únicamente para enviarte tus recordatorios a la hora elegida.',
              'Medición de audiencia anonimizada: al abrir la aplicación, una solicitud POST /api/analytics/visit contabiliza las visitas diarias sin cookies publicitarias mediante una huella diaria SHA-256 irreversible (fecha, IP cifrada y User-Agent), eliminada automáticamente a los 7 días. Base legal: interés legítimo técnico (art. 6.1.f RGPD).',
              'Formulario «Informar de un error o sugerir una mejora»: el mensaje, el contacto opcional y, solo si marcas la opción, el contexto técnico del dispositivo se archivan para su seguimiento y se transmiten al administrador. Si eliminas tu cuenta, los mensajes anteriores se anonimizan.'
            ]
          },
          {
            h2: '3. Uso de Google Sign-In y Google Drive (opcionales)',
            p: ['Si eliges iniciar sesión con Google, solo se utiliza tu token de identidad verificado (correo electrónico verificado) para autenticar tu cuenta. Si activas voluntariamente la copia de seguridad de tus PDF y fotos en Google Drive, la aplicación solicita exclusivamente el permiso limitado https://www.googleapis.com/auth/drive.appdata.'],
            li: [
              'La aplicación accede únicamente a su propia carpeta oculta y aislada en tu Google Drive; no puede leer, modificar ni eliminar ningún otro archivo de tu Drive.',
              'Los tokens de acceso de Google Drive permanecen estrictamente en tu dispositivo, directamente entre tu navegador y los servidores de Google.',
              'Puedes desconectar Google Drive en cualquier momento desde Ajustes → Mi cuenta o desde los permisos de tu cuenta de Google.',
              'El uso de los datos recibidos de las API de Google cumple con la Política de Datos de Usuario de los Servicios de API de Google, incluidos los requisitos de Uso Limitado.'
            ]
          },
          {
            h2: '4. Subencargados técnicos y copias de seguridad',
            li: [
              'Cloudflare (Pages, Workers, base de datos D1, anti-spam Turnstile): alojamiento de la aplicación, de la API y de los datos de cuentas sincronizadas, y protección contra bots en los formularios sensibles.',
              'Brevo / Resend (envío de correo transaccional): entrega de correos de verificación, restablecimiento y anuncios.',
              'Copias de seguridad cifradas (Recuperación ante desastres): se puede realizar una copia de seguridad cifrada (AES-256-GCM) de las cuentas para evitar pérdidas accidentales; los archivos se conservan como máximo 30 días y luego se eliminan automáticamente.'
            ]
          },
          {
            h2: '5. Tus derechos (RGPD), exportación y eliminación',
            p: [
              'De conformidad con el Reglamento General de Protección de Datos (RGPD), dispones de los derechos de acceso, rectificación, portabilidad, oposición y supresión de tus datos, así como del derecho a presentar una reclamación ante la autoridad de control competente.',
              'En cualquier momento puedes exportar todo tu cuaderno en formato .json desde Ajustes → Copia de seguridad y Exportación, o eliminar definitivamente tu cuenta y todos tus datos sincronizados desde Ajustes → Mi cuenta (con tu contraseña o clave de recuperación).'
            ]
          },
          {
            h2: '6. Contacto y responsable del tratamiento',
            p: ['Para cualquier consulta o ejercicio de tus derechos sobre privacidad, escribe directamente desde la aplicación en Ajustes → Sugerencias e Informar de un error.']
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
