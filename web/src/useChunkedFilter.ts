import { useEffect, useState } from 'react';

/** Filter large lists in slices so typing stays responsive. `null` means not ready yet. */
export function useChunkedFilter<T>(items: T[], term: string | null, match: (item: T, term: string) => boolean, size = 1200) {
  const [result, setResult] = useState<T[] | null>(null);
  useEffect(() => {
    if (term === null) return;
    const out: T[] = [];
    let index = 0, timer = 0;
    const step = () => {
      const stop = Math.min(items.length, index + size);
      for (; index < stop; index++) if (match(items[index], term)) out.push(items[index]);
      if (index < items.length) timer = window.setTimeout(step, 0); else setResult(out);
    };
    step();
    return () => clearTimeout(timer);
  }, [items, term]);
  return result;
}
