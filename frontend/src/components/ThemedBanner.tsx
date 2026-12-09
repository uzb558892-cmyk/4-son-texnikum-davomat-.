import WinterBanner from './WinterBanner';
import SeasonBanner from './SeasonBanner';
import { cachedTheme } from '../utils/siteTheme';

export default function ThemedBanner({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = cachedTheme();
  if (theme === 'winter') return <WinterBanner title={title} subtitle={subtitle} />;
  return <SeasonBanner season={theme} title={title} subtitle={subtitle} />;
}
