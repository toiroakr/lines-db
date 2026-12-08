import type { StudioClient } from '@lines-db/studio/client';
import { App, type HeaderSlots } from './App';
import { StudioClientProvider } from '@/lib/client';

export type StudioProps = HeaderSlots & {
  /** Reads and writes the tables, as created by `createStudioClient` from `@lines-db/studio/client` */
  client: StudioClient;
};

export function Studio({ client, ...slots }: StudioProps) {
  return (
    <StudioClientProvider client={client}>
      <App {...slots} />
    </StudioClientProvider>
  );
}
