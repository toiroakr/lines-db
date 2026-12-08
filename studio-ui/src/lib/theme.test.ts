import { describe, it, expect, beforeEach } from 'vitest';
import { nextTheme, readTheme, rememberTheme } from './theme';

describe('theme', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('follows the system until one is chosen', () => {
    expect(readTheme()).toBe('system');
  });

  it('goes from the system to light, to dark, and back to the system', () => {
    expect([nextTheme('system'), nextTheme('light'), nextTheme('dark')]).toEqual(['light', 'dark', 'system']);
  });

  it('keeps a theme chosen for the next visit', () => {
    rememberTheme('dark');

    expect(readTheme()).toBe('dark');
  });

  it('forgets the choice when following the system again', () => {
    rememberTheme('dark');
    rememberTheme('system');

    expect(readTheme()).toBe('system');
  });

  it('leaves the page it is in unmarked', () => {
    rememberTheme('dark');

    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
