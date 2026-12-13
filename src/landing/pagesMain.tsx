import { createRoot } from 'react-dom/client';
import '../index.css';
import { LandingPage } from './LandingPage';

createRoot(document.getElementById('root')!).render(
  <LandingPage editorHref={import.meta.env.DEV ? './' : './editor/'} />
);
