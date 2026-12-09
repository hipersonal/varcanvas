// The state behind the floating toolbar's Highlight Token Chain and Hide ghosts buttons, with the
// two hotkeys the VS Code app gives them (VAR-131, VAR-200): `i` walks off, highlight, highlight
// and hide ghosts, and Alt-I locks the isolation to the cards it shows now.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  chainFilterStateAt, chainFilterStepOf, isChainFilterHotkey, isChainFilterLockHotkey, isolationToast, nextChainFilterStep,
} from '@varcanvas/ui/utils/chainFilter';
import type { ToastOptions } from '@varcanvas/ui/components/Toast';
import type { ChainFilter } from './chainGhosts';

export function useChainFilter(selectedIds: ReadonlySet<string>, showToast: (toast: ToastOptions) => void) {
  const [highlightDeps, setHighlightDeps] = useState(false);
  // Hiding the ghosts refines the highlight, so it can never be on without it.
  const [hideGhosts, setHideGhosts] = useState(false);
  // The cards the isolation was locked on; null while it follows the selection.
  const [lock, setLock] = useState<ReadonlySet<string> | null>(null);
  // Two steps of the `i` loop carry the same flags, so where we are in it is kept, and the buttons resync it.
  const step = useRef(0);

  const onHighlightChange = useCallback((on: boolean) => {
    setHighlightDeps(on);
    if (!on) { setHideGhosts(false); setLock(null); }
    step.current = chainFilterStepOf({ highlightDeps: on, hideGhosts: on && hideGhosts });
  }, [hideGhosts]);

  const onHideGhostsChange = useCallback((on: boolean) => {
    setHideGhosts(on);
    step.current = chainFilterStepOf({ highlightDeps: true, hideGhosts: on });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isChainFilterHotkey(e)) { return; }
      e.preventDefault();
      step.current = nextChainFilterStep(step.current);
      const next = chainFilterStateAt(step.current);
      setHighlightDeps(next.highlightDeps);
      setHideGhosts(next.hideGhosts);
      if (!next.highlightDeps) { setLock(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const lockedRef = useRef(false);
  lockedRef.current = lock !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isChainFilterLockHotkey(e)) { return; }
      e.preventDefault();
      if (lockedRef.current) {
        setLock(null);
        showToast({ severity: 'info', message: isolationToast.unlocked, duration: 2500 });
        return;
      }
      if (selectedRef.current.size === 0) { return; }   // nothing isolated to hold
      setLock(selectedRef.current);
      showToast({ severity: 'info', message: isolationToast.locked, duration: 3000 });
      if (step.current === 0) { step.current = 1; setHighlightDeps(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showToast]);

  const chain = useMemo<ChainFilter | undefined>(
    () => (highlightDeps ? { seeds: lock ?? selectedIds, hideGhosts, locked: lock !== null } : undefined),
    [highlightDeps, hideGhosts, lock, selectedIds],
  );

  return { highlightDeps, hideGhosts, locked: lock !== null, onHighlightChange, onHideGhostsChange, chain };
}
