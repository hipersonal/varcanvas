// ── varCanvas component library — central barrel export ───────────────────
//
// Import from here instead of individual files:
//   import { SidebarBtn, Modal, VarCanvasNode } from '@/components';
//
// Organised by atomic level to match the Figma file structure
// (1 Atom → 2 mol → 3 org → 4 comp).

// ── 1 Atom ────────────────────────────────────────────────────────────────

export { SidebarBtn }                               from './SidebarBtn';
export type { SidebarBtnLayout }                    from './SidebarBtn';

export { IconButton }                               from './IconButton';

export { Button }                                   from './Button';
export type { ButtonVariant }                       from './Button';

export { LargeButton }                              from './LargeButton';

export { EditableField, VarCanvasNode }             from './VarCanvasNode';
export type { TokenNodeData, EditableFieldProps }   from './VarCanvasNode';

export { BottomBar }                                from './BottomBar';

export { GripHandle }                               from './GripHandle';
export { ColumnSeparator }                          from './ColumnSeparator';
export { TokenSampleText }                          from './TokenSampleText';

export { Menu }                                     from './Menu';
export type { MenuItem, MenuSection }               from './Menu';

export { DropdownInput }                            from './DropdownInput';
export type { DropdownGroup, DropdownOption }       from './DropdownInput';

export { Modal, ModalFooter }                       from './Modal';

export { CssFunctionModal }                         from './CssFunctionModal';
export { CheckField }                               from './CheckField';
export { StartupModal }                             from './StartupModal';
export type { SourceOfTruth }                       from './StartupModal';

export { ColourRampModal, SegmentedControl, TrackSlider } from './ColourRampModal';

export { Connector }                                from './Connector';

export { ToastContainer, useToast }                 from './Toast';
export { Tooltip }                                  from './Tooltip';
export type { TooltipProps, TooltipPlacement }      from './Tooltip';
export { HelpTip }                                  from './HelpTip';
export type { HelpTipProps }                        from './HelpTip';
export type { ToastOptions, ToastAction, ToastSeverity, ToastEntry } from './Toast';

// ── 2 Mol ─────────────────────────────────────────────────────────────────

export { Header }                                   from './Header';
export { SearchField }                              from './SearchField';
export { FloatingToolbar }                          from './FloatingToolbar';
export { LayoutSwitch }                             from './LayoutSwitch';
export type { LayoutMode }                          from './LayoutSwitch';

export { StatusBar }                                from './StatusBar';

export { TabNav, TABS }                             from './TabNav';
export type { Tab }                                 from './TabNav';

export { ColumnHeader }                             from './ColumnHeader';

export { Sidebar }                                  from './Sidebar';
export type { SidebarCategory }                     from './Sidebar';

export { CollectionNode }                           from './CollectionNode';
export type { CollectionNodeData }                  from './CollectionNode';
export { CompositeNode, compositeHeight }           from './CompositeNode';
export { ConverterNode }                            from './ConverterNode';
export type { ConverterNodeData }                   from './ConverterNode';
export type { CompositeNodeData, CompositePart }    from './CompositeNode';

export { BezierConnectorEdge }                      from './BezierConnectorEdge';

export { TokenPreviewPanel }                        from './TokenPreviewPanel';

// ── 3 Org ─────────────────────────────────────────────────────────────────

export { NewTokenButton }                           from './NewTokenButton';
export type { NewTokenButtonProps }                 from './NewTokenButton';

export { ColumnLabelNode }                          from './ColumnLabelNode';

export { LevelColumn }                              from './LevelColumn';

export { PreviewPanel }                             from './PreviewPanel';

// ── Internal / layout primitives (export for reuse, not for direct use) ───

export { RowGroup }                                 from './RowGroup';
export { TitleCol }                                 from './TitleCol';
export { TitleRow }                                 from './TitleRow';
export { TokenNode }                                from './TokenNode';
