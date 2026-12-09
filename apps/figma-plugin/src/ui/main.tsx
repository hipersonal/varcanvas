import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CanvasErrorBoundary } from '@varcanvas/ui/components/CanvasErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Try again draws the plugin anew; the file's variables are read again when it mounts. */}
    <CanvasErrorBoundary>
      <App />
    </CanvasErrorBoundary>
  </StrictMode>,
);
