import { useEffect, useRef, useState } from 'react';
import { saveFile, start } from '../app/native';
import { clearUndo, replace, setError, undo, useVector } from '../app/store';
import { dayOf } from '../core/dates';
import { emptyState } from '../core/model';
import { ImportButton } from './Import';
import { Rules } from './Rules';
import { Today } from './Today';
import { Year } from './Year';

const TABS = ['Today', 'Year', 'Rules'] as const;
type Tab = (typeof TABS)[number];
const SCREENS = { Today, Year, Rules };

function Broken() {
  const raw = useVector((s) => s.raw);
  const [sure, setSure] = useState(false);
  return (
    <main>
      <header className="top">
        <h1>Your data could not be read</h1>
      </header>
      <p className="lead">Nothing has been changed or deleted. Save the file first, then open a backup or start again.</p>
      {raw && (
        <button type="button" className="main" onClick={() => void saveFile('vector-unreadable.json', raw).catch(() => setError('The file could not be saved'))}>
          Save the file
        </button>
      )}
      <ImportButton className="quiet wide">Open a backup</ImportButton>
      <button type="button" className="quiet wide" onClick={() => (sure ? replace(emptyState(dayOf(new Date()))) : setSure(true))}>
        {sure ? 'Tap again to erase and start again' : 'Start again'}
      </button>
    </main>
  );
}

function Toast() {
  const last = useVector((s) => s.undo);
  const error = useVector((s) => s.error);
  useEffect(() => {
    if (!last) return;
    const t = setTimeout(clearUndo, 5000);
    return () => clearTimeout(t);
  }, [last]);
  return (
    <div className="toast" role="status">
      {error ? (
        <button type="button" onClick={() => setError()}>
          {error}
          <b>OK</b>
        </button>
      ) : (
        last && (
          <button type="button" onClick={undo}>
            {last.label}
            <b>Undo</b>
          </button>
        )
      )}
    </div>
  );
}

export function App() {
  const status = useVector((s) => s.status);
  const empty = useVector((s) => !s.state.rules.length);
  const [tab, setTab] = useState<Tab>('Today');
  const at = useRef(tab);
  const started = useRef(false);

  const go = (t: Tab) => {
    at.current = t;
    setTab(t);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (status === 'loading' || started.current) return;
    started.current = true;
    void start(() => {
      const sheet = document.querySelector('dialog[open]');
      if (sheet) return sheet.dispatchEvent(new Event('cancel', { cancelable: true })), true;
      if (at.current === 'Today') return false;
      go('Today');
      return true;
    });
  }, [status]);

  if (status === 'loading') return null;
  if (status === 'broken')
    return (
      <>
        <Broken />
        <Toast />
      </>
    );
  const shown = empty && tab === 'Year' ? 'Today' : tab;
  const Screen = SCREENS[shown];
  return (
    <>
      <Screen />
      <Toast />
      {(!empty || tab === 'Rules') && (
        <>
          <div className="fade" />
          <nav>
            {TABS.map((t) => (
              <button type="button" key={t} aria-current={t === shown ? 'page' : undefined} onClick={() => go(t)}>
                {t}
              </button>
            ))}
          </nav>
        </>
      )}
    </>
  );
}
