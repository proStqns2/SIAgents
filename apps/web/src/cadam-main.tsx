import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MechAgentPage } from './features/mech-agent/MechAgentPage';
import './styles.css';

// CADAM is now the primary frontend. The previous router remains in main.tsx
// for historical routes and local Doom work, but is not the application entry.
const root = document.getElementById('root');
if (!root) throw new Error('Racine HTML introuvable');

createRoot(root).render(
  <StrictMode>
    <MechAgentPage cadam />
  </StrictMode>,
);
