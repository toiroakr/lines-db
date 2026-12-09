import { useState, type CSSProperties, type ReactNode } from 'react';
import type { StudioClient } from '@lines-db/studio/client';
import { StudioSession } from './controller';
import { TooltipProvider } from '@/components/ui/tooltip';
import { StudioClientProvider } from '@/lib/client';
import { createMemoryNavigation, NavigationProvider, type Navigation } from './lib/navigation.js';
import { StudioScope } from '@/lib/scope';

export interface StudioProviderProps {
  client: StudioClient;
  navigation?: Navigation;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

const ids = new WeakMap<object, number>();
let nextId = 0;
const idOf = (key: object) => {
  let id = ids.get(key);
  if (id === undefined) ids.set(key, (id = nextId++));
  return id;
};

/** Keyed by the client, so a new client starts over, with its own place as well as its own edits */
function StudioFor({ client, navigation, children, className, style }: StudioProviderProps) {
  const [own] = useState(() => createMemoryNavigation());
  const given = navigation ?? own;
  return (
    <StudioClientProvider client={client}>
      <NavigationProvider navigation={given}>
        <StudioScope className={className} style={style}>
          <TooltipProvider delayDuration={300}>
            <StudioSession key={idOf(given)}>{children}</StudioSession>
          </TooltipProvider>
        </StudioScope>
      </NavigationProvider>
    </StudioClientProvider>
  );
}

export function StudioProvider(props: StudioProviderProps) {
  return <StudioFor key={idOf(props.client)} {...props} />;
}

export { hashNavigation, type Navigation, type Place, type PlaceState } from './lib/navigation.js';
