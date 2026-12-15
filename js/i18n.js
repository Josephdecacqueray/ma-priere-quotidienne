/* =========================================================
   INTERNATIONALISATION COMPLÈTE FR / EN / ES (100 % HORS LIGNE)
   - Langues supportées : Français (fr), English (en), Español (es)
   - Persistance locale (mpq_lang) + synchro cloud (settings.lang)
   - Traduction instantanée sans rechargement de toute l'interface
   ========================================================= */

export const LANG_STORAGE_KEY = 'mpq_lang';
export const SUPPORTED_LANGS = [
  { code: 'fr', label: 'Français', native: 'Français', locale: 'fr-FR' },
  { code: 'en', label: 'Anglais', native: 'English', locale: 'en-US' },
  { code: 'es', label: 'Espagnol', native: 'Español', locale: 'es-ES' }
];

const DICT = {
  fr: {
    'app.title': 'Ma prière quotidienne',
    'common.ok': 'OK',
    'common.close': 'Fermer',
    'common.cancel': 'Annuler',
    'common.save': 'Enregistrer',
    'common.add': 'Ajouter',
    'common.back': 'Retour',
    'common.home': 'Accueil',
    'common.search': 'Rechercher',
    'common.settings': 'Paramètres',
    'common.account': 'Mon compte',
    'common.share': 'Partager',
    'common.delete': 'Supprimer',
    'common.edit': 'Modifier',
    'common.yes': 'Oui',
    'common.no': 'Non',
    'common.enabled': 'Activé',
    'common.disabled': 'Désactivé',
    'common.never': 'jamais',
    'common.today': 'Aujourd’hui',
    'common.screenOn': 'Écran allumé',
    'common.screenShort': 'Écran',

    'nav.home': 'Accueil',
    'nav.carnet': 'Carnet',
    'nav.rosary': 'Chapelet',
    'nav.novenas': 'Neuvaines',
    'nav.missal': 'Lectures du jour',
    'nav.breviary': 'Bréviaire',
    'nav.intentions': 'Mes intentions',
    'nav.library': 'Bibliothèque',
    'nav.chants': 'Chants sacrés',
    'nav.addLabel': 'Ajouter au carnet',

    'home.searchPlaceholder': 'Rechercher dans toute l’application…',
    'home.customizeBtn': 'Personnaliser l’accueil et la barre du bas',
    'home.welcomeTitle': 'Votre carnet est prêt',
    'home.welcomeSub': 'Cet espace démarre entièrement vierge pour accueillir vos prières (notes, PDF, photos), vos intentions et vos neuvaines.',
    'home.welcomeAdd': '+ Ajouter ma première prière',
    'home.welcomeClassics': 'Explorer le Recueil de prières (235)',
    'home.installApp': 'Installer l’application',
    'home.feedbackBtn': 'Signaler un bug ou suggérer une amélioration',
    'home.shareApp': 'Partager l’application',
    'home.saintOfDay': 'Saint du jour',
    'home.ordinaryTime': 'Temps ordinaire',
    'home.missal1962': 'Missel 1962',

    'carnet.filters': 'Filtres',
    'carnet.exportShare': 'Exporter / Partager',
    'carnet.all': 'Toutes',
    'carnet.pinned': 'Épinglées',
    'carnet.notes': 'Notes',
    'carnet.pdf': 'PDF',
    'carnet.photos': 'Photos',
    'carnet.emptyTitle': 'Aucune prière trouvée',
    'carnet.emptySub': 'Touchez le bouton + en bas à droite pour rédiger une prière, importer un PDF ou prendre une photo.',
    'carnet.recueilTitle': 'Recueil de prières',
    'carnet.recueilSub': '235 prières de saints et de la Tradition',

    'add.title': 'Ajouter au carnet',
    'add.newPrayer': 'Nouvelle prière (note)',
    'add.recueil': 'Recueil de prières (235 prières de saints)',
    'add.pdf': 'Importer un PDF',
    'add.photo': 'Photo / Scan d’une prière',
    'add.novena': 'Nouvelle neuvaine',
    'add.intention': 'Ajouter une intention',

    'intentions.title': 'Mes intentions',
    'intentions.novenasTitle': 'Intentions des neuvaines',
    'rosary.title': 'Mystères du chapelet',
    'rosary.prayers': 'Prières du chapelet',
    'library.title': 'Bibliothèque catholique',
    'chants.title': 'Chants sacrés',
    'chants.gregorian': 'Grégorien 1962',
    'chants.polyphony': 'Polyphonie sacrée (SATB)',
    'chants.tutti': 'Tutti',
    'chants.solo': 'Solo',
    'chants.myVoice': 'Ma voix +',
    'chants.tempo': 'Tempo',
    'chants.originalTempo': 'Origine',
    'chants.shareScore': 'Partager',
    'chants.voiceVolume': 'Volume des voix',
    'chants.myRepertoire': 'Mon répertoire actuel',
    'chants.myRepertoireEmpty': 'Épinglez vos polyphonies ou chants grégoriens en cours de répétition pour les retrouver ici en un geste.',
    'chants.pin': 'Épingler',
    'chants.pinned': 'Épinglé',
    'chants.unpin': 'Retirer du répertoire',
    'chants.groupByCollections': 'Collections',
    'chants.groupByComposers': 'Compositeurs',
    'chants.groupBySeasons': 'Temps liturgique',
    'chants.groupByCycles': 'Messes & Cycles',
    'chants.followPlayback': 'Suivre la lecture',

    'settings.title': 'Paramètres',
    'settings.backToRoot': 'Paramètres',
    'settings.accountLocal': 'Compte local',
    'settings.accountSynced': 'Synchronisé ✓',
    'settings.accountOffline': 'Hors ligne',
    'settings.accountSubLocal': 'Connexion, création de compte & synchronisation cloud',
    'settings.accountSubSigned': 'Compte connecté · Synchronisation & appareils',
    'settings.groupLiturgy': 'Liturgie & Prière',
    'settings.groupAppearance': 'Langue & Affichage',
    'settings.groupAudio': 'Audio & Partitions',
    'settings.groupData': 'Sauvegarde & Hors connexion',
    'settings.groupMore': 'Nouveautés, Contact & À propos',
    'settings.rowLiturgy': 'Missel & Liturgie',
    'settings.rowReminders': 'Rappels de neuvaines',
    'settings.rowLanguage': 'Langue',
    'settings.rowAppearance': 'Affichage & Lecture',
    'settings.rowNavigation': 'Accueil & Barre du bas',
    'settings.rowModules': 'Bibliothèques & Sections',
    'settings.rowAudio': 'Audio & Chants sacrés',
    'settings.rowBackup': 'Sauvegarde & Export',
    'settings.rowOffline': 'Mode hors connexion',
    'settings.rowWhatsNew': 'Nouveautés',
    'settings.rowFeedback': 'Suggestions & Signaler un bug',
    'settings.rowHelp': 'Installer, Partager & Visite guidée',
    'settings.rowAbout': 'Confidentialité & À propos',
    'settings.rowAdmin': 'Espace Administrateur',
    'settings.themeAuto': 'Automatique',
    'settings.themeLight': 'Clair',
    'settings.themeDark': 'Sombre',
    'settings.fontSize': 'Taille du texte',
    'settings.keepAwake': 'Empêcher l’écran de s’éteindre pendant mes prières et lectures',
    'settings.riteChooseHelp': 'Choisissez votre calendrier pour le saint du jour, la Messe et les Offices (fonctionne sans connexion).',
    'settings.missalLangLabel': 'Langue des Lectures du jour',
    'settings.missalLangFr': 'Français',
    'settings.missalLangBi': 'Bilingue',
    'settings.missalLangLa': 'Latin',
    'settings.breviaryTu': 'Tutoyer Dieu dans les Offices des Heures uniquement',
    'settings.audioTimbreTitle': 'Instrument des partitions',
    'settings.audioTimbreHelp': 'Choisissez un timbre chaleureux et propre pour la lecture des chants grégoriens et polyphonies.',
    'settings.timbreOrgan': 'Orgue doux',
    'settings.timbreChoir': 'Chœur sacré',
    'settings.timbrePiano': 'Piano feutré',
    'settings.backupExport': 'Enregistrer une copie de secours (.json)',
    'settings.backupImport': 'Restaurer une copie de secours',
    'settings.replayTour': 'Revoir la visite guidée & choix du Missel',
    'settings.langSaved': 'Langue réglée sur Français ✓',

    'account.sheetTitle': 'Compte & Synchronisation',
    'account.freeTitle': 'Mon compte gratuit',
    'account.freeDesc': 'Connectez-vous ou créez un compte avec n’importe quelle adresse e-mail (Gmail, iCloud, Outlook, etc.) pour retrouver vos prières, neuvaines et intentions sur tous vos appareils sans jamais rien perdre.',
    'account.pwaNote': 'Session persistante 180 jours · chiffrée · 100 % utilisable hors ligne.',
    'account.tabLogin': 'Connexion',
    'account.tabRegister': 'Créer un compte',
    'account.emailLabel': 'Adresse e-mail',
    'account.passwordLabel': 'Mot de passe',
    'account.passwordNewLabel': 'Nouveau mot de passe (10 caractères min.)',
    'account.loginBtn': 'Se connecter',
    'account.registerBtn': 'Créer mon compte gratuit',
    'account.googleBtn': 'Continuer avec Google',
    'account.forgotLink': 'Mot de passe oublié ?',
    'account.backLogin': '← Retour à la connexion',
    'account.verifyTitle': 'Confirmez votre adresse e-mail',
    'account.verifyDesc': 'Saisissez le code à 6 chiffres envoyé à votre adresse e-mail pour sécuriser définitivement votre compte.',
    'account.verifyBtn': 'Confirmer mon e-mail',
    'account.resendBtn': 'Renvoyer le code',
    'account.syncNow': 'Synchroniser maintenant',
    'account.logout': 'Se déconnecter',

    'feedback.title': 'Suggestions & Signaler un bug',
    'feedback.intro': 'Un bug repéré, un reproche constructif ou une idée d’amélioration ? Votre message arrive directement dans la boîte de réception du créateur.',
    'feedback.category': 'Catégorie',
    'feedback.catBug': 'Signaler un bug',
    'feedback.catSuggestion': 'Suggérer une amélioration',
    'feedback.catOther': 'Remarque / Reproche',
    'feedback.message': 'Votre message',
    'feedback.messagePlaceholder': 'Décrivez le problème rencontré, votre reproche ou votre idée…',
    'feedback.contact': 'Adresse e-mail pour vous répondre (optionnel)',
    'feedback.contactPlaceholder': 'votre@email.fr (facultatif)',
    'feedback.includeCtx': 'Inclure le contexte technique (version, écran, navigateur — aucune prière n’est envoyée)',
    'feedback.submit': 'Envoyer le message',

    'whatsnew.title': 'Nouveautés',
    'whatsnew.empty': 'Aucune annonce publiée pour le moment.',
    'whatsnew.gotIt': 'J’ai compris',

    'bookmarks.title': 'Marque-pages'
  },

  en: {
    'app.title': 'Ma prière quotidienne',
    'common.ok': 'Done',
    'common.close': 'Close',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.add': 'Add',
    'common.back': 'Back',
    'common.home': 'Home',
    'common.search': 'Search',
    'common.settings': 'Settings',
    'common.account': 'My Account',
    'common.share': 'Share',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.enabled': 'On',
    'common.disabled': 'Off',
    'common.never': 'never',
    'common.today': 'Today',
    'common.screenOn': 'Keep awake',
    'common.screenShort': 'Awake',

    'nav.home': 'Home',
    'nav.carnet': 'Notebook',
    'nav.rosary': 'Rosary',
    'nav.novenas': 'Novenas',
    'nav.missal': 'Daily Readings',
    'nav.breviary': 'Breviary',
    'nav.intentions': 'Intentions',
    'nav.library': 'Library',
    'nav.chants': 'Sacred Chants',
    'nav.addLabel': 'Add to notebook',

    'home.searchPlaceholder': 'Search across the entire app…',
    'home.customizeBtn': 'Customize Home & Bottom Bar',
    'home.welcomeTitle': 'Your prayer notebook is ready',
    'home.welcomeSub': 'This space starts completely clean for your personal prayers (notes, PDFs, photos), intentions, and novenas.',
    'home.welcomeAdd': '+ Add my first prayer',
    'home.welcomeClassics': 'Explore Prayer Treasury (235)',
    'home.installApp': 'Install app',
    'home.feedbackBtn': 'Report a bug or suggest an improvement',
    'home.shareApp': 'Share app',
    'home.saintOfDay': 'Saint of the Day',
    'home.ordinaryTime': 'Ordinary Time',
    'home.missal1962': '1962 Missal',

    'carnet.filters': 'Filters',
    'carnet.exportShare': 'Export / Share',
    'carnet.all': 'All',
    'carnet.pinned': 'Pinned',
    'carnet.notes': 'Notes',
    'carnet.pdf': 'PDF',
    'carnet.photos': 'Photos',
    'carnet.emptyTitle': 'No prayers found',
    'carnet.emptySub': 'Tap the + button below to write a prayer, import a PDF, or scan a prayer card.',
    'carnet.recueilTitle': 'Prayer Treasury',
    'carnet.recueilSub': '235 traditional & saints’ prayers',

    'add.title': 'Add to notebook',
    'add.newPrayer': 'New prayer (note)',
    'add.recueil': 'Prayer Treasury (235 saints’ prayers)',
    'add.pdf': 'Import a PDF',
    'add.photo': 'Photo / Scan of a prayer',
    'add.novena': 'New novena',
    'add.intention': 'Add an intention',

    'intentions.title': 'My Intentions',
    'intentions.novenasTitle': 'Novena Intentions',
    'rosary.title': 'Mysteries of the Rosary',
    'rosary.prayers': 'Rosary Prayers',
    'library.title': 'Catholic Library',
    'chants.title': 'Sacred Chants',
    'chants.gregorian': 'Gregorian 1962',
    'chants.polyphony': 'Sacred Polyphony (SATB)',
    'chants.tutti': 'Tutti',
    'chants.solo': 'Solo',
    'chants.myVoice': 'My Voice +',
    'chants.tempo': 'Tempo',
    'chants.originalTempo': 'Original',
    'chants.shareScore': 'Share',
    'chants.voiceVolume': 'Voice Volumes',
    'chants.myRepertoire': 'My Current Repertoire',
    'chants.myRepertoireEmpty': 'Pin polyphonies or Gregorian chants you are rehearsing to access them here in one tap.',
    'chants.pin': 'Pin',
    'chants.pinned': 'Pinned',
    'chants.unpin': 'Remove from repertoire',
    'chants.groupByCollections': 'Collections',
    'chants.groupByComposers': 'Composers',
    'chants.groupBySeasons': 'Liturgical Season',
    'chants.groupByCycles': 'Masses & Cycles',
    'chants.followPlayback': 'Follow playback',

    'settings.title': 'Settings',
    'settings.backToRoot': 'Settings',
    'settings.accountLocal': 'Local Account',
    'settings.accountSynced': 'Synced ✓',
    'settings.accountOffline': 'Offline',
    'settings.accountSubLocal': 'Sign in, create an account & cloud sync',
    'settings.accountSubSigned': 'Signed in · Cloud sync & devices',
    'settings.groupLiturgy': 'Liturgy & Prayer',
    'settings.groupAppearance': 'Language & Display',
    'settings.groupAudio': 'Audio & Scores',
    'settings.groupData': 'Backup & Offline',
    'settings.groupMore': 'What’s New, Feedback & About',
    'settings.rowLiturgy': 'Missal & Liturgy',
    'settings.rowReminders': 'Novena Reminders',
    'settings.rowLanguage': 'Language',
    'settings.rowAppearance': 'Display & Reading',
    'settings.rowNavigation': 'Home & Bottom Bar',
    'settings.rowModules': 'Libraries & Sections',
    'settings.rowAudio': 'Audio & Sacred Chants',
    'settings.rowBackup': 'Backup & Export',
    'settings.rowOffline': 'Offline Mode',
    'settings.rowWhatsNew': 'What’s New',
    'settings.rowFeedback': 'Suggestions & Bug Report',
    'settings.rowHelp': 'Install, Share & Guided Tour',
    'settings.rowAbout': 'Privacy & About',
    'settings.rowAdmin': 'Admin Portal',
    'settings.themeAuto': 'Automatic',
    'settings.themeLight': 'Light',
    'settings.themeDark': 'Dark',
    'settings.fontSize': 'Text size',
    'settings.keepAwake': 'Keep screen awake during prayers and readings',
    'settings.riteChooseHelp': 'Choose your liturgical calendar for the Saint of the Day, Mass, and Divine Office (works offline).',
    'settings.missalLangLabel': 'Daily Readings language',
    'settings.missalLangFr': 'French',
    'settings.missalLangBi': 'Bilingual',
    'settings.missalLangLa': 'Latin',
    'settings.breviaryTu': 'Use informal “Tu” in Divine Office hours only',
    'settings.audioTimbreTitle': 'Score playback instrument',
    'settings.audioTimbreHelp': 'Choose a warm, crystal-clear sacred timbre for Gregorian chants and polyphony.',
    'settings.timbreOrgan': 'Soft Organ',
    'settings.timbreChoir': 'Sacred Choir',
    'settings.timbrePiano': 'Felt Piano',
    'settings.backupExport': 'Save backup copy (.json)',
    'settings.backupImport': 'Restore a backup copy',
    'settings.replayTour': 'Replay introduction & Missal choice',
    'settings.langSaved': 'Language set to English ✓',

    'account.sheetTitle': 'Account & Sync',
    'account.freeTitle': 'Free Account',
    'account.freeDesc': 'Sign in or create an account with any e-mail address (Gmail, iCloud, Outlook, etc.) to sync your prayers, novenas, and intentions across all devices with zero data loss.',
    'account.pwaNote': '180-day persistent session · encrypted · 100% offline-ready.',
    'account.tabLogin': 'Sign In',
    'account.tabRegister': 'Create Account',
    'account.emailLabel': 'Email address',
    'account.passwordLabel': 'Password',
    'account.passwordNewLabel': 'New password (10+ characters)',
    'account.loginBtn': 'Sign In',
    'account.registerBtn': 'Create free account',
    'account.googleBtn': 'Continue with Google',
    'account.forgotLink': 'Forgot password?',
    'account.backLogin': '← Back to Sign In',
    'account.verifyTitle': 'Verify your email address',
    'account.verifyDesc': 'Enter the 6-digit confirmation code sent to your email address to complete account verification.',
    'account.verifyBtn': 'Verify email',
    'account.resendBtn': 'Resend code',
    'account.syncNow': 'Sync now',
    'account.logout': 'Sign Out',

    'feedback.title': 'Suggestions & Bug Report',
    'feedback.intro': 'Spotted a bug, concern, or improvement idea? Your message goes straight to the creator’s inbox.',
    'feedback.category': 'Category',
    'feedback.catBug': 'Report a bug',
    'feedback.catSuggestion': 'Suggest an improvement',
    'feedback.catOther': 'Feedback / Concern',
    'feedback.message': 'Your message',
    'feedback.messagePlaceholder': 'Describe the issue, feedback, or idea…',
    'feedback.contact': 'Email for reply (optional)',
    'feedback.contactPlaceholder': 'you@example.com (optional)',
    'feedback.includeCtx': 'Include technical context (version, screen size, browser — no prayers sent)',
    'feedback.submit': 'Send message',

    'whatsnew.title': 'What’s New',
    'whatsnew.empty': 'No update announcements published yet.',
    'whatsnew.gotIt': 'Got it',

    'bookmarks.title': 'Bookmarks'
  },

  es: {
    'app.title': 'Ma prière quotidienne',
    'common.ok': 'Listo',
    'common.close': 'Cerrar',
    'common.cancel': 'Cancelar',
    'common.save': 'Guardar',
    'common.add': 'Añadir',
    'common.back': 'Volver',
    'common.home': 'Inicio',
    'common.search': 'Buscar',
    'common.settings': 'Ajustes',
    'common.account': 'Mi cuenta',
    'common.share': 'Compartir',
    'common.delete': 'Eliminar',
    'common.edit': 'Editar',
    'common.yes': 'Sí',
    'common.no': 'No',
    'common.enabled': 'Activado',
    'common.disabled': 'Desactivado',
    'common.never': 'nunca',
    'common.today': 'Hoy',
    'common.screenOn': 'Pantalla activa',
    'common.screenShort': 'Pantalla',

    'nav.home': 'Inicio',
    'nav.carnet': 'Cuaderno',
    'nav.rosary': 'Rosario',
    'nav.novenas': 'Novenas',
    'nav.missal': 'Lecturas del día',
    'nav.breviary': 'Breviario',
    'nav.intentions': 'Intenciones',
    'nav.library': 'Biblioteca',
    'nav.chants': 'Cantos sagrados',
    'nav.addLabel': 'Añadir al cuaderno',

    'home.searchPlaceholder': 'Buscar en toda la aplicación…',
    'home.customizeBtn': 'Personalizar inicio y barra inferior',
    'home.welcomeTitle': 'Tu cuaderno de oración está listo',
    'home.welcomeSub': 'Este espacio comienza vacío para guardar tus oraciones (notas, PDF, fotos), intenciones y novenas.',
    'home.welcomeAdd': '+ Añadir mi primera oración',
    'home.welcomeClassics': 'Explorar el Tesoro de oraciones (235)',
    'home.installApp': 'Instalar la aplicación',
    'home.feedbackBtn': 'Informar de un error o sugerir una mejora',
    'home.shareApp': 'Compartir la aplicación',
    'home.saintOfDay': 'Santo del día',
    'home.ordinaryTime': 'Tiempo ordinario',
    'home.missal1962': 'Misal 1962',

    'carnet.filters': 'Filtros',
    'carnet.exportShare': 'Exportar / Compartir',
    'carnet.all': 'Todas',
    'carnet.pinned': 'Fijadas',
    'carnet.notes': 'Notas',
    'carnet.pdf': 'PDF',
    'carnet.photos': 'Fotos',
    'carnet.emptyTitle': 'No se encontraron oraciones',
    'carnet.emptySub': 'Toca el botón + abajo a la derecha para escribir una oración, importar un PDF o tomar una foto.',
    'carnet.recueilTitle': 'Tesoro de oraciones',
    'carnet.recueilSub': '235 oraciones de santos y de la Tradición',

    'add.title': 'Añadir al cuaderno',
    'add.newPrayer': 'Nueva oración (nota)',
    'add.recueil': 'Tesoro de oraciones (235 oraciones de santos)',
    'add.pdf': 'Importar un PDF',
    'add.photo': 'Foto / Escaneo de una oración',
    'add.novena': 'Nueva novena',
    'add.intention': 'Añadir una intención',

    'intentions.title': 'Mis intenciones',
    'intentions.novenasTitle': 'Intenciones de las novenas',
    'rosary.title': 'Misterios del Rosario',
    'rosary.prayers': 'Oraciones del Rosario',
    'library.title': 'Biblioteca católica',
    'chants.title': 'Cantos sagrados',
    'chants.gregorian': 'Gregoriano 1962',
    'chants.polyphony': 'Polifonía sagrada (SATB)',
    'chants.tutti': 'Tutti',
    'chants.solo': 'Solo',
    'chants.myVoice': 'Mi voz +',
    'chants.tempo': 'Tempo',
    'chants.originalTempo': 'Original',
    'chants.shareScore': 'Compartir',
    'chants.voiceVolume': 'Volumen de voces',
    'chants.myRepertoire': 'Mi repertorio actual',
    'chants.myRepertoireEmpty': 'Fija las polifonías o cantos gregorianos que estás ensayando para encontrarlos aquí en un toque.',
    'chants.pin': 'Fijar',
    'chants.pinned': 'Fijado',
    'chants.unpin': 'Quitar del repertorio',
    'chants.groupByCollections': 'Colecciones',
    'chants.groupByComposers': 'Compositores',
    'chants.groupBySeasons': 'Tiempo litúrgico',
    'chants.groupByCycles': 'Misas y Ciclos',
    'chants.followPlayback': 'Seguir reproducción',

    'settings.title': 'Ajustes',
    'settings.backToRoot': 'Ajustes',
    'settings.accountLocal': 'Cuenta local',
    'settings.accountSynced': 'Sincronizado ✓',
    'settings.accountOffline': 'Sin conexión',
    'settings.accountSubLocal': 'Iniciar sesión, crear cuenta y sincronización',
    'settings.accountSubSigned': 'Cuenta conectada · Sincronización y dispositivos',
    'settings.groupLiturgy': 'Liturgia y Oración',
    'settings.groupAppearance': 'Idioma y Pantalla',
    'settings.groupAudio': 'Audio y Partituras',
    'settings.groupData': 'Copia de seguridad y Sin conexión',
    'settings.groupMore': 'Novedades, Contacto y Acerca de',
    'settings.rowLiturgy': 'Misal y Liturgia',
    'settings.rowReminders': 'Recordatorios de novenas',
    'settings.rowLanguage': 'Idioma',
    'settings.rowAppearance': 'Pantalla y Lectura',
    'settings.rowNavigation': 'Inicio y Barra inferior',
    'settings.rowModules': 'Bibliotecas y Secciones',
    'settings.rowAudio': 'Audio y Cantos sagrados',
    'settings.rowBackup': 'Copia de seguridad y Exportación',
    'settings.rowOffline': 'Modo sin conexión',
    'settings.rowWhatsNew': 'Novedades',
    'settings.rowFeedback': 'Sugerencias e Informar de un error',
    'settings.rowHelp': 'Instalar, Compartir y Guía',
    'settings.rowAbout': 'Privacidad y Acerca de',
    'settings.rowAdmin': 'Panel de Administración',
    'settings.themeAuto': 'Automático',
    'settings.themeLight': 'Claro',
    'settings.themeDark': 'Oscuro',
    'settings.fontSize': 'Tamaño del texto',
    'settings.keepAwake': 'Mantener la pantalla encendida durante oraciones y lecturas',
    'settings.riteChooseHelp': 'Elige tu calendario litúrgico para el Santo del día, la Misa y el Oficio (funciona sin conexión).',
    'settings.missalLangLabel': 'Idioma de las Lecturas del día',
    'settings.missalLangFr': 'Francés',
    'settings.missalLangBi': 'Bilingüe',
    'settings.missalLangLa': 'Latín',
    'settings.breviaryTu': 'Usar tuteo únicamente en el Oficio de las Horas',
    'settings.audioTimbreTitle': 'Instrumento de las partituras',
    'settings.audioTimbreHelp': 'Elige un timbre cálido y limpio para reproducir cantos gregorianos y polifonías.',
    'settings.timbreOrgan': 'Órgano suave',
    'settings.timbreChoir': 'Coro sagrado',
    'settings.timbrePiano': 'Piano suave',
    'settings.backupExport': 'Guardar copia de seguridad (.json)',
    'settings.backupImport': 'Restaurar copia de seguridad',
    'settings.replayTour': 'Volver a ver la presentación y elección del Misal',
    'settings.langSaved': 'Idioma cambiado a Español ✓',

    'account.sheetTitle': 'Cuenta y Sincronización',
    'account.freeTitle': 'Mi cuenta gratuita',
    'account.freeDesc': 'Inicia sesión o crea una cuenta con cualquier correo electrónico (Gmail, iCloud, Outlook, etc.) para sincronizar tus oraciones, novenas e intenciones sin perder ningún dato.',
    'account.pwaNote': 'Sesión persistente 180 días · cifrada · 100 % utilizable sin conexión.',
    'account.tabLogin': 'Iniciar sesión',
    'account.tabRegister': 'Crear cuenta',
    'account.emailLabel': 'Correo electrónico',
    'account.passwordLabel': 'Contraseña',
    'account.passwordNewLabel': 'Nueva contraseña (mín. 10 caracteres)',
    'account.loginBtn': 'Iniciar sesión',
    'account.registerBtn': 'Crear mi cuenta gratuita',
    'account.googleBtn': 'Continuar con Google',
    'account.forgotLink': '¿Olvidaste tu contraseña?',
    'account.backLogin': '← Volver al inicio de sesión',
    'account.verifyTitle': 'Confirma tu correo electrónico',
    'account.verifyDesc': 'Introduce el código de 6 dígitos enviado a tu correo electrónico para confirmar tu cuenta.',
    'account.verifyBtn': 'Confirmar correo',
    'account.resendBtn': 'Reenviar código',
    'account.syncNow': 'Sincronizar ahora',
    'account.logout': 'Cerrar sesión',

    'feedback.title': 'Sugerencias e Informar de un error',
    'feedback.intro': '¿Un error, una crítica constructiva o una idea de mejora? Tu mensaje llega directamente a la bandeja de entrada del creador.',
    'feedback.category': 'Categoría',
    'feedback.catBug': 'Informar de un error',
    'feedback.catSuggestion': 'Sugerir una mejora',
    'feedback.catOther': 'Comentario / Queja',
    'feedback.message': 'Tu mensaje',
    'feedback.messagePlaceholder': 'Describe el problema, comentario o idea…',
    'feedback.contact': 'Correo electrónico para responderte (opcional)',
    'feedback.contactPlaceholder': 'tu@correo.es (opcional)',
    'feedback.includeCtx': 'Incluir contexto técnico (versión, pantalla, navegador — no se envían oraciones)',
    'feedback.submit': 'Enviar mensaje',

    'whatsnew.title': 'Novedades',
    'whatsnew.empty': 'Aún no hay anuncios publicados.',
    'whatsnew.gotIt': 'Entendido',

    'bookmarks.title': 'Marcadores'
  }
};

