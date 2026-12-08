import type { StudioClient } from '@lines-db/studio/client';
import { App, type HeaderSlots } from './App.js';
import { StudioClientProvider } from '@/lib/client';

export type StudioProps = HeaderSlots & {
  /**
   * Reads and writes the tables, as created by `createStudioClient` from `@lines-db/studio/client`.
   * Create it once (at module level, or memoized) and pass the same one on every render: a new client
   * resets the studio, dropping unsaved edits and loading the tables again.
   */
  client: StudioClient;
};

const ids = new WeakMap<StudioClient, number>();
let nextId = 0;
const idOf = (client: StudioClient) => {
  let id = ids.get(client);
  if (id === undefined) ids.set(client, (id = nextId++));
  return id;
};

export function Studio({ client, ...slots }: StudioProps) {
  return (
    <StudioClientProvider key={idOf(client)} client={client}>
      <App {...slots} />
    </StudioClientProvider>
  );
}
