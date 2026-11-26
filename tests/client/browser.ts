// Just enough of a browser for the client modules to load and run under node:test.
// Import this before any client module: it installs the globals they touch at import time.

type Call = { name: string; args: unknown[]; alpha: number };
type Listener = (e: unknown) => void;

/** A 2D context that records every call (with the alpha it ran at) and keeps save/restore state. */
function fakeContext() {
  const calls: Call[] = [];
  let state: Record<string, unknown> = {
    globalAlpha: 1,
    font: '10px sans-serif',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
  };
  const stack: Record<string, unknown>[] = [];
  const own: Record<string, unknown> = {
    calls,
    save: () => stack.push({ ...state }),
    restore: () => {
      state = stack.pop() ?? state;
    },
    measureText: (s: string) => {
      const size = Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
      calls.push({ name: 'measureText', args: [s], alpha: 1 });
      return { width: s.length * size * 0.5 };
    },
  };
  return new Proxy(own, {
    get(_t, key) {
      if (typeof key !== 'string') return undefined;
      if (key in own) return own[key];
      if (key in state) return state[key];
      return (...args: unknown[]) => {
        calls.push({ name: key, args, alpha: Number(state.globalAlpha) });
      };
    },
    set(_t, key, v) {
      state[String(key)] = v;
      return true;
    },
  });
}

class FakeCanvas {
  width = 300;
  height = 150;
  rect = { left: 0, top: 0, width: 400, height: 700 };
  listeners = new Map<string, Listener[]>();
  ctx = fakeContext();
  captured: number[] = [];
  getContext() {
    return this.ctx;
  }
  getBoundingClientRect() {
    return this.rect;
  }
  addEventListener(type: string, fn: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  setPointerCapture(id: number) {
    this.captured.push(id);
  }
}

/** The fake page's own event listeners (window, document). */
const windowListeners = new Map<string, Listener[]>();
const documentListeners = new Map<string, Listener[]>();
const on =
  (map: Map<string, Listener[]>) =>
  (type: string, fn: Listener): void => {
    map.set(type, [...(map.get(type) ?? []), fn]);
  };

type Source = {
  buffer: unknown;
  started: boolean;
  stopped: boolean;
  connect: (n: unknown) => unknown;
  start: () => void;
  stop: () => void;
};

const audioRef: { current: FakeAudioContext | null } = { current: null };

/** The AudioContext clock.ts made when it loaded. */
export function audio(): FakeAudioContext {
  if (!audioRef.current) throw new Error('clock.ts not loaded yet');
  return audioRef.current;
}

class FakeAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  destination = {};
  resumes = 0;
  sources: Source[] = [];
  gains: { gain: { value: number } }[] = [];
  constructor() {
    audioRef.current = this;
  }
  resume() {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  decodeAudioData(bytes: ArrayBuffer) {
    return Promise.resolve({ duration: 1, bytes });
  }
  createBufferSource() {
    const src: Source = {
      buffer: null,
      started: false,
      stopped: false,
      connect: (n: unknown) => n,
      start: () => {
        src.started = true;
      },
      stop: () => {
        if (src.stopped) throw new Error('InvalidStateError');
        src.stopped = true;
      },
    };
    this.sources.push(src);
    return src;
  }
  createGain() {
    const g = { gain: { value: 1 }, connect: (n: unknown) => n };
    this.gains.push(g);
    return g;
  }
}

let observer: (() => void) | null = null;
const frames: ((t: number) => void)[] = [];
const storage = new Map<string, string>();

const canvas = new FakeCanvas();

export const browser = {
  canvas,
  document: {
    hidden: false,
    getElementById: (id: string) => (id === 'game' ? canvas : null),
    createElement: () => new FakeCanvas(),
    addEventListener: on(documentListeners),
    fonts: { load: () => Promise.resolve([]) },
  },
  location: { hostname: 'localhost', search: '', hash: '' },
  storageBlocked: false,
  /** Runs the queued animation frames at time `t`. */
  frame(t: number) {
    for (const cb of frames.splice(0)) cb(t);
  },
  /** Pretends the browser resized the canvas. */
  resize(width: number, height: number) {
    canvas.rect = { ...canvas.rect, width, height };
    observer?.();
  },
  /** Fires a pointer event at the canvas, like a finger or mouse would. */
  pointer(
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    init: {
      x?: number;
      y?: number;
      id?: number;
      at?: number;
      button?: number;
      buttons?: number;
      pointerType?: string;
    } = {}
  ) {
    let prevented = false;
    const e = {
      clientX: (init.x ?? 0) + canvas.rect.left,
      clientY: (init.y ?? 0) + canvas.rect.top,
      pointerId: init.id ?? 1,
      timeStamp: init.at ?? performance.now(),
      button: init.button ?? 0,
      buttons: init.buttons ?? (type === 'pointerup' ? 0 : 1),
      pointerType: init.pointerType ?? 'touch',
      preventDefault: () => {
        prevented = true;
      },
    };
    for (const fn of canvas.listeners.get(type) ?? []) fn(e);
    return { prevented };
  },
  /** Fires an event on the window (for audio unlock) or document (visibility). */
  windowEvent(type: string) {
    for (const fn of windowListeners.get(type) ?? []) fn({ type });
  },
  documentEvent(type: string) {
    for (const fn of documentListeners.get(type) ?? []) fn({ type });
  },
};

Object.assign(globalThis, {
  document: browser.document,
  location: browser.location,
  HTMLCanvasElement: FakeCanvas,
  AudioContext: FakeAudioContext,
  devicePixelRatio: 1,
  addEventListener: on(windowListeners),
  matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  requestAnimationFrame: (cb: (t: number) => void) => frames.push(cb),
  ResizeObserver: class {
    constructor(cb: () => void) {
      observer = cb;
    }
    observe() {}
  },
  localStorage: {
    getItem: (k: string) => {
      if (browser.storageBlocked) throw new Error('SecurityError');
      return storage.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (browser.storageBlocked) throw new Error('SecurityError');
      storage.set(k, v);
    },
  },
});

/** A real-typed 2D context (it's the recording fake underneath) plus its recorded calls. */
export function context(): {
  c: CanvasRenderingContext2D;
  calls: () => Call[];
} {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) throw new Error('no context');
  return {
    c,
    calls: () => {
      const v: unknown = Reflect.get(c, 'calls');
      return Array.isArray(v) ? v : [];
    },
  };
}

/** Text drawn with fillText, in order. */
export function texts(calls: Call[]): string[] {
  return calls
    .filter((k) => k.name === 'fillText')
    .map((k) => String(k.args[0]));
}