let currentLang = 'fr';

export function getLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'fr' || saved === 'en' || saved === 'es') {
      currentLang = saved;
      return currentLang;
    }
  } catch { /* ignoré */ }
  return currentLang;
}

export function getLocaleCode(lang = getLanguage()) {
  const found = SUPPORTED_LANGS.find((l) => l.code === lang);
  return found ? found.locale : 'fr-FR';
}

export function getLanguageNativeLabel(lang = getLanguage()) {
  const found = SUPPORTED_LANGS.find((l) => l.code === lang);
  return found ? found.native : 'Français';
}

export function t(key, vars = null, lang = getLanguage()) {
  const pack = DICT[lang] || DICT.fr;
  let str = pack[key] ?? DICT.fr[key] ?? key;
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function setLanguage(lang, { notify = true } = {}) {
  const clean = (lang === 'en' || lang === 'es') ? lang : 'fr';
  currentLang = clean;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, clean);
  } catch { /* ignoré */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = clean;
    applyI18nToDom(document);
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mpq:lang-changed', { detail: { lang: clean } }));
  }
  return clean;
}

export function applyI18nToDom(root = document) {
  if (!root) return;
  const lang = getLanguage();
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key, null, lang);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key, null, lang));
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key, null, lang));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key, null, lang));
  });

  // Traductions des éléments clés identifiés par ID
  const setText = (id, key) => {
    const n = document.getElementById(id);
    if (n) n.textContent = t(key, null, lang);
  };
  const setPh = (id, key) => {
    const n = document.getElementById(id);
    if (n) n.setAttribute('placeholder', t(key, null, lang));
  };
  setPh('home-search-input', 'home.searchPlaceholder');
  setPh('search-input', 'home.searchPlaceholder');
  setText('sheet-bookmarks-title', 'bookmarks.title');
  setText('sheet-account-title', 'account.sheetTitle');
  setText('sheet-feedback-title', 'feedback.title');
  setText('btn-feedback-submit', 'feedback.submit');
  setPh('feedback-message-input', 'feedback.messagePlaceholder');
  setPh('feedback-reply-input', 'feedback.contactPlaceholder');
  setText('btn-welcome-add-prayer', 'home.welcomeAdd');
  setText('btn-welcome-classics', 'home.welcomeClassics');
  const welcomeTitle = document.querySelector('#home-welcome-empty .home-welcome-title');
  if (welcomeTitle) welcomeTitle.textContent = t('home.welcomeTitle', null, lang);
  const welcomeSub = document.querySelector('#home-welcome-empty .home-welcome-sub');
  if (welcomeSub) welcomeSub.textContent = t('home.welcomeSub', null, lang);
  const custSpan = document.querySelector('#btn-home-customize-modules span');
  if (custSpan) custSpan.textContent = t('home.customizeBtn', null, lang);
  const installSpan = document.querySelector('#btn-install-app-home span');
  if (installSpan) installSpan.textContent = t('home.installApp', null, lang);
  const fbSpan = document.querySelector('#btn-open-feedback span');
  if (fbSpan) fbSpan.textContent = t('home.feedbackBtn', null, lang);
  const shareSpan = document.querySelector('#btn-share-app span');
  if (shareSpan) shareSpan.textContent = t('home.shareApp', null, lang);
}
