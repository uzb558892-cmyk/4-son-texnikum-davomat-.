import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import SnowCanvas from './components/SnowCanvas';
import ThemeSync from './components/ThemeSync';
import { initAnalyticsAndConsent } from './utils/consent';
import { cachedTheme, loadThemeCss } from './utils/siteTheme';
import './index.css';
import './theme-winter.css';

initAnalyticsAndConsent();

const theme = cachedTheme();

function start() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {theme === 'winter' && <SnowCanvas />}
      <BrowserRouter>
        <AuthProvider>
          <ThemeSync />
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>
  );
}

loadThemeCss(theme).catch(() => undefined).then(start);
