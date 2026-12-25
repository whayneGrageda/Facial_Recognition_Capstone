import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import AuthLayout from '../../components/AuthLayout';
import './ForgotPasswordPage.css';

type Step = 'email' | 'code' | 'password';
type Feedback = { type: 'success' | 'error' | 'info'; text: string };

const ForgotPasswordPage = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>('email');

  const stepIndex = step === 'email' ? 0 : step === 'code' ? 1 : 2;

  const sendResetCode = async () => {
    if (!email) {
      setFeedback({ type: 'error', text: 'Enter the email address linked to your account.' });
      return;
    }

    setIsLoading(true);
    setFeedback(null);

    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const result = await response.json();

      if (response.ok && result.status === 200) {
        setStep('code');
        setFeedback({ type: 'success', text: 'Reset code sent. Check your inbox and spam folder.' });
      } else {
        setFeedback({ type: 'error', text: result.message || 'We could not send a reset code. Try again.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error. Check your connection and try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  const verifyResetCode = async () => {
    if (!resetCode || resetCode.length !== 6) {
      setFeedback({ type: 'error', text: 'Enter the 6 digit code from your email.' });
      return;
    }

    setIsLoading(true);
    setFeedback(null);

    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/auth/verify-password-reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: resetCode }),
      });

      const result = await response.json();

      if (response.ok && result.status === 200) {
        setStep('password');
        setFeedback({ type: 'success', text: 'Code verified. Choose a new password.' });
      } else {
        setFeedback({ type: 'error', text: result.message || 'That code is invalid or expired.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error. Check your connection and try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  const updatePassword = async () => {
    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'Use at least 8 characters for your new password.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'The two passwords do not match.' });
      return;
    }

    setIsLoading(true);
    setFeedback(null);

    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/auth/update-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: resetCode, newPassword }),
      });

      const result = await response.json();

      if (response.ok && result.status === 200) {
        setFeedback({ type: 'success', text: 'Password updated. Taking you to sign in...' });
        setTimeout(() => navigate('/login'), 2000);
      } else {
        setFeedback({ type: 'error', text: result.message || 'We could not update your password. Try again.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error. Check your connection and try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'email') sendResetCode();
    else if (step === 'code') verifyResetCode();
    else updatePassword();
  };

  const handleBack = () => {
    setFeedback(null);
    if (step === 'password') {
      setStep('code');
      setNewPassword('');
      setConfirmPassword('');
    } else if (step === 'code') {
      setStep('email');
      setResetCode('');
    } else {
      navigate('/login');
    }
  };

  const content = {
    email: {
      title: 'Reset your password',
      description: 'Enter the email linked to your FaceTrack account and we will send a 6 digit reset code.',
      icon: <KeyRound size={20} />,
      button: 'Send reset code',
    },
    code: {
      title: 'Check your email',
      description: `We sent a 6 digit code to ${email}. Enter it below to continue.`,
      icon: <Mail size={20} />,
      button: 'Verify code',
    },
    password: {
      title: 'Choose a new password',
      description: 'Make it at least 8 characters. You will use it the next time you sign in.',
      icon: <Lock size={20} />,
      button: 'Update password',
    },
  }[step];

  return (
    <AuthLayout>
      <div className="forgot-panel">
        <button type="button" className="auth-back-link" onClick={handleBack} disabled={isLoading}>
          <ArrowLeft size={16} />
          {step === 'email' ? 'Back to sign in' : 'Back to previous step'}
        </button>

        <div className="auth-step-rail" aria-label="Password reset progress">
          {['Email', 'Verify', 'New password'].map((label, index) => (
            <div
              key={label}
              className={`auth-step-rail-item ${index === stepIndex ? 'is-active' : ''} ${
                index < stepIndex ? 'is-done' : ''
              }`}
              aria-current={index === stepIndex ? 'step' : undefined}
            >
              <span className="auth-step-rail-bar" />
              <span>{label}</span>
            </div>
          ))}
        </div>

        <div className="auth-header">
          <span className="auth-header-icon">{content.icon}</span>
          <h1>{content.title}</h1>
          <p>{content.description}</p>
        </div>

        {feedback && (
          <div
            className={`auth-alert auth-alert-${feedback.type}`}
            role={feedback.type === 'error' ? 'alert' : 'status'}
          >
            {feedback.type === 'error' ? <AlertCircle size={17} /> : feedback.type === 'success' ? <CheckCircle size={17} /> : <ShieldCheck size={17} />}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form forgot-form">
          {step === 'email' && (
            <div className="auth-field">
              <label htmlFor="email" className="form-label">
                Email address
              </label>
              <div className="auth-input-wrap has-icon">
                <Mail size={16} className="auth-input-icon" aria-hidden="true" />
                <input
                  type="email"
                  id="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="form-input"
                  placeholder="you@nu-dasma.edu.ph"
                  autoComplete="email"
                  autoFocus
                  required
                  disabled={isLoading}
                />
              </div>
            </div>
          )}

          {step === 'code' && (
            <>
              <div className="auth-field">
                <label htmlFor="resetCode" className="form-label">
                  Reset code
                </label>
                <input
                  type="text"
                  id="resetCode"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="form-input code-input"
                  placeholder="000000"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  required
                  disabled={isLoading}
                  aria-describedby="reset-code-hint"
                />
                <p className="form-hint" id="reset-code-hint">
                  The code expires after 5 minutes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setResetCode('');
                  setFeedback(null);
                }}
                className="btn btn-ghost btn-block"
                disabled={isLoading}
              >
                Use a different email
              </button>
            </>
          )}

          {step === 'password' && (
            <>
              <div className="auth-field">
                <label htmlFor="newPassword" className="form-label">
                  New password
                </label>
                <input
                  type="password"
                  id="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="form-input"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  minLength={8}
                  autoFocus
                  required
                  disabled={isLoading}
                />
                <p className="form-hint">Use a password you have not used on FaceTrack before.</p>
              </div>
              <div className="auth-field">
                <label htmlFor="confirmPassword" className="form-label">
                  Confirm new password
                </label>
                <input
                  type="password"
                  id="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="form-input"
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  required
                  disabled={isLoading}
                />
              </div>
            </>
          )}

          <button type="submit" className="btn btn-primary auth-submit" disabled={isLoading}>
            {isLoading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Processing...
              </>
            ) : (
              <>
                {content.button}
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
