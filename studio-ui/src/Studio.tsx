import { useState } from 'react';
import type { StudioClient } from '@lines-db/studio/client';
import { App, type HeaderSlots } from './App.js';
import { StudioClientProvider } from '@/lib/client';
import { createMemoryNavigation, NavigationProvider, type Navigation } from './lib/navigation.js';
import { StudioScope } from '@/lib/scope';

export type StudioProps = HeaderSlots & {
  /**
   * Reads and writes the tables, as created by `createStudioClient` from `@lines-db/studio/client`.
   * Create it once (at module level, or memoized) and pass the same one on every render: a new client
   * resets the studio, dropping unsaved edits and loading the tables again.
   */
  client: StudioClient;
  /**
   * Where the studio keeps the table and schema it shows. It keeps them to itself unless given one, so that it leaves
   * the page's address bar and history alone; the page the handler serves passes `hashNavigation` to use them.
   * Pass the same one on every render, as with `client`: a different one resets the studio, dropping unsaved edits.
   */
  navigation?: Navigation;
};

const ids = new WeakMap<object, number>();
let nextId = 0;
const idOf = (key: object) => {
  let id = ids.get(key);
  if (id === undefined) ids.set(key, (id = nextId++));
  return id;
};

/** Keyed by the client, so a new client starts over, with its own place as well as its own edits */
function StudioFor({ client, navigation, ...slots }: StudioProps) {
  const [own] = useState(() => createMemoryNavigation());
  const given = navigation ?? own;
  return (
    <StudioClientProvider client={client}>
      <NavigationProvider navigation={given}>
        <StudioScope>
          <App key={idOf(given)} {...slots} />
        </StudioScope>
      </NavigationProvider>
    </StudioClientProvider>
  );
}

export function Studio(props: StudioProps) {
  return <StudioFor key={idOf(props.client)} {...props} />;
}

export { hashNavigation, type Navigation, type Place, type PlaceState } from './lib/navigation.js';
