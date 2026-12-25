import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  HelpCircle,
  MessageSquare,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import { methodLabel } from '../utils/format';
import { QUICK_ASSISTANT_QUESTIONS } from '@shared/assistantEngine';
import type { AssistantAnswer, CompostMethod } from '@shared/types';

export function CompostAssistantPanel({
  piles,
  defaultPileId,
  compact = false,
}: {
  piles: Array<{ id: string; name: string; method: CompostMethod }>;
  defaultPileId?: string;
  compact?: boolean;
}) {
  const [selectedPileId, setSelectedPileId] = useState(defaultPileId || piles[0]?.id || '');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<AssistantAnswer[]>([]);

  useEffect(() => {
    if (defaultPileId) {
      setSelectedPileId(defaultPileId);
    } else if (!selectedPileId && piles[0]) {
      setSelectedPileId(piles[0].id);
    }
  }, [defaultPileId, piles, selectedPileId]);

  const activePileId = selectedPileId || piles[0]?.id || '';
  const visibleQuickQuestions = compact
    ? QUICK_ASSISTANT_QUESTIONS.slice(0, 6)
    : QUICK_ASSISTANT_QUESTIONS;

  async function askQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || !activePileId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.askAssistant(activePileId, trimmed);
      setHistory((prev) => [res.answer, ...prev.slice(0, 4)]);
      setQuestion('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    askQuestion(question);
  }

  if (piles.length === 0) {
    return (
      <section className="card">
        <span className="section-eyebrow">
          <Sparkles size={13} /> Personal Compost Assistant
        </span>
        <h3 style={{ margin: '4px 0 6px' }}>Ask about your compost</h3>
        <p className="field-hint" style={{ margin: 0 }}>
          Create a compost batch and log a check first — the assistant always answers strictly from
          your real batch records and never guesses measurements.
        </p>
      </section>
    );
  }

  const latestAnswer = history[0] || null;

  return (
    <section className="card form-stack" style={{ gap: 14 }} aria-labelledby="assistant-heading">
      <div className="row-between">
        <div>
          <span className="section-eyebrow">
            <MessageSquare size={13} /> Personal Compost Assistant
          </span>
          <h3 id="assistant-heading" style={{ margin: '2px 0 0', fontSize: '1.18rem' }}>
            Ask a question in plain English
          </h3>
          <div className="field-hint">
            Uses only your actual recorded checks &amp; method — never invents readings.
          </div>
        </div>

        {piles.length > 1 && (
          <div className="field" style={{ minWidth: 210 }}>
            <label htmlFor="assistant-pile-select" className="sr-only">
              Select compost batch
            </label>
            <select
              id="assistant-pile-select"
              className="select"
              style={{ minHeight: 40, padding: '6px 12px', fontSize: '0.9rem' }}
              value={activePileId}
              onChange={(e) => {
                setSelectedPileId(e.target.value);
                setHistory([]);
              }}
            >
              {piles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({methodLabel(p.method)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* One-tap Quick Questions */}
      <div className="assistant-chips" role="group" aria-label="Quick compost questions">
        {visibleQuickQuestions.map((q) => (
          <button
            key={q}
            type="button"
            className="assistant-chip"
            disabled={loading}
            onClick={() => askQuestion(q)}
          >
            <HelpCircle size={13} aria-hidden="true" /> {q}
          </button>
        ))}
      </div>

      {/* Custom Question Input */}
      <form onSubmit={handleSubmit} className="row-wrap" style={{ gap: 8 }}>
        <label htmlFor="assistant-question-input" className="sr-only">
          Ask about your compost batch
        </label>
        <input
          id="assistant-question-input"
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask e.g., Why is my compost smelling? or When can I use it?"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading || !question.trim()}
        >
          <Send size={16} /> {loading ? 'Checking...' : 'Ask'}
        </button>
      </form>

      {error && (
        <div className="callout callout-caution" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Structured 6-Part Answer */}
      {latestAnswer && (
        <article className="assistant-answer-card" aria-live="polite">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="pill pill-manual">Batch: {latestAnswer.pileName}</span>
            <span className="field-hint" style={{ fontSize: '0.8rem' }}>
              Question: &ldquo;{latestAnswer.question}&rdquo;
            </span>
          </div>

          <p className="assistant-lead">{latestAnswer.simpleExplanation}</p>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="assistant-section">
              <div className="mini-stat-label">Identified issue</div>
              <div style={{ fontSize: '0.9rem', marginTop: 3 }}>{latestAnswer.identifiedIssue}</div>
            </div>
            <div className="assistant-section">
              <div className="mini-stat-label">Possible reason</div>
              <div style={{ fontSize: '0.9rem', marginTop: 3 }}>{latestAnswer.possibleReason}</div>
            </div>
          </div>

          <div className="next-step-card" style={{ padding: '12px 14px' }}>
            <CheckCircle2 size={19} color="#185637" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div className="section-eyebrow" style={{ color: '#14492e', marginBottom: 2 }}>
                Recommended Action
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.93rem', color: '#112c1d' }}>
                {latestAnswer.recommendedAction}
              </div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="assistant-section">
              <div className="mini-stat-label">
                <Eye size={11} style={{ display: 'inline', marginRight: 4 }} />
                What to expect after action
              </div>
              <div style={{ fontSize: '0.88rem', marginTop: 3 }}>
                {latestAnswer.expectedObservation}
              </div>
            </div>
            <div className="assistant-section">
              <div className="mini-stat-label">Follow-up monitoring</div>
              <div style={{ fontSize: '0.88rem', marginTop: 3 }}>
                {latestAnswer.followUpMonitoring}
              </div>
            </div>
          </div>

          {latestAnswer.dataCited.length > 0 && (
            <div className="row-wrap" style={{ gap: 6, marginTop: 4 }}>
              <span className="field-hint" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                Data used:
              </span>
              {latestAnswer.dataCited.map((item, idx) => (
                <span key={idx} className="pill pill-neutral" style={{ fontSize: '0.74rem' }}>
                  {item}
                </span>
              ))}
            </div>
          )}

          <div
            className="callout callout-disclaimer"
            style={{ padding: '7px 10px', marginTop: 4, alignItems: 'center' }}
          >
            <ShieldAlert size={14} style={{ flexShrink: 0 }} />
            <span>{latestAnswer.disclaimer}</span>
          </div>
        </article>
      )}
    </section>
  );
}
