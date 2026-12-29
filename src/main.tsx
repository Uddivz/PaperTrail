import { createRoot } from 'react-dom/client';
import { Operations } from './operations';
import { Tracker } from './tracker';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  window.location.pathname === '/track' ? <Tracker /> : <Operations />,
);
