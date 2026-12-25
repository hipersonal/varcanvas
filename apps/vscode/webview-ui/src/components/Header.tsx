import { Plus, SlidersHorizontal, CircleHelp, Moon, Sun, SunMoon, Monitor, Database, RotateCw } from 'lucide-react';
import { VERSION } from '../version';
import { SearchField } from './SearchField';
import { Button } from './Button';
import { header as headerCopy } from '../utils/headerCopy';

type ThemeMode = 'light' | 'dark' | 'system';

interface Props {
  id?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  /** Committed keywords — a card stays when it matches any chip (OR). */
  searchChips?: string[];
  onRemoveChip?: (chip: string) => void;
  /** Backspace on an empty input pops the last chip. */
  onPopChip?: () => void;
  /** Clears every keyword chip at once. */
  onClearChips?: () => void;
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
  /** Each button below is drawn only when it has something to do, so a host leaves out what it does not have. */
  onPreferencesClick?: () => void;
  onAddClick?: (e: React.MouseEvent) => void;
  /** Keeps the + drawn but off, for a host that cannot create anything right now (the plugin's preview outside Figma). */
  addDisabled?: boolean;
  onHelpClick?: () => void;
  /** Re-opens the Source of Truth setup modal (first-run dialog). */
  onSetupClick?: () => void;
  /** Reloads the view: the same as closing the tab and opening it again. */
  onReloadClick?: () => void;
}

export function Header({
  id, searchQuery, onSearchChange, searchChips = [], onRemoveChip, onPopChip, onClearChips,
  themeMode, onThemeModeChange, onPreferencesClick, onAddClick, addDisabled, onHelpClick, onSetupClick, onReloadClick,
}: Props) {
  return (
    <header id={id} style={{
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--header-bg)',
      borderBottom: '1px solid var(--outline-default)',
      flexShrink: 0,
      userSelect: 'none',
    }}>
    <div style={{
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'stretch',
      height: 'var(--header-height)',
      flexShrink: 0,
    }}>

      {/* ── App name ───────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        padding: '0 20px',
        borderRight: '1px solid var(--outline-default)',
        flexShrink: 0,
      }}>
        <span style={{
          fontFamily: 'Inter, sans-serif',
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--header-text)',
          letterSpacing: '0.065em',
          textTransform: 'uppercase',
          display: 'flex',
          alignItems: 'baseline',
          gap: 6,
        }}>
          var(anvas
          <span style={{
            fontSize: 10,
            fontWeight: 400,
            color: 'var(--header-text-muted)',
            letterSpacing: '0.02em',
            textTransform: 'none',
          }}>
            {VERSION}
          </span>
        </span>
      </div>

      {/* ── Spacer ──────────────────────────────────────────────── */}
      {/* <div style={{ flex: 1 }} /> */}

      {/* ── Right actions ───────────────────────────────────────── */}
      <div id='div-right-actions' style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--spacing-8)',
        padding: '0 var(--spacing-13)',
        flex: 1,
        minWidth: 0,
      }}>

        {onSetupClick && (
          <HeaderIconBtn title="Project setup" onClick={onSetupClick}>
            <Database size={14} strokeWidth={1.5} />
          </HeaderIconBtn>
        )}
        {onReloadClick && (
          <HeaderIconBtn title={headerCopy.reload} onClick={onReloadClick}>
            <RotateCw size={14} strokeWidth={1.5} />
          </HeaderIconBtn>
        )}

        {/* Search — see SearchField. */}
        <SearchField
          query={searchQuery} onChange={onSearchChange}
          chips={searchChips} onRemoveChip={onRemoveChip} onPopChip={onPopChip} onClearChips={onClearChips}
        />

        {/* Icon buttons */}
        {onAddClick && (
          <Button variant="primary" disabled={addDisabled} title="Add token" ariaLabel="Add token" onClick={onAddClick} leadingIcon={<Plus />} />
        )}
        {onPreferencesClick && (
          <HeaderIconBtn title="Preferences" onClick={onPreferencesClick}>
            <SlidersHorizontal size={14} strokeWidth={1.5} />
          </HeaderIconBtn>
        )}
        <HeaderIconBtn title="Help" onClick={onHelpClick}>
          <CircleHelp size={14} strokeWidth={1.5} />
        </HeaderIconBtn>
        <ThreeWayToggle mode={themeMode} onChange={onThemeModeChange} />
      </div>
    </div>
    </header>
  );
}

// ── Three-way theme toggle ────────────────────────────────────────────────

const THEME_ORDER: ThemeMode[] = ['system', 'dark', 'light'];

// Knob left-offset (px) from the padding-box left edge, per active mode.
// Pill: height 24px, border 1px, h-padding 4px, gap 4px, icons 16px wide.
// Icon centers: 4+8=12, 4+16+4+8=32, 4+16+4+16+4+8=52 → knob left = center-10.
const KNOB_LEFT: Record<ThemeMode, number> = { system: 2, dark: 22, light: 42 };

function ThreeWayToggle({ mode, onChange }: { mode: ThemeMode; onChange: (m: ThemeMode) => void }) {
  return (
    <div
      role="group"
      aria-label="Color theme"
      style={{
        position:     'relative',
        display:      'flex',
        alignItems:   'center',
        gap:          4,
        height:       24,
        padding:      '0 4px',
        boxSizing:    'border-box',
        background:   'var(--surface-row-header)',
        border:       '1px solid var(--outline-default)',
        borderRadius: 56,
        flexShrink:   0,
        userSelect:   'none',
      }}
    >
      {/* Sliding knob */}
      <div
        aria-hidden="true"
        style={{
          position:      'absolute',
          width:         20,
          height:        20,
          top:           1,
          left:          KNOB_LEFT[mode],
          borderRadius:  64,
          background:    'var(--surface-card)',
          boxShadow:     '0 1px 3px rgba(0,0,0,0.14)',
          transition:    'left 0.15s ease',
          pointerEvents: 'none',
          zIndex:        0,
        }}
      />

      {/* Icon buttons */}
      {THEME_ORDER.map(m => (
        <button
          key={m}
          onClick={() => onChange(m)}
          title={m === 'system' ? 'System theme' : m === 'dark' ? 'Dark mode' : 'Light mode'}
          style={{
            position:       'relative',
            zIndex:         1,
            width:          16,
            height:         16,
            display:        'flex',
            alignItems:     'center',
            justifyContent: 'center',
            background:     'none',
            border:         'none',
            padding:        0,
            cursor:         'pointer',
            color:          mode === m ? 'var(--header-text)' : 'var(--header-text-muted)',
            transition:     'color 0.12s',
            flexShrink:     0,
          }}
        >
          {m === 'system' && <Monitor size={11} strokeWidth="var(--icon-stroke)" />}
          {m === 'dark'   && <Moon   size={11} strokeWidth="var(--icon-stroke)" />}
          {m === 'light'  && <Sun    size={11} strokeWidth="var(--icon-stroke)" />}
        </button>
      ))}
    </div>
  );
}

// ── Small icon button ─────────────────────────────────────────────────────

function HeaderIconBtn({ children, title, onClick }: { children: React.ReactNode; title: string; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <button
      title={title}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        background: 'none',
        border: 'none',
        borderRadius: 4,
        cursor: 'pointer',
        color: 'var(--header-text-muted)',
        padding: 0,
        flexShrink: 0,
      }}
    >
      {children}
    </button>
  );
}
