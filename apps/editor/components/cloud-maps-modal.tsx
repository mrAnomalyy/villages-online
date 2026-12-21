"use client";

import type { CloudMapItem } from "../lib/editor-api-client";
import type { EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type CloudMapsModalProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
};

function CloudMapsContent({
  loadingMaps,
  mapsError,
  cloudMaps,
  onOpenMap,
}: {
  loadingMaps: boolean;
  mapsError: string | null;
  cloudMaps: CloudMapItem[];
  onOpenMap: (mapId: string) => void;
}) {
  if (loadingMaps) {
    return <div className="modal-status">Fetching cloud maps...</div>;
  }
  if (mapsError) {
    return <div className="error-box">{mapsError}</div>;
  }
  if (cloudMaps.length === 0) {
    return <div className="modal-status">No saved cloud maps found.</div>;
  }

  return (
    <div className="map-card-grid">
      {cloudMaps.map((item) => {
        const chunkCount = item.chunkCount ?? item.chunk_count ?? 1;
        const dateStr = item.updated_at
          ? new Date(item.updated_at).toLocaleDateString()
          : "Recently";

        return (
          <div key={item.id} className="map-card" data-testid={`map-card-${item.id}`}>
            <div className="map-card-body">
              <strong>{item.name}</strong>
              <span className="map-card-id">{item.id}</span>
              <div className="map-card-meta">
                <span>
                  {chunkCount} {chunkCount === 1 ? "chunk" : "chunks"}
                </span>
                <span>Modified: {dateStr}</span>
              </div>
            </div>
            <div className="map-card-actions">
              <button
                type="button"
                className="primary-button"
                data-testid={`open-map-${item.id}`}
                onClick={() => onOpenMap(item.id)}
              >
                Open
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Modal browser for saving maps to and loading maps from the Gateway cloud store.
 */
export function CloudMapsModal({ store, snapshot }: CloudMapsModalProps) {
  if (!snapshot.mapsModalOpen) {
    return null;
  }

  const close = () => store.setUiState({ mapsModalOpen: false });

  return (
    <div className="modal-backdrop" data-testid="cloud-maps-modal" onClick={close}>
      <div className="cloud-maps-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="eyebrow">World Persistence</p>
            <h2>Cloud Maps Browser</h2>
          </div>
          <button
            type="button"
            className="close-button"
            data-testid="close-maps-modal-button"
            onClick={close}
          >
            ✕
          </button>
        </div>

        <div className="modal-toolbar">
          <button
            type="button"
            className="primary-button"
            data-testid="save-to-cloud-button"
            disabled={snapshot.cloudSaving}
            onClick={() => void store.saveToCloud()}
          >
            {snapshot.cloudSaving ? "Saving..." : "Save to Cloud"}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void store.refreshCloudMaps()}
          >
            Refresh
          </button>
        </div>

        <div className="modal-content-area">
          <CloudMapsContent
            loadingMaps={snapshot.loadingMaps}
            mapsError={snapshot.mapsError}
            cloudMaps={snapshot.cloudMaps}
            onOpenMap={(mapId) => void store.openCloudMap(mapId)}
          />
        </div>
      </div>
    </div>
  );
}
