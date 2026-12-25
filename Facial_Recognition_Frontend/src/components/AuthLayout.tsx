import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ScanFace, ShieldCheck } from 'lucide-react';
import Brand from './BrandMark';
import ThemeToggle from './ThemeToggle';
import './AuthLayout.css';

interface AuthLayoutProps {
  children: ReactNode;
  wide?: boolean;
}

const AuthLayout = ({ children, wide = false }: AuthLayoutProps) => {
  return (
    <div className={`auth-page ${wide ? 'auth-page-wide' : ''}`}>
      <aside className="auth-aside" aria-label="About FaceTrack">
        <div className="auth-aside-top">
          <Brand to="/" tone="light" />
        </div>

        <div className="auth-aside-body">
          <span className="auth-aside-eyebrow">
            <ScanFace size={14} />
            Campus attendance, without the roll call
          </span>

          <h2>
            Every arrival,
            <br />
            accounted for.
          </h2>

          <p className="auth-aside-copy">
            One calm place for Time In, Time Out, and the record in between. Built for NU Dasma
            students, faculty, and staff.
          </p>

          <div className="auth-scan-card" aria-hidden="true">
            <div className="auth-scan-card-head">
              <span className="auth-scan-dot" />
              <span>Time In · Camera 01</span>
              <span className="auth-scan-status">Preview</span>
            </div>
            <div className="auth-scan-body">
              <span className="auth-scan-avatar">MS</span>
              <div>
                <strong>Maria Santos</strong>
                <span>BS Computer Science · Year 3</span>
              </div>
              <span className="auth-scan-time">8:02 AM</span>
            </div>
            <div className="auth-scan-foot">
              <span>
                <ShieldCheck size={14} />
                Liveness check passed
              </span>
              <span>Match 94%</span>
            </div>
          </div>

          <ul className="auth-aside-points">
            <li>
              <span><Check size={13} /></span>
              Liveness checks on every scan
            </li>
            <li>
              <span><Check size={13} /></span>
              Official NU Dasma email verification
            </li>
            <li>
              <span><Check size={13} /></span>
              Separate views for students, faculty, and staff
            </li>
          </ul>
        </div>

        <p className="auth-aside-footer">© {new Date().getFullYear()} FaceTrack · Team Jarvis</p>
      </aside>

      <main className="auth-main">
        <div className="auth-main-top">
          <div className="auth-main-top-left">
            <span className="auth-mobile-brand">
              <Brand to="/" />
            </span>
            <Link to="/" className="auth-home-link">
              <ArrowLeft size={16} />
              Back to home
            </Link>
          </div>
          <ThemeToggle />
        </div>

        <div className="auth-panel">{children}</div>

        <p className="auth-main-foot">Protected campus workspace · NU Dasma</p>
      </main>
    </div>
  );
};

export default AuthLayout;
