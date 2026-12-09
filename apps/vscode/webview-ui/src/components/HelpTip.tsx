// HelpTip — a circle-question-mark that explains the control or label beside it.
// A Tooltip whose trigger is the icon; for any other trigger use Tooltip directly.

import type { ReactNode } from 'react';
import { CircleQuestionMark } from 'lucide-react';
import { Tooltip, type TooltipPlacement } from './Tooltip';
import { helpCopy } from '../utils/tooltipCopy';
import './HelpTip.css';

export interface HelpTipProps {
  /** The explanation. */
  content: ReactNode;
  placement?: TooltipPlacement;
  /** Accessible name of the icon button. Say what it explains: "About the seed shade". */
  label?: string;
  /** Icon size in px. */
  size?: number;
  className?: string;
}

export function HelpTip({ content, placement = 'top', label = helpCopy.label, size = 14, className }: HelpTipProps) {
  return (
    <Tooltip content={content} placement={placement}>
      <button type="button" className={className ? `help-tip ${className}` : 'help-tip'} aria-label={label}>
        <CircleQuestionMark size={size} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
