/* Toolbar icons — copied from the Figma icon components so the geometry matches
   exactly: Icon/grip-vertical (128:1751), Icon/column (568:9927), Icon/free-form
   (568:9939), Icon/file-at (805:12431). 16px box, stroke follows currentColor and --icon-thickness. */

import type { SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;

function Icon(props: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
      style={{ strokeWidth: 'var(--icon-thickness)', ...props.style }}
    />
  );
}

/** Six dots in two columns — the drag handle. */
export function GripIcon(props: IconProps) {
  return (
    <Icon {...props}>
      {[5.625, 9.375].flatMap(cx =>
        [3.625, 8, 12.375].map(cy => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={0.625} />),
      )}
    </Icon>
  );
}

/** A frame split into three columns. */
export function ColumnsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x={2} y={2} width={12} height={12} rx={1.333} />
      <path d="M6 2V14" />
      <path d="M10 2V14" />
    </Icon>
  );
}

/** Three frames scattered at different offsets. */
export function FreeFormIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x={2}      y={2}      width={4.667} height={4.667} rx={0.667} />
      <rect x={9.333}  y={2.667}  width={4.667} height={4.667} rx={0.667} />
      <rect x={2.667}  y={9.333}  width={4.667} height={4.667} rx={0.667} />
    </Icon>
  );
}

/**
 * An @ sign: the @import chain toggle (VAR-172), as Icon/file-at (805:12431) draws it.
 * An import is written `@import`, so the sign stands for it.
 */
export function ImportChainIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={8} cy={8} r={2.667} />
      <path d="M10.667 5.333V8.667A2 2 0 0 0 14.667 8.667V8A6.667 6.667 0 1 0 12 13.333" />
    </Icon>
  );
}
