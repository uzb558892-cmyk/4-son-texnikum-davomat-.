import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import SnowCanvas from './components/SnowCanvas';
import { initAnalyticsAndConsent } from './utils/consent';
import './index.css';
import './theme-winter.css';

initAnalyticsAndConsent();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* <SnowCanvas /> */}
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
