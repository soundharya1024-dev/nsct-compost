import React, { useEffect } from 'react';
import { BookOpen, HelpCircle, X } from 'lucide-react';
import { GLOSSARY_ENTRIES } from '@shared/glossary';

export function GlossaryChip({
  term,
  onOpen,
}: {
  term: string;
  onOpen: (term?: string) => void;
}) {
  return (
    <button
      type="button"
      className="glossary-chip"
      onClick={() => onOpen(term)}
      aria-label={`Read plain-language definition of ${term}`}
    >
      <HelpCircle size={13} aria-hidden="true" />
      {term}
    </button>
  );
}

export function GlossaryDrawer({
  open,
  highlightedTerm,
  onClose,
}: {
  open: boolean;
  highlightedTerm?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="glossary-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="modal-header">
          <div className="row-wrap">
            <BookOpen size={20} color="#1f4e36" aria-hidden="true" />
            <h2 id="glossary-title" style={{ margin: 0, fontSize: '1.2rem' }}>
              NSCT Compost Terms — Plain-Language Guide
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close glossary"
          >
            <X size={18} /> Close
          </button>
        </div>

        <div className="modal-body">
          <p className="field-hint" style={{ margin: 0 }}>
            Simple definitions for terms used across NSCT. No chemistry degree needed.
          </p>

          {GLOSSARY_ENTRIES.map((entry) => {
            const isMatch =
              highlightedTerm &&
              entry.term.toLowerCase().includes(highlightedTerm.toLowerCase());
            return (
              <div
                key={entry.term}
                className="card-subtle"
                style={{
                  borderColor: isMatch ? '#1f4e36' : undefined,
                  borderWidth: isMatch ? 2 : 1,
                  background: isMatch ? '#eef6f1' : undefined,
                }}
              >
                <h3 style={{ marginBottom: 6, fontSize: '1.05rem' }}>{entry.term}</h3>
                <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{entry.shortDefinition}</p>
                <p style={{ margin: '0 0 8px', fontSize: '0.93rem', color: 'var(--ink-secondary)' }}>
                  {entry.details}
                </p>
                {entry.example && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.88rem',
                      color: 'var(--brand)',
                      fontWeight: 600,
                    }}
                  >
                    Example: {entry.example}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
