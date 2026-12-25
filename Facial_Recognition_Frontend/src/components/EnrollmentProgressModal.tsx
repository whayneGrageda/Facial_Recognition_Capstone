import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import './EnrollmentProgressModal.css';

export type EnrollmentModalStatus = 'working' | 'success' | 'error';

interface EnrollmentProgressModalProps {
  status: EnrollmentModalStatus;
  percent: number;
  title: string;
  message: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
}

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const clampPercent = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

const EnrollmentProgressModal = ({
  status,
  percent,
  title,
  message,
  detail,
  actionLabel,
  onAction,
}: EnrollmentProgressModalProps) => {
  const safePercent = clampPercent(percent);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const ringOffset = RING_CIRCUMFERENCE * (1 - safePercent / 100);

  return createPortal(
    <div className="enroll-overlay" role="presentation">
      <section
        className={`enroll-modal is-${status}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="enroll-modal-title"
        aria-describedby="enroll-modal-message"
      >
        <div className="enroll-ring-shell">
          {status === 'working' && (
            <>
              <span className="enroll-orbit" aria-hidden="true" />
              <svg className="enroll-ring" viewBox="0 0 128 128" aria-hidden="true">
                <circle className="enroll-ring-track" cx="64" cy="64" r={RING_RADIUS} />
                <circle
                  className="enroll-ring-progress"
                  cx="64"
                  cy="64"
                  r={RING_RADIUS}
                  style={{
                    strokeDasharray: RING_CIRCUMFERENCE,
                    strokeDashoffset: ringOffset,
                  }}
                />
              </svg>
              <span className="enroll-percent" aria-label={`${safePercent} percent complete`}>
                {safePercent}%
              </span>
            </>
          )}

          {status === 'success' && (
            <div className="enroll-result-icon is-success" aria-hidden="true">
              <svg viewBox="0 0 52 52" className="enroll-result-svg">
                <circle cx="26" cy="26" r="23" />
                <path d="M15 27.5 L22.5 35 L38 18" />
              </svg>
            </div>
          )}

          {status === 'error' && (
            <div className="enroll-result-icon is-error" aria-hidden="true">
              <svg viewBox="0 0 52 52" className="enroll-result-svg">
                <circle cx="26" cy="26" r="23" />
                <path d="M18 18 L34 34 M34 18 L18 34" />
              </svg>
            </div>
          )}
        </div>

        <span className="enroll-eyebrow">
          {status === 'working'
            ? 'Please wait'
            : status === 'success'
              ? 'Enrollment complete'
              : 'Enrollment not completed'}
        </span>
        <h2 id="enroll-modal-title">{title}</h2>
        <p id="enroll-modal-message" className="enroll-message" aria-live="polite">
          {message}
        </p>

        {detail && status === 'working' && (
          <div className="enroll-detail">
            <span className="enroll-detail-dot" aria-hidden="true" />
            {detail}
          </div>
        )}

        {status === 'working' && (
          <div className="enroll-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={safePercent}>
            <span style={{ width: `${safePercent}%` }} />
          </div>
        )}

        {status === 'success' && (
          <div className="enroll-success-note">
            Taking you to sign in...
          </div>
        )}

        {status === 'error' && actionLabel && onAction && (
          <div className="enroll-actions">
            <button type="button" className="btn btn-primary enroll-action-btn" onClick={onAction}>
              {actionLabel}
            </button>
          </div>
        )}
      </section>
    </div>,
    document.body
  );
};

export default EnrollmentProgressModal;
