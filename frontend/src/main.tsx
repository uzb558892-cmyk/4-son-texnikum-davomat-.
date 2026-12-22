import './offline/init';
import './utils/translateSafe';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { AppLockProvider } from './context/AppLockContext';
import AppLockScreen from './components/AppLockScreen';
import SnowCanvas from './components/SnowCanvas';
import SeasonCanvas from './components/SeasonCanvas';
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
      {(theme === 'spring' || theme === 'autumn') && <SeasonCanvas kind={theme} />}
      <BrowserRouter>
        <AuthProvider>
          <AppLockProvider>
            <ThemeSync />
            <App />
            <AppLockScreen />
          </AppLockProvider>
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>
  );
}

loadThemeCss(theme).catch(() => undefined);
start();
