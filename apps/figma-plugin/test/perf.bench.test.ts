// How the plugin's data pipeline scales with the size of the file. Not part of the normal run:
//
//   BENCH=1 npx vitest run test/perf.bench.test.ts
//
// It times the main-thread read-side work (fingerprint, adapter) and the UI-side work (canvas
// build, filters) on synthetic files, and prints a table. Figma's own API time and React's
// render time are not here: jsdom does no layout, so rendering is profiled in a real browser.

import { performance } from 'node:perf_hooks';
import { fingerprintSnapshot } from '../src/shared/variableSnapshot';
import { snapshotToGraph } from '../src/shared/variablesToGraph';
import { graphToCanvas } from '../src/ui/graphToCanvas';
import { syntheticSnapshot } from './support/syntheticFile';

const SIZES = [100, 1000, 5000, 10000];
const RUNS = 5;

/** The median of a few runs, in ms. */
function time(fn: () => unknown): number {
  const samples: number[] = [];
  for (let i = 0; i < RUNS; i++) { const t = performance.now(); fn(); samples.push(performance.now() - t); }
  return samples.sort((a, b) => a - b)[Math.floor(RUNS / 2)];
}

describe.skipIf(!process.env.BENCH)('pipeline cost by file size', () => {
  it('prints the table', () => {
    const rows: Record<string, Record<string, string>> = {};
    for (const size of SIZES) {
      const snapshot = syntheticSnapshot(size);
      const { graph } = snapshotToGraph(snapshot);
      const base = { expanded: new Set<string>(), onToggle: () => {} };
      const f = (ms: number) => ms.toFixed(1);
      rows[`${size} vars`] = {
        'fingerprint (every poll)': f(time(() => fingerprintSnapshot(snapshot))),
        'snapshotToGraph': f(time(() => snapshotToGraph(snapshot))),
        'clone graph (postMessage)': f(time(() => structuredClone(graph))),
        'graph KB': (JSON.stringify(graph).length / 1024).toFixed(0),
        'graphToCanvas': f(time(() => graphToCanvas(graph, base))),
        '+ search "surface"': f(time(() => graphToCanvas(graph, { ...base, search: ['surface'] }))),
        '+ category Color': f(time(() => graphToCanvas(graph, { ...base, categories: new Set(['color']) }))),
        'nodes drawn': String(graphToCanvas(graph, base).nodes.length),
      };
    }
    console.table(rows);
  }, 600_000);
});
