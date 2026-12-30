import { createRoot } from 'react-dom/client';
import './nativeBridge';
import App from './App';
import { applyAppearanceMode, loadStoredAppearanceMode } from './appearance';
import { runStorageMigrations } from './storage';
import { markDesktopDocument } from './windowChrome';
import './index.css';

runStorageMigrations();
markDesktopDocument();
applyAppearanceMode(loadStoredAppearanceMode());
createRoot(document.getElementById('root')!).render(<App />);