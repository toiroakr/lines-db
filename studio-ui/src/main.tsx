import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setNonce } from 'get-nonce';
import { adoptPage, createStudioClient } from '@lines-db/studio/client';
import { Studio } from './Studio';
import './index.css';
import { cspNonce } from '@/components/code-style';
import { hashNavigation } from '@/lib/navigation';

setNonce(cspNonce());
const { token, headers } = adoptPage();
const client = createStudioClient({ token, headers });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Studio client={client} navigation={hashNavigation} />
  </StrictMode>,
);
