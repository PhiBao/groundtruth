import type { ProviderHealth } from "@shared/types";

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner red" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <button className="btn ghost small" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function WarningBanner({ message }: { message: string }) {
  return (
    <div className="banner" role="status">
      <span>{message}</span>
    </div>
  );
}

export function ProviderStatus({ providers }: { providers: ProviderHealth[] }) {
  return (
    <span style={{ display: "inline-flex", gap: 10 }} aria-label="Provider status">
      {providers.map((p) => (
        <span key={p.name} className="meta" title={p.detail}>
          <span className={`dot ${p.available ? "live" : "warn"}`} />
          {p.name}
        </span>
      ))}
    </span>
  );
}

