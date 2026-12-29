import '@fontsource-variable/figtree';
import '@fontsource-variable/newsreader';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { InspectionProvider } from './useInspection';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InspectionProvider>
      <App />
    </InspectionProvider>
  </StrictMode>,
);
