import React, { useEffect, useState } from 'react';
import { CheckCircle2, CircleDot, Compass, Info } from 'lucide-react';
import type { CompostingJourney } from '@shared/types';

export function CompostJourneyBar({ journey }: { journey: CompostingJourney }) {
  const [selectedIdx, setSelectedIdx] = useState(journey.currentStepIndex);

  useEffect(() => {
    setSelectedIdx(journey.currentStepIndex);
  }, [journey.currentStepIndex, journey.methodLabel]);

  const activeStep = journey.steps[selectedIdx] || journey.steps[journey.currentStepIndex] || journey.steps[0];
  if (!activeStep) return null;

  return (
    <section className="card form-stack" style={{ gap: 14 }} aria-labelledby="journey-heading">
      <div className="row-between">
        <div>
          <span className="section-eyebrow">
            <Compass size={13} /> Composting Journey
          </span>
          <h3 id="journey-heading" style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>
            {journey.methodLabel} Stages
          </h3>
        </div>
        <span className="pill pill-manual mono">{journey.progressPercent}% journey progress</span>
      </div>

      {/* Smooth Continuous Journey Progress Rail */}
      <div className="progress-bar-bg" aria-hidden="true">
        <div className="progress-bar-fill" style={{ width: `${journey.progressPercent}%` }} />
      </div>

      {/* Horizontal progress track */}
      <div className="journey-track" role="list" aria-label="Composting journey stages">
        {journey.steps.map((step, idx) => {
          const isSelected = idx === selectedIdx;
          return (
            <button
              key={step.key}
              type="button"
              role="listitem"
              className={`journey-step status-${step.status} ${isSelected ? 'selected' : ''}`}
              onClick={() => setSelectedIdx(idx)}
              aria-current={step.status === 'current' ? 'step' : undefined}
            >
              <div className="journey-step-icon" aria-hidden="true">
                {step.status === 'completed' ? (
                  <CheckCircle2 size={18} />
                ) : step.status === 'current' ? (
                  <CircleDot size={18} />
                ) : (
                  <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {idx + 1}
                  </span>
                )}
              </div>
              <div className="journey-step-title">{step.title}</div>
              <div className="journey-step-tag">
                {step.status === 'completed'
                  ? 'Done'
                  : step.status === 'current'
                    ? 'Current'
                    : 'Next up'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected stage plain-language guide */}
      <div className="journey-detail-box">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <strong style={{ fontSize: '1rem' }}>
            {activeStep.title}{' '}
            {activeStep.status === 'current' && (
              <span className="pill pill-active" style={{ marginLeft: 6 }}>
                You are here
              </span>
            )}
          </strong>
          {selectedIdx !== journey.currentStepIndex && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.78rem' }}
              onClick={() => setSelectedIdx(journey.currentStepIndex)}
            >
              Jump to current stage
            </button>
          )}
        </div>
        <div className="grid-3" style={{ gap: 12 }}>
          <div className="journey-info-col">
            <div className="mini-stat-label">What is happening</div>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>{activeStep.whatIsHappening}</p>
          </div>
          <div className="journey-info-col">
            <div className="mini-stat-label">What to do now</div>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>{activeStep.whatToDo}</p>
          </div>
          <div className="journey-info-col">
            <div className="mini-stat-label">Conditions to progress</div>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              {activeStep.conditionsToProgress}
            </p>
          </div>
        </div>
      </div>

      <div className="field-hint row-wrap" style={{ gap: 6, fontSize: '0.8rem' }}>
        <Info size={14} style={{ flexShrink: 0 }} />
        <span>{journey.timelineNote}</span>
      </div>
    </section>
  );
}
