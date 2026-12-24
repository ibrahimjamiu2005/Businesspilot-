import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const registration of registrations) {
        if (registration.active?.scriptURL.includes('dev-sw.js')) {
          void registration.unregister();
        }
      }
    })
    .catch(() => {
      // Ignore if service workers are restricted in this context
    });
}

createRoot(document.getElementById('root')!).render(<App />);
