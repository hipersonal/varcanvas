// The generators in the plugin (VAR-46, VAR-183): Generate Colour Shades, Generate Spacing Set and Colour
// modifier, as the VS Code app has them, from the same shared modals and the same culori engine. What they
// make is sent to the main thread as an edit, which writes it as plain variables (a group of them for a set)
// and keeps on each how it was made, so a set can be opened again where it was left (see write.ts).

import { useCallback, useMemo, useState } from 'react';
import { ColorModifierModal } from '@varcanvas/ui/components/ColorModifierModal';
import { ColourRampModal, type RegenerateTarget } from '@varcanvas/ui/components/ColourRampModal';
import { SpacingScaleModal, type SpacingRegenerateTarget } from '@varcanvas/ui/components/SpacingScaleModal';
import type { CollectionEntry, TokenEntry, TokenGraph } from '@varcanvas/ui/types';
import { rampTargetOf, spacingTargetOf } from '@varcanvas/ui/utils/generatorTargets';
import { withSetSteps, type RampParams } from '@varcanvas/ui/utils/rampParams';
import { resolveEntryColor } from '@varcanvas/ui/utils/tokenColor';
import { buildSuggestionIndex } from '@varcanvas/ui/utils/valueSuggestions';
import type { Edit, GeneratorRecord } from '../shared/protocol';

/** The plugin's numbers have no unit: a Figma number on a spacing set is a size in px. */
const SPACING_UNITS = ['px' as const];

/** What kind of set a set card is, for its menu: shades for colours, a spacing scale for numbers. */
export type SetKind = 'shades' | 'spacing';
export function setKindOf(set: Pick<CollectionEntry, 'tokens'>): SetKind | undefined {
  const type = set.tokens[0]?.dtcgType;
  return type === 'color' ? 'shades' : type === 'dimension' || type === 'number' ? 'spacing' : undefined;
}

/** The tokens by name as a card in `theme` sees them: the base ones, with that theme's own on top. Set members included. */
function tokensFor(graph: TokenGraph, theme: string | undefined): Map<string, TokenEntry> {
  const all = [...graph.tokens, ...graph.collections.flatMap(c => c.tokens.map(t => ({ ...t, ...(c.theme ? { theme: c.theme } : {}) })))];
  const map = new Map<string, TokenEntry>();
  for (const t of all) { if (!t.theme) { map.set(t.name, t); } }
  if (theme) { for (const t of all) { if (t.theme === theme) { map.set(t.name, t); } } }
  return map;
}

interface Options {
  graph: TokenGraph | undefined;
  /** How each generated variable was made, by CSS name, as the main thread read it from the file. */
  generators: Readonly<Record<string, GeneratorRecord>>;
  sendEdit: (edit: Edit) => void;
  theme: 'light' | 'dark';
}

type Ramp = { collection?: string; target?: RegenerateTarget; theme?: string; seed?: string; params?: RampParams };
type Spacing = { collection?: string; target?: SpacingRegenerateTarget; theme?: string };

