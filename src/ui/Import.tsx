import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { askPermission } from '../app/native';
import { isSetup, mergeSetup, readFile, replace, setError, useVector } from '../app/store';
import type { State } from '../core/model';
import { Sheet } from './Sheet';
import { plural } from './text';

export function ImportButton({ className, children }: { className: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<State>();
  const fresh = useVector((s) => s.status !== 'ready' || (!s.state.rules.length && !Object.keys(s.state.log).length));

  const take = (next: State) => {
    replace(next);
    setFound(undefined);
    void askPermission();
  };
  const read = async (file: File) => {
    try {
      const next = readFile(await file.text(), new Date());
      const { state, status } = useVector.getState();
      if (isSetup(next) && status === 'ready') take(mergeSetup(state, next));
      else if (fresh) take(next);
      else setFound(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That file could not be read');
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      {found && (
        <Sheet title="Replace everything?" onClose={() => setFound(undefined)}>
          <p>
            The backup has {plural(found.rules.length, 'rule')} and {plural(Object.keys(found.log).length, 'logged day')}. It replaces what is on this phone now.
          </p>
          <button type="button" className="main" onClick={() => take(found)}>
            Replace with the backup
          </button>
        </Sheet>
      )}
    </>
  );
}
