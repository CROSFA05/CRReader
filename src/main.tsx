import { createRoot } from 'react-dom/client';
import './nativeBridge';
import App from './App';
import { runStorageMigrations } from './storage';
import { markDesktopDocument } from './windowChrome';
import './index.css';

runStorageMigrations();
markDesktopDocument();
createRoot(document.getElementById('root')!).render(<App />);