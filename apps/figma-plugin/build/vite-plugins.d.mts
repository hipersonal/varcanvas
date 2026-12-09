import type { Plugin } from 'vite';
export function inlineUiPlugin(opts: { stageDir: string; outFile: string }): Plugin;
export function manifestPlugin(opts: { manifestPath: string; outDir: string }): Plugin;
