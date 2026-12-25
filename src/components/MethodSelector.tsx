import React from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { COMPOST_METHODS, type CompostMethod } from '@shared/types';

export function MethodSelector({
  value,
  onChange,
  originalMethod,
  error,
}: {
  value: CompostMethod | '';
  onChange: (method: CompostMethod) => void;
  originalMethod?: CompostMethod;
  error?: string;
}) {
  const isChangingMethod = Boolean(originalMethod && value && originalMethod !== value);

  return (
    <div className="field">
      <div className="field-label">
        Compost method <span style={{ color: 'var(--caution-ink)' }}>*</span>
      </div>
      <div className="field-hint">
        NSCT asks for your method before showing numeric targets so you never get misleading
        advice (for example, hot-pile temperatures are never used for worm bins or passive piles).
      </div>

      <div
        className="method-grid"
        role="radiogroup"
        aria-label="Compost method"
        aria-required="true"
      >
        {COMPOST_METHODS.map((m) => {
          const selected = value === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`method-card ${selected ? 'selected' : ''}`}
              onClick={() => onChange(m.value)}
            >
              <div className="row-between" style={{ width: '100%' }}>
                <strong style={{ fontSize: '0.98rem' }}>{m.label}</strong>
                {selected && <CheckCircle2 size={18} color="#1f4e36" aria-hidden="true" />}
              </div>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                {m.description}
              </span>
            </button>
          );
        })}
      </div>

      {isChangingMethod && (
        <div className="callout callout-attention" role="status" style={{ marginTop: 8 }}>
          <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>Changing method changes shown guidance:</strong> Updating this pile&apos;s
            method may change which approximate ranges and advice are shown. All previously
            recorded measurements remain untouched.
          </div>
        </div>
      )}

      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
