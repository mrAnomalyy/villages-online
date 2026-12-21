"use client";

import type { ReactNode } from "react";
import type { EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type EditorToolbarProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
  children?: ReactNode;
};

function ToolsModePanel({ store, snapshot }: Omit<EditorToolbarProps, "children">) {
  const modes = store.toolRegistry.getModes();

  return (
    <div className="compact-panel">
      <div className="panel-row">
        <strong>Tools</strong>
        <span className="meta">{snapshot.dirty ? "Unsaved" : "Saved"}</span>
      </div>
      <div className="mode-grid">
        {modes.map(({ mode, label, hotkey }) => (
          <button
            key={mode}
            type="button"
            className="mode-button"
            data-active={snapshot.mode === mode}
            data-testid={`mode-${mode}`}
            onClick={() => store.setMode(mode)}
          >
            <span>{label}</span>
            <small>{hotkey}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Floating top-left toolbar with map actions, undo/redo history, and collapsible tool body.
 */
export function EditorToolbar({ store, snapshot, children }: EditorToolbarProps) {
  const { controlsCollapsed, saving, history, status } = snapshot;

  return (
    <div className="floating-toolbar" data-collapsed={controlsCollapsed}>
      <div className="floating-toolbar-head">
        <div>
          <p className="eyebrow">Internal World Tools</p>
          <strong>Villages Editor</strong>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="secondary-button"
            data-testid="open-generate-map"
            onClick={() => store.setUiState({ generateModalOpen: true })}
          >
            Generate Map
          </button>
          <button
            type="button"
            className="secondary-button"
            data-testid="cloud-maps-button"
            onClick={() => void store.openCloudMapsModal()}
          >
            Maps
          </button>
          <button className="secondary-button" onClick={() => store.toggleControlsCollapsed()}>
            {controlsCollapsed ? "Expand" : "Collapse"}
          </button>
          <button
            className="secondary-button"
            disabled={saving}
            onClick={() => void store.saveMap("save")}
          >
            Save
          </button>
          <button
            className="primary-button"
            disabled={saving}
            onClick={() => void store.saveMap("publish")}
          >
            Publish
          </button>
        </div>
      </div>

      <div className="history-toolbar-row">
        <button
          className="history-button"
          data-testid="undo-button"
          disabled={!snapshot.canUndo}
          onClick={() => store.undo()}
          title="Undo (⌘Z / Ctrl+Z)"
        >
          <span>↶</span> Undo {history.undoStack.length > 0 ? `(${history.undoStack.length})` : ""}
        </button>
        <button
          className="history-button"
          data-testid="redo-button"
          disabled={!snapshot.canRedo}
          onClick={() => store.redo()}
          title="Redo (⇧⌘Z / Ctrl+Y)"
        >
          <span>↷</span> Redo {history.redoStack.length > 0 ? `(${history.redoStack.length})` : ""}
        </button>
      </div>

      <p className="toolbar-status">{status}</p>

      {!controlsCollapsed ? (
        <div className="floating-toolbar-body">
          <ToolsModePanel store={store} snapshot={snapshot} />
          {children}
        </div>
      ) : null}
    </div>
  );
}
