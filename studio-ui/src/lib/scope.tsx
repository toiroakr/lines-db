import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import { nextTheme, readTheme, rememberTheme, type Theme } from './theme';

interface Scope {
  theme: Theme;
  scoped: boolean;
  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
  /** Where dialogs and tooltips go, so they carry the studio's colors and not the page's */
  container: HTMLElement | null;
}

const ScopeContext = createContext<Scope>({
  theme: 'system',
  scoped: false,
  setTheme: () => {},
  cycleTheme: () => {},
  container: null,
});

/**
 * The element the studio's colors and theme belong to. Nothing outside it is marked or styled, so a host's page keeps
 * its own, and what the studio opens over the page (dialogs, tooltips) is put inside it
 */
export function StudioScope({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const [theme, setChoice] = useState(readTheme);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const setTheme = (next: Theme) => {
    rememberTheme(next);
    setChoice(next);
  };
  const cycleTheme = () => setTheme(nextTheme(theme));
  return (
    <ScopeContext.Provider value={{ theme, cycleTheme, setTheme, container, scoped: true }}>
      <div
        ref={setContainer}
        className={['lines-db-studio h-full bg-background text-foreground', className].filter(Boolean).join(' ')}
        style={style}
        data-theme={theme === 'system' ? undefined : theme}
      >
        {children}
      </div>
    </ScopeContext.Provider>
  );
}

export const useScope = (): Scope => useContext(ScopeContext);
