import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { installDemoBackend } from './demo/mockBackend';
import { AuthProvider } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { App } from './App';
import './index.css';

const DEMO = import.meta.env.VITE_DEMO === 'true';
if (DEMO) installDemoBackend();
const Router: React.ElementType = DEMO ? MemoryRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Router>
      <AuthProvider>
        <AppProvider>
          <App />
        </AppProvider>
      </AuthProvider>
    </Router>
  </React.StrictMode>,
);
