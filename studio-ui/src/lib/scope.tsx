import { createContext, useContext, useState, type ReactNode } from 'react';
import { nextTheme, readTheme, rememberTheme, type Theme } from './theme';

interface Scope {
  theme: Theme;
  cycleTheme: () => void;
  /** Where dialogs and tooltips go, so they carry the studio's colors and not the page's */
  container: HTMLElement | null;
}

const ScopeContext = createContext<Scope>({ theme: 'system', cycleTheme: () => {}, container: null });

/**
 * The element the studio's colors and theme belong to. Nothing outside it is marked or styled, so a host's page keeps
 * its own, and what the studio opens over the page (dialogs, tooltips) is put inside it
 */
export function StudioScope({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(readTheme);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const cycleTheme = () => {
    const next = nextTheme(theme);
    rememberTheme(next);
    setTheme(next);
  };
  return (
    <ScopeContext.Provider value={{ theme, cycleTheme, container }}>
      <div
        ref={setContainer}
        className="lines-db-studio h-full bg-background text-foreground"
        data-theme={theme === 'system' ? undefined : theme}
      >
        {children}
      </div>
    </ScopeContext.Provider>
  );
}

export const useScope = (): Scope => useContext(ScopeContext);
