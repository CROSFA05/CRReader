import { createRoot } from 'react-dom/client';
import App from './App';
import { runStorageMigrations } from './storage';
import './index.css';

runStorageMigrations();
createRoot(document.getElementById('root')!).render(<App />);