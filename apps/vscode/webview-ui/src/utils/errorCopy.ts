// What the canvas says when it stops drawing (components/CanvasErrorBoundary.tsx).

export const canvasError = {
  title:  'The canvas stopped drawing',
  body:   'Something in this graph could not be drawn. Your token files are unchanged.',
  reload: 'Reload view',
  retry:  'Try again',
  detail: 'Details',
} as const;
