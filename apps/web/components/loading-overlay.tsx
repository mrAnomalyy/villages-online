"use client";

export type LoadingOverlayProps = {
  status: string;
  progress: number;
};

export function LoadingOverlay({ status, progress }: LoadingOverlayProps) {
  return (
    <div className="loading-screen" data-testid="loading-screen">
      <div className="loading-card">
        <h2>Preparing the realm</h2>
        <p>{status}</p>
        <div className="loading-bar" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  );
}