export function useGenerators({ graph, generators, sendEdit, theme }: Options) {
  const [ramp, setRamp] = useState<Ramp | null>(null);
  const [spacing, setSpacing] = useState<Spacing | null>(null);
  const [modifier, setModifier] = useState<{ collection?: string } | null>(null);

  const tokens = useMemo(() => (graph ? tokensFor(graph, undefined) : new Map<string, TokenEntry>()), [graph]);
  const taken = useMemo(() => new Set(tokens.keys()), [tokens]);
  const suggestions = useMemo(() => buildSuggestionIndex([...tokens.values()]).color, [tokens]);
  /** The colour a typed value stands for: a literal, or a var() followed through the variables. */
  const resolve = useCallback((value: string): string | undefined => {
    const refs = [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);
    return resolveEntryColor({ name: '', rawValue: value, refs, file: '', level: 0 } as TokenEntry, tokens) ?? (refs.length ? undefined : value);
  }, [tokens]);
  const firstColour = useMemo(() => {
    const first = [...tokens.values()].find(t => resolveEntryColor(t, tokens));
    return first ? `var(${first.name})` : undefined;
  }, [tokens]);

  /** Make a set again: the same modal, opened on the set as it is, with what made it if that was kept. */
  const regenerate = useCallback((setId: string) => {
    const set = graph?.collections.find(c => c.id === setId);
    const kind = set ? setKindOf(set) : undefined;
    if (!graph || !set || !kind) { return; }
    const map = tokensFor(graph, set.theme);
    const at = set.theme ? { theme: set.theme } : {};
    if (kind === 'spacing') {
      const target = spacingTargetOf(set, map);
      if (target) { setSpacing({ target, ...at }); }
      return;
    }
    const target = rampTargetOf(set, map);
    if (!target) { return; }
    const saved = target.tokens.map(t => generators[t.name]).find(g => g?.kind === 'shades');
    const seed = typeof saved?.seedColour === 'string' ? saved.seedColour : undefined;
    const params = saved?.params as RampParams | undefined;
    setRamp({ target, ...at, ...(seed && params ? { seed, params: withSetSteps(params, target.tokens) } : {}) });
  }, [graph, generators]);

  const open = useMemo(() => ({
    shades:   (collection?: string) => setRamp({ ...(collection ? { collection } : {}) }),
    spacing:  (collection?: string) => setSpacing({ ...(collection ? { collection } : {}) }),
    modifier: (collection?: string) => setModifier({ ...(collection ? { collection } : {}) }),
    regenerate,
  }), [regenerate]);

  const where = (collection?: string) => (collection ? { collection } : {});

  const modals = (
    <>
      <ColourRampModal
        open={ramp !== null}
        onClose={() => setRamp(null)}
        theme={theme}
        regenerate={ramp?.target}
        {...(ramp?.seed ? { initialSeed: ramp.seed } : {})}
        {...(ramp?.params ? { initialParams: ramp.params } : {})}
        onGenerate={(prefix, made, used) => sendEdit({
          kind: 'createSet', prefix, ...where(ramp?.collection),
          steps: made.map(s => ({ step: s.step, value: s.hex })),
          generator: { kind: 'shades', seedColour: used.seedColour, params: used.params },
        })}
        onRegenerate={(prefix, made, used) => sendEdit({
          kind: 'regenerateSet', prefix, ...(ramp?.theme ? { theme: ramp.theme } : {}),
          steps: made.map(s => ({ step: s.step, value: s.hex })),
          generator: { kind: 'shades', seedColour: used.seedColour, params: used.params },
        })}
      />
      <SpacingScaleModal
        open={spacing !== null}
        onClose={() => setSpacing(null)}
        theme={theme}
        regenerate={spacing?.target}
        units={SPACING_UNITS}
        onGenerate={(prefix, made) => sendEdit({
          kind: 'createSet', prefix, ...where(spacing?.collection),
          steps: made.map(s => ({ step: s.step, value: String(s.value) })),
          generator: { kind: 'spacing' },
        })}
        onRegenerate={(prefix, made) => sendEdit({
          kind: 'regenerateSet', prefix, ...(spacing?.theme ? { theme: spacing.theme } : {}),
          steps: made.map(s => ({ step: s.step, value: String(s.value) })),
          generator: { kind: 'spacing' },
        })}
      />
      <ColorModifierModal
        open={modifier !== null}
        onClose={() => setModifier(null)}
        theme={theme}
        taken={taken}
        {...(firstColour ? { initialSource: firstColour } : {})}
        suggestions={suggestions}
        resolve={resolve}
        onCreate={({ name, value }) => sendEdit({ kind: 'createModifier', name, modifier: value, ...where(modifier?.collection) })}
      />
    </>
  );

  return { open, modals };
}
