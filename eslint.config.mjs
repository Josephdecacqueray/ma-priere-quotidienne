/* =========================================================
   CONFIGURATION ESLINT V9 (FLAT CONFIG — ZÉRO IMPORT EXTERNE)
   - Exécuté via scripts/run-lint.mjs avec eslint installé HORS du dépôt
   - Détecte les vrais bugs : variables inexistantes, clés dupliquées,
     code mort, variables inutilisées, eval, debugger, etc.
   ========================================================= */

const readonly = (names) => Object.fromEntries(names.map((n) => [n, 'readonly']));

const sharedJsGlobals = readonly([
  'Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'DataView', 'Date', 'Error',
  'Float32Array', 'Float64Array', 'Function', 'Infinity', 'Int8Array',
  'Int16Array', 'Int32Array', 'Intl', 'JSON', 'Map', 'Math', 'NaN', 'Number',
  'Object', 'Promise', 'Proxy', 'RangeError', 'ReferenceError', 'Reflect',
  'RegExp', 'Set', 'String', 'Symbol', 'SyntaxError', 'TypeError', 'URIError',
  'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Uint32Array', 'WeakMap',
  'WeakSet', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent',
  'globalThis', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'structuredClone',
  'undefined'
]);

const sharedWebApiGlobals = readonly([
  'AbortController', 'AbortSignal', 'Blob', 'BroadcastChannel', 'CompressionStream',
  'DecompressionStream', 'Event', 'EventTarget', 'File', 'FileReader', 'FormData',
  'Headers', 'MessageChannel', 'MessagePort', 'ReadableStream', 'Request',
  'Response', 'TextDecoder', 'TextEncoder', 'TransformStream', 'URL',
  'URLSearchParams', 'WritableStream', 'atob', 'btoa', 'clearInterval',
  'clearTimeout', 'console', 'crypto', 'fetch', 'performance',
  'queueMicrotask', 'setInterval', 'setTimeout'
]);

const browserGlobals = {
  ...sharedJsGlobals,
  ...sharedWebApiGlobals,
  ...readonly([
    'Audio', 'AudioBuffer', 'AudioContext', 'CSS', 'CanvasRenderingContext2D',
    'ClipboardItem', 'CustomEvent', 'DOMException', 'DOMParser', 'Document',
    'DocumentFragment', 'Element', 'FileList', 'HTMLElement', 'HTMLButtonElement',
    'HTMLCanvasElement', 'HTMLDetailsElement', 'HTMLDialogElement',
    'HTMLFormElement', 'HTMLImageElement', 'HTMLInputElement', 'HTMLLabelElement',
    'HTMLMetaElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Image',
    'IndexedDB', 'IntersectionObserver', 'KeyboardEvent', 'MediaMetadata',
    'MutationObserver', 'Node', 'NodeFilter', 'NodeList', 'Notification',
    'OfflineAudioContext', 'PointerEvent', 'PopStateEvent', 'PushManager',
    'Range', 'ResizeObserver', 'SVGElement', 'Selection', 'ServiceWorker',
    'StorageEvent', 'TouchEvent', 'TreeWalker', 'Worker', 'XMLHttpRequest',
    'XMLSerializer', 'alert', 'caches', 'cancelAnimationFrame', 'confirm', 'devicePixelRatio',
    'document', 'getComputedStyle', 'google', 'history', 'indexedDB', 'localStorage',
    'location', 'matchMedia', 'navigator', 'pdfjsLib', 'prompt',
    'requestAnimationFrame', 'screen', 'scrollTo', 'sessionStorage',
    'turnstile', 'visualViewport', 'webkitAudioContext', 'window'
  ])
};

const serviceWorkerGlobals = {
  ...sharedJsGlobals,
  ...sharedWebApiGlobals,
  ...readonly([
    'ExtendableEvent', 'FetchEvent', 'IDBDatabase', 'Notification',
    'NotificationEvent', 'PushEvent', 'caches', 'clients', 'indexedDB',
    'location', 'registration', 'self'
  ])
};

const workerGlobals = {
  ...sharedJsGlobals,
  ...sharedWebApiGlobals,
  ...readonly([
    'CryptoKey', 'SubtleCrypto', 'caches', 'self'
  ])
};

const nodeGlobals = {
  ...sharedJsGlobals,
  ...sharedWebApiGlobals,
  ...readonly([
    'Buffer', 'process', '__dirname', '__filename', 'module', 'exports', 'require'
  ])
};

const strictBugRules = {
  'constructor-super': 'error',
  'for-direction': 'error',
  'getter-return': 'error',
  'no-async-promise-executor': 'error',
  'no-class-assign': 'error',
  'no-compare-neg-zero': 'error',
  'no-cond-assign': ['error', 'except-parens'],
  'no-const-assign': 'error',
  'no-constant-binary-expression': 'error',
  'no-debugger': 'error',
  'no-dupe-args': 'error',
  'no-dupe-class-members': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-eval': 'error',
  'no-ex-assign': 'error',
  'no-func-assign': 'error',
  'no-implied-eval': 'error',
  'no-import-assign': 'error',
  'no-loss-of-precision': 'error',
  'no-new-func': 'error',
  'no-obj-calls': 'error',
  'no-redeclare': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-setter-return': 'error',
  'no-shadow-restricted-names': 'error',
  'no-sparse-arrays': 'error',
  'no-this-before-super': 'error',
  'no-undef': 'error',
  'no-unexpected-multiline': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unused-vars': ['error', {
    argsIgnorePattern: '^_',
    varsIgnorePattern: '^_',
    caughtErrorsIgnorePattern: '^_'
  }],
  'use-isnan': 'error',
  'valid-typeof': 'error'
};

export default [
  {
    ignores: [
      'vendor/**',
      'data/**',
      'node_modules/**',
      '.wrangler/**',
      'backups/**',
      '_site/**'
    ]
  },
  {
    files: ['js/**/*.js', 'admin/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals
    },
    rules: strictBugRules
  },
  {
    files: ['sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: serviceWorkerGlobals
    },
    rules: strictBugRules
  },
  {
    files: ['worker/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: workerGlobals
    },
    rules: strictBugRules
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'playwright.audit.config.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...nodeGlobals,
        ...browserGlobals
      }
    },
    rules: strictBugRules
  }
];
