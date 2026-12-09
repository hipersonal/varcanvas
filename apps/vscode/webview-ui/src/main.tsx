import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { KitchenSink } from './KitchenSink'
import { CanvasErrorBoundary } from './components/CanvasErrorBoundary'
import { isVsCodeHost, vscode } from './utils/vscodeApi'
import './index.css'

// Dev-only kitchen sink: add ?sink to the dev-server URL to enter it.
// In production VS Code webview the query string is always empty, so this
// branch is permanently dead in shipped builds.
const isSink = new URLSearchParams(window.location.search).has('sink')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* In VS Code a fresh webview reads everything anew; in a browser, reloading the page does. */}
    <CanvasErrorBoundary onReload={isVsCodeHost ? () => vscode.postMessage({ type: 'reloadView' }) : () => window.location.reload()}>
      {isSink ? <KitchenSink /> : <App />}
    </CanvasErrorBoundary>
  </React.StrictMode>
)
