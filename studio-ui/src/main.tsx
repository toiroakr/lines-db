import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setNonce } from 'get-nonce';
import { adoptPage, createStudioClient } from '@lines-db/studio/client';
import { StudioProvider, StudioDefaultLayout, hashNavigation } from './entry';
import './index.css';
import { cspNonce } from '@/components/code-style';

setNonce(cspNonce());
const { token, headers } = adoptPage();
const client = createStudioClient({ token, headers });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StudioProvider client={client} navigation={hashNavigation}>
      <StudioDefaultLayout />
    </StudioProvider>
  </StrictMode>,
);
