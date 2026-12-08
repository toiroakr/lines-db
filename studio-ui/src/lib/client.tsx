import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createStudioClient, type StudioClient } from '@lines-db/studio/client';

const StudioClientContext = createContext<StudioClient | undefined>(undefined);

export function StudioClientProvider({ client, children }: { client: StudioClient; children: ReactNode }) {
  return <StudioClientContext.Provider value={client}>{children}</StudioClientContext.Provider>;
}

/** The client the page was given, or one for the studio that served the page, with no token */
export function useStudioClient(): StudioClient {
  const given = useContext(StudioClientContext);
  return useMemo(() => given ?? createStudioClient({ token: '' }), [given]);
}
