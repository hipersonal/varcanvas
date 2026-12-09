// Reading a stylesheet into tokens: one entry per custom property, with where
// it is declared. Pure (PostCSS only), so the same code that reads the user's
// files can be run over a fixture in a test.

import type { Root } from 'postcss';
import { declScope } from './cssScope';
import { inferDtcgType } from './dtcgType';
import { extractRefs, inferTokenType, type TokenEntry } from '../tokenParser';

// Shared PostCSS walker — accepts source text directly.
// Called by parseCssFile (disk path) and _buildGraphWithStage (overlay path).
export async function parseCssText(
  source: string,
  relPath: string,
  tokenMap: Map<string, TokenEntry>,
): Promise<void> {
  let root: Root;
  try {
    const postcss = (await import('postcss')).default;
    root = postcss.parse(source);
  } catch {
    return;
  }
  let declIndex = -1;
  root.walkDecls(/^--/, (decl) => {
    declIndex++;
    const name     = decl.prop;
    const rawValue = decl.value.trim();
    const refs     = extractRefs(rawValue);
    const scope    = declScope(decl);
    const line     = decl.source?.start?.line;

    // One card per custom property, and the BASE declaration is the one it
    // stands for. Plain `tokenMap.set` was last-wins, so a `[data-theme="dark"]`
    // block further down the file replaced the value and the declaring file of
    // the light token while the card kept the first declaration's position —
    // the row then pointed at one declaration and read out another. Themed
    // declarations are kept in `otherDecls` instead of overwriting; teasing
    // them apart into rows of their own is VAR-166's job.
    const existing = tokenMap.get(name);
    if (existing) {
      if (!(scope.isBase && existing.scopeKind !== 'base')) {
        (existing.otherDecls ??= []).push({
          selector: scope.key, file: relPath, rawValue,
          ...(line !== undefined ? { line } : {}),
          scopeKind: scope.kind,
          ...(scope.theme ? { theme: scope.theme } : {}),
          ...(scope.layer ? { layer: scope.layer } : {}),
          ...(scope.media ? { media: scope.media } : {}),
        });
        return;
      }
      // A base declaration outranks a themed or conditional incumbent (file
      // scan order is not guaranteed, so the dark file can be read first).
      // `set` on an existing key keeps the original insertion position, so the
      // card stays put.
      (existing.otherDecls ??= []).push({
        selector: existing.selector ?? '', file: existing.file, rawValue: existing.rawValue,
        ...(existing.line !== undefined ? { line: existing.line } : {}),
        scopeKind: existing.scopeKind ?? 'conditional',
        ...(existing.theme ? { theme: existing.theme } : {}),
        ...(existing.layer ? { layer: existing.layer } : {}),
        ...(existing.media ? { media: existing.media } : {}),
      });
      tokenMap.set(name, {
        ...existing,
        rawValue, refs, file: relPath, line, declIndex, selector: scope.key, scopeKind: 'base',
        theme: undefined,
        media: undefined,
        ...(scope.layer ? { layer: scope.layer } : { layer: undefined }),
        dtcgType: inferDtcgType(name, rawValue),
        type: inferTokenType(name, rawValue),
      });
      return;
    }

    tokenMap.set(name, {
      name, rawValue, refs, file: relPath, line, declIndex, level: 0,
      selector: scope.key, scopeKind: scope.kind,
      // A token declared ONLY inside a theme has no base value to stand for,
      // so the row reports which theme it came from rather than pretending to
      // be the default (VAR-168 open question 2).
      ...(scope.theme ? { theme: scope.theme } : {}),
      ...(scope.layer ? { layer: scope.layer } : {}),
      ...(scope.media ? { media: scope.media } : {}),
      // VAR-130: CSS carries a DTCG type too — inferred from the value, and
      // re-resolved through refs by computeTypes once the graph is complete.
      dtcgType: inferDtcgType(name, rawValue),
      type: inferTokenType(name, rawValue),
    });
  });
}

