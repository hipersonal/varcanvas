import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { applySuggestion, fragmentOf, matchPaths, matchSuggestions, type Suggestion } from '../utils/valueSuggestions';
import './AutocompleteInput.css';

// AutocompleteInput — a value field with DevTools-style completion (VAR-159).
//
// Quiet by design: nothing shows until you type. The best match appears as
// ghost text after the caret; a short list under the field offers the rest.
//   Tab / → (at the end)  take the suggestion        ↑ ↓  move through the list
//   Enter                 take it and commit          Esc  close the list, then cancel
// Clicking a row takes it without losing focus. Every key stops here, so React
// Flow's canvas shortcuts (Delete, arrows) never fire while typing.

interface Props {
  value: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
  onCancel: () => void;
  /** The field's full vocabulary; matched against the word being typed. */
  suggestions: Suggestion[];
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  autoFocus?: boolean;
  /** Selects the whole value on open, as the canvas fields do. */
  selectOnFocus?: boolean;
  /**
   * What the field holds. A `value` completes the word being typed; a `path` (a file) completes
   * the whole text, offers its list as soon as the field opens, and treats leaving the field as
   * a cancel — only Enter takes what is in it.
   */
  mode?: 'value' | 'path';
}

export function AutocompleteInput({
  value, onChange, onCommit, onCancel, suggestions, className, style, ariaLabel, autoFocus, selectOnFocus, mode = 'value',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive]       = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [browsing, setBrowsing]   = useState(false);
  const [atEnd, setAtEnd]         = useState(true);
  const [rect, setRect]           = useState<DOMRect | null>(null);
  const [padLeft, setPadLeft]     = useState(0);

  const isPath  = mode === 'path';
  // A path already in the field is the one offered: Enter takes it as it is, and ↓ browses the others.
  const whole   = isPath && suggestions.some(s => s.insert === value.trim());
  const matches = dismissed || (!atEnd && !isPath) || (whole && !browsing) ? []
    : isPath ? matchPaths(suggestions, value) : matchSuggestions(suggestions, value);
  const open    = matches.length > 0;
  const current = matches[Math.min(active, matches.length - 1)];
  const fragment = isPath ? value.trim() : fragmentOf(value);
  const ghost = current && current.insert.toLowerCase().startsWith(fragment.toLowerCase())
    ? current.insert.slice(fragment.length) : '';

  useEffect(() => { setActive(0); setDismissed(false); setBrowsing(false); }, [value]);
  useEffect(() => {
    if (selectOnFocus) { inputRef.current?.select(); }
  }, [selectOnFocus]);

  // The list is portalled (the canvas zooms and clips its nodes), so it
  // follows the field's on-screen box.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) { return; }
    setPadLeft(parseFloat(getComputedStyle(el).paddingLeft) || 0);
    if (open) { setRect(el.getBoundingClientRect()); }
  }, [open, value]);

  const syncCaret = () => {
    const el = inputRef.current;
    if (el) { setAtEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length); }
  };

  const take = (s: Suggestion) => {
    const next = isPath ? s.insert : applySuggestion(value, s);
    onChange(next);
    return next;
  };

  return (
    <span className="ac-field" style={style}>
      <input
        ref={inputRef}
        className={`ac-input ${className ?? ''}`}
        aria-label={ariaLabel}
        aria-autocomplete="both"
        aria-expanded={open}
        autoFocus={autoFocus}
        value={value}
        spellCheck={false}
        onChange={e => { onChange(e.target.value); setAtEnd(e.target.selectionStart === e.target.value.length); }}
        onSelect={syncCaret}
        onClick={e => e.stopPropagation()}
        onMouseDown={e => e.stopPropagation()}
        onBlur={() => (isPath ? onCancel() : onCommit(value))}
        onKeyDown={e => {
          e.stopPropagation();
          if (!open && whole && e.key === 'ArrowDown') { e.preventDefault(); setBrowsing(true); return; }
          if (open && e.key === 'ArrowDown') { e.preventDefault(); setActive(i => (i + 1) % matches.length); return; }
          if (open && e.key === 'ArrowUp')   { e.preventDefault(); setActive(i => (i - 1 + matches.length) % matches.length); return; }
          if (open && (e.key === 'Tab' || (e.key === 'ArrowRight' && atEnd))) {
            e.preventDefault();
            take(current);
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            onCommit(open ? take(current) : value);
            return;
          }
          if (e.key === 'Escape') {
            if (open) { setDismissed(true); } else { onCancel(); }
          }
        }}
      />
      {ghost && (
        <span className="ac-ghost" aria-hidden="true" style={{ paddingLeft: padLeft }}>
          <span className="ac-ghost__typed">{value}</span>{ghost}
        </span>
      )}
      {open && rect && createPortal(
        <ul
          className="ac-list"
          role="listbox"
          aria-label="Suggestions"
          style={{ top: rect.bottom + 2, left: rect.left, minWidth: Math.max(rect.width, 160) }}
        >
          {matches.map((s, i) => (
            <li
              key={s.insert}
              role="option"
              aria-selected={i === active}
              className="ac-list__row"
              onMouseDown={e => { e.preventDefault(); e.stopPropagation(); take(s); inputRef.current?.focus(); }}
              onMouseEnter={() => setActive(i)}
            >
              {s.swatch && <span className="ac-list__swatch" style={{ background: s.swatch }} />}
              <MatchedText insert={s.insert} fragment={fragment} />
              {s.hint && <span className="ac-list__hint">{s.hint}</span>}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </span>
  );
}

/** The suggestion with the typed part marked — at the start, or after `var(` for a typed `--name`. */
function MatchedText({ insert, fragment }: { insert: string; fragment: string }) {
  const at = insert.toLowerCase().startsWith(fragment.toLowerCase()) ? 0
    : insert.toLowerCase().indexOf(fragment.toLowerCase());
  if (at < 0 || !fragment) { return <span className="ac-list__insert">{insert}</span>; }
  return (
    <span className="ac-list__insert">
      {insert.slice(0, at)}
      <span className="ac-list__match">{insert.slice(at, at + fragment.length)}</span>
      {insert.slice(at + fragment.length)}
    </span>
  );
}
