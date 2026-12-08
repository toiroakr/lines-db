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
   * the page's address bar and history alone; the page the handler serves passes `hashNavigation` to use them
   */
  navigation?: Navigation;
};

const ids = new WeakMap<StudioClient, number>();
let nextId = 0;
const idOf = (client: StudioClient) => {
  let id = ids.get(client);
  if (id === undefined) ids.set(client, (id = nextId++));
  return id;
};

export function Studio({ client, navigation, ...slots }: StudioProps) {
  const [own] = useState(() => createMemoryNavigation());
  return (
    <StudioClientProvider key={idOf(client)} client={client}>
      <NavigationProvider navigation={navigation ?? own}>
        <StudioScope>
          <App {...slots} />
        </StudioScope>
      </NavigationProvider>
    </StudioClientProvider>
  );
}

export { hashNavigation, type Navigation, type Place, type PlaceState } from './lib/navigation.js';
