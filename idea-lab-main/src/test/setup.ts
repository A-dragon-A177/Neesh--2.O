import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock IntersectionObserver
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock crypto.randomUUID if not available
if (!global.crypto) {
  global.crypto = {
    randomUUID: () => 'test-uuid-' + Math.random().toString(36).substr(2, 9)
  } as any;
}

// Mock window.location while keeping pathname/search/hash synced with history.pushState/replaceState
const locState = {
  origin: 'http://localhost:3000',
  href: 'http://localhost:3000/',
  pathname: '/',
  search: '',
  hash: '',
};
Object.defineProperty(window, 'location', {
  value: locState,
  writable: true,
});

const syncMockLocation = (url?: string | URL | null) => {
  if (!url) return;
  try {
    const parsed = new URL(String(url), locState.origin);
    locState.pathname = parsed.pathname;
    locState.search = parsed.search;
    locState.hash = parsed.hash;
    locState.href = parsed.href;
  } catch {
    // ignore invalid URLs
  }
};

const origPushState = window.history.pushState.bind(window.history);
window.history.pushState = function (data: any, unused: string, url?: string | URL | null) {
  syncMockLocation(url);
  return origPushState(data, unused, url);
};

const origReplaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = function (data: any, unused: string, url?: string | URL | null) {
  syncMockLocation(url);
  return origReplaceState(data, unused, url);
};

// Mock console methods to reduce noise in tests
global.console = {
  ...console,
  warn: vi.fn(),
  error: vi.fn(),
};
