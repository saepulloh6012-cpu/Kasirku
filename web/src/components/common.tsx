import { useEffect, useRef, useState, type ReactNode } from 'react';

export const Head = ({ children }: { children?: ReactNode }) =>
  children ? <div className="page-actions">{children}</div> : null;

export const Section = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="section"><h2>{title}</h2>{children}</div>;

export const Note = ({ children }: { children: ReactNode }) =>
  <small style={{ color: 'var(--muted)' }}>{children}</small>;

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

interface ListProps<T> {
  id: string; items: T[]; row: (item: T) => ReactNode; empty: string; rowHeight?: number; busy?: boolean;
  /** Changing this scrolls back to the top, e.g. a new search term. */
  resetKey?: string;
}
/** Windowed list that scrolls with the page (no inner scroll box to trap a finger): only the rows near the viewport are in the DOM. */
export function VirtualList<T>({ id, items, row, empty, rowHeight = 76, busy, resetKey }: ListProps<T>) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 620 });
  const frame = useRef(0);
  const measure = () => {
    frame.current = 0;
    const el = host.current;
    if (el) setView({ top: Math.max(0, -el.getBoundingClientRect().top), height: window.innerHeight });
  };
  useEffect(() => {
    // A new search starts at the first result, if the top of the list is above the screen.
    const top = host.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top: top - 90, behavior: 'instant' });
  }, [resetKey]);
  useEffect(() => {
    measure();
    const later = () => { frame.current ||= requestAnimationFrame(measure); };
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      window.removeEventListener('scroll', later); window.removeEventListener('resize', later);
      cancelAnimationFrame(frame.current); frame.current = 0;
    };
  }, [items]);
  const start = Math.max(0, Math.floor(view.top / rowHeight) - 5);
  const end = Math.min(items.length, Math.ceil((view.top + view.height) / rowHeight) + 7);
  return <>
    <div className="virtual-meta">
      <span><strong id={`${id}Count`}>{items.length.toLocaleString('id-ID')}</strong> data</span>
      <span>Gulir untuk melihat lainnya</span>
    </div>
    <div ref={host} className={`virtual-list${busy ? ' virtual-searching' : ''}`} id={id} role="list" aria-label="Daftar data">
      {items.length === 0 ? <Empty>{empty}</Empty> :
        <div className="virtual-spacer" style={{ height: items.length * rowHeight }}>
          {items.slice(start, end).map((item, i) =>
            <div key={start + i} className="virtual-row" role="listitem" aria-posinset={start + i + 1} aria-setsize={items.length}
              style={{ height: rowHeight, transform: `translateY(${(start + i) * rowHeight}px)` }}>{row(item)}</div>)}
        </div>}
    </div>
  </>;
}
