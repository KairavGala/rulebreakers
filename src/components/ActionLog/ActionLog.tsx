import type { ActionLogEntry } from '../../hooks/useGame.ts';

interface ActionLogProps {
  readonly entries: readonly ActionLogEntry[];
}

export function ActionLog({ entries }: ActionLogProps) {
  const reversed = [...entries].reverse();

  return (
    <section className="surface-card action-log-card" aria-label="Action History">
      <h2 className="panel-heading">Action Log ({entries.length})</h2>
      {reversed.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          No actions committed yet. Select a piece to move, or edit a rule first.
        </div>
      ) : (
        <div className="action-log-list" data-testid="action-log-list">
          {reversed.map((entry) => {
            const itemClass =
              entry.kind === 'end'
                ? 'action-log-item action-log-item--end'
                : entry.player === 'p1'
                  ? 'action-log-item action-log-item--p1'
                  : 'action-log-item action-log-item--p2';
            return (
              <div key={entry.id} className={itemClass}>
                <div style={{ fontWeight: 600 }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10,
                      color: 'var(--text-muted)',
                      marginRight: 6,
                    }}
                  >
                    T{entry.turnNumber}
                  </span>
                  {entry.summary}
                </div>
                {entry.details.length > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {entry.details.join(' · ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
