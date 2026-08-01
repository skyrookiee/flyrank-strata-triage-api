import React from 'react';
import { createRoot } from 'react-dom/client';
import 'reactflow/dist/style.css';
import './styles.css';
import { App } from './App';

const root = document.getElementById('root');

if (root === null) {
  throw new Error('the application root is missing');
}

createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
