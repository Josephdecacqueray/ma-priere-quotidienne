/* =========================================================
   DÉCLARATIONS AMBIANTES CLIENT NAVIGATEUR (checkJs)
   ========================================================= */

type DomNode = HTMLElement & {
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  files?: FileList | null;
  type?: string;
  name?: string;
  href?: string;
  src?: string;
  alt?: string;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  selectionStart?: number;
  selectionEnd?: number;
  select?: () => void;
  setSelectionRange?: (start: number, end: number) => void;
  reset?: () => void;
  submit?: () => void;
  open?: boolean;
  complete?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
  download?: string;
  accept?: string;
  multiple?: boolean;
  min?: string;
  max?: string;
  step?: string;
  selectedOptions?: HTMLCollectionOf<HTMLOptionElement>;
  options?: HTMLOptionsCollection;
};

interface Error {
  status?: number;
  code?: string;
  retryAfter?: number;
  retryAfterSec?: number;
}

interface Window {
  __MPQ_DIAG__?: {
    getErrors: () => Array<{ ts: number; scope: string; message: string; meta?: Record<string, string | number | boolean> }>;
    clear: () => void;
  };
  __MPQ_API_URL__?: string;
  __MPQ_GOOGLE_CLIENT_ID__?: string;
  __MPQ_DRIVE_MOCK__?: {
    connected?: boolean;
    upload: (payload: Record<string, unknown>) => Promise<string>;
    download: (driveFileId: string) => Promise<Blob>;
    delete?: (driveFileId: string) => Promise<void>;
  };
  turnstile?: {
    render: (el: Element | string, opts: Record<string, unknown>) => string;
    reset: (widgetId?: string) => void;
    remove?: (widgetId?: string) => void;
  };
  google?: {
    accounts?: {
      id?: {
        initialize: (cfg: Record<string, unknown>) => void;
        renderButton: (el: Element, cfg: Record<string, unknown>) => void;
        prompt: (cb?: (notification?: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
      };
      oauth2?: {
        initTokenClient: (cfg: Record<string, unknown>) => { requestAccessToken: (opts?: Record<string, unknown>) => void };
        revoke?: (token: string, cb?: () => void) => void;
      };
    };
  };
  pdfjsLib?: {
    GlobalWorkerOptions: { workerSrc: string };
    getDocument: (src: unknown) => { promise: Promise<Record<string, unknown>> };
  };
  webkitAudioContext?: typeof AudioContext;
  webkitOfflineAudioContext?: typeof OfflineAudioContext;
}

interface Navigator {
  standalone?: boolean;
  audioSession?: { type: string };
  wakeLock?: {
    request: (type: 'screen') => Promise<{ release: () => Promise<void>; addEventListener?: (t: string, cb: () => void) => void }>;
  };
}

interface HTMLButtonElement {
  disabled: boolean;
}

interface CSSStyleDeclaration {
  webkitBackdropFilter?: string;
}
