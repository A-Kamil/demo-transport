import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import App from './App';
import { demo } from './config/demo';
import './index.css';

document.documentElement.style.setProperty('--color-primary', demo.primaryColor);
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><App /></HashRouter></StrictMode>);
