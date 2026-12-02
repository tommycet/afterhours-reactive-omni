import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from './App';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root #root is missing.');

flushSync(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
