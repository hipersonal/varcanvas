import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';
import { canvasError } from '../utils/errorCopy';

// Catches an error thrown while the canvas draws, so a graph that cannot be drawn shows what
// went wrong and a way back instead of an empty panel. Writes go through the host, so nothing
// here has touched a file.
//
// `onReload` starts the view again from scratch (in VS Code, a fresh webview); without it the
// button draws the children again.

interface Props {
  children:  ReactNode;
  onReload?: () => void;
}

interface State { error: Error | null }

export class CanvasErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('varcanvas: the canvas failed to draw', error, info.componentStack);
  }

  private readonly retry = () => {
    if (this.props.onReload) { this.props.onReload(); return; }
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) { return this.props.children; }
    return (
      <div role="alert" style={{
        height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 'var(--space2-32)', boxSizing: 'border-box',
        background: 'var(--surface-app)', color: 'var(--node-name-color)', fontFamily: 'Inter, sans-serif',
      }}>
        <div style={{ maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 'var(--space2-16)' }}>
          <strong style={{ fontSize: 15, lineHeight: '21px', fontWeight: 600 }}>{canvasError.title}</strong>
          <span style={{ fontSize: 13, lineHeight: '19px', color: 'var(--text-secondary)' }}>{canvasError.body}</span>
          <details style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            <summary style={{ cursor: 'pointer' }}>{canvasError.detail}</summary>
            <pre style={{
              margin: 'var(--space2-8) 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--color-action-danger)',
            }}>{error.message}</pre>
          </details>
          <div>
            <Button variant="primary" onClick={this.retry}>
              {this.props.onReload ? canvasError.reload : canvasError.retry}
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
