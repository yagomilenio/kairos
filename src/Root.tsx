import { useState } from 'react';
import { App } from './App';
import { Welcome, welcomePending } from './Welcome';

export function Root() {
  const [welcome, setWelcome] = useState(welcomePending);
  const [fromWelcome] = useState(welcome);
  // Quien acaba de pasar por la bienvenida no necesita otra vez el aviso de la clave.
  return welcome ? <Welcome onEnter={() => setWelcome(false)} /> : <App hideKeyNotice={fromWelcome} />;
}
