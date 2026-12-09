// ── TokenSampleText ────────────────────────────────────────────────────────
//
// The sample shown on a font / text token's card: an "Aa" specimen standing in
// for the typeface, until we decide whether the sample renders the real font
// live. It replaces the generic lucide type glyph, which said "this is text"
// without showing anything of the token.
//
// Traced from `design-system/assets/token-sample-text-fallback.svg` (19×12).
// Inlined rather than loaded as a file for two reasons: the webview bundle
// flattens every asset to `index.<ext>`, so a second asset would collide with
// the stylesheet, and inline markup can take `currentColor` — the source file
// has `fill="black"` baked in, which would be invisible in dark mode.
//
// ⚠ If that asset is redrawn, these paths need redrawing with it.

interface Props {
  /** Height in px; the glyph keeps its 19:12 aspect. */
  size?: number;
  /** Accessible name — omit inside a card that already names the token. */
  label?: string;
}

const ASPECT = 19 / 12;

export function TokenSampleText({ size = 12, label }: Props) {
  return (
    <svg
      width={Math.round(size * ASPECT)}
      height={size}
      viewBox="0 0 19 12"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={label ? 'img' : 'presentation'}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path
        d="M2.63636 11.6364H0L4.01705 0H7.1875L11.1989 11.6364H8.5625L5.64773 2.65909H5.55682L2.63636 11.6364ZM2.47159 7.0625H8.69886V8.98295H2.47159V7.0625Z"
        fill="currentColor"
      />
      <path
        d="M14.0426 11.8011C13.4858 11.8011 12.9896 11.7045 12.554 11.5114C12.1184 11.3144 11.7737 11.0246 11.5199 10.642C11.2699 10.2557 11.1449 9.77462 11.1449 9.19886C11.1449 8.71402 11.2339 8.30682 11.4119 7.97727C11.59 7.64773 11.8324 7.38258 12.1392 7.18182C12.446 6.98106 12.7945 6.82955 13.1847 6.72727C13.5786 6.625 13.9915 6.55303 14.4233 6.51136C14.9309 6.45833 15.34 6.40909 15.6506 6.36364C15.9612 6.31439 16.1866 6.24242 16.3267 6.14773C16.4669 6.05303 16.5369 5.91288 16.5369 5.72727V5.69318C16.5369 5.33333 16.4233 5.05492 16.196 4.85795C15.9725 4.66098 15.6544 4.5625 15.2415 4.5625C14.8059 4.5625 14.4593 4.65909 14.2017 4.85227C13.9441 5.04167 13.7737 5.2803 13.6903 5.56818L11.4517 5.38636C11.5653 4.85606 11.7888 4.39773 12.1222 4.01136C12.4555 3.62121 12.8854 3.32197 13.4119 3.11364C13.9422 2.90152 14.5559 2.79545 15.2528 2.79545C15.7377 2.79545 16.2017 2.85227 16.6449 2.96591C17.0919 3.07955 17.4877 3.25568 17.8324 3.49432C18.1809 3.73295 18.4555 4.03977 18.6562 4.41477C18.857 4.78598 18.9574 5.23106 18.9574 5.75V11.6364H16.6619V10.4261H16.5938C16.4536 10.6989 16.2661 10.9394 16.0312 11.1477C15.7964 11.3523 15.5142 11.5133 15.1847 11.6307C14.8551 11.7443 14.4744 11.8011 14.0426 11.8011ZM14.7358 10.1307C15.0919 10.1307 15.4062 10.0606 15.679 9.92045C15.9517 9.77652 16.1657 9.58333 16.321 9.34091C16.4763 9.09849 16.554 8.82386 16.554 8.51705V7.59091C16.4782 7.64015 16.3741 7.68561 16.2415 7.72727C16.1127 7.76515 15.9669 7.80114 15.804 7.83523C15.6411 7.86553 15.4782 7.89394 15.3153 7.92045C15.1525 7.94318 15.0047 7.96402 14.8722 7.98295C14.5881 8.02462 14.34 8.09091 14.1278 8.18182C13.9157 8.27273 13.7509 8.39583 13.6335 8.55114C13.5161 8.70265 13.4574 8.89205 13.4574 9.11932C13.4574 9.44886 13.5767 9.70076 13.8153 9.875C14.0578 10.0455 14.3646 10.1307 14.7358 10.1307Z"
        fill="currentColor"
      />
    </svg>
  );
}
