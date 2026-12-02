import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, vi } from 'vitest';

// jsdom implements neither layout nor this call; no trace or outcome state is mocked.
beforeAll(() => {
  if (typeof HTMLElement !== 'undefined') HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  if (typeof window !== 'undefined' && window.localStorage) window.localStorage.clear();
  if (typeof window !== 'undefined') window.history.replaceState({}, '', '/');
});
