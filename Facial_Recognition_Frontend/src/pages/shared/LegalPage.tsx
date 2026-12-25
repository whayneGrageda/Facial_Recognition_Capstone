import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import Brand from '../../components/BrandMark';
import ThemeToggle from '../../components/ThemeToggle';
import './StaticPage.css';

interface LegalPageProps {
  kind: 'privacy' | 'terms';
}

const PRIVACY_SECTIONS = [
  {
    title: 'What FaceTrack collects',
    body: [
      'Account details you provide during registration, including your name, username, NU Dasma email address, optional contact number, student or employee ID, and program, department, or grade level.',
      'Face enrollment captures: the 50 webcam frames submitted during registration are used to build your recognition profile and are stored with the attendance system.',
      'Attendance and security records: Time In and Time Out timestamps, camera source, confidence scores, and alert captures created when a scan is flagged for review.',
    ],
  },
  {
    title: 'How the information is used',
    body: [
      'To verify your identity at the recognition station, record attendance, show your personal attendance history, and produce campus attendance summaries for authorized moderators and administrators.',
      'To investigate suspicious scans, resolve security alerts, and keep an audit trail of account and attendance actions.',
    ],
  },
  {
    title: 'Who can see your records',
    body: [
      'Students and faculty can see their own attendance history, today’s status, notifications, and settings.',
      'Moderators can manage college and senior high user records, attendance logs, analytics, and archives within their scope.',
      'Administrators can manage every user group, moderator account, academic metadata, archive, and security alert. Access follows the role assigned to your account.',
    ],
  },
  {
    title: 'Storage and retention',
    body: [
      'Records remain in the FaceTrack database while your account is active. Archived users can be restored by an administrator or permanently deleted, which removes the archived profile from the active workspace.',
      'Face profiles are kept for as long as your account is active so the recognition station can match you at Time In and Time Out.',
    ],
  },
  {
    title: 'Your choices',
    body: [
      'You can update your contact number and change your password from Settings. You can deactivate your account from Settings, which signs you out and stops recognition for that account.',
      'For corrections to your name, email, program, or face profile, contact a moderator or administrator or email the team using the address below.',
    ],
  },
];

const TERMS_SECTIONS = [
  {
    title: 'Using FaceTrack',
    body: [
      'FaceTrack is provided to support attendance operations at NU Dasma. By creating an account, you agree to use the platform only for lawful campus attendance and to keep your sign in details private.',
      'You are responsible for activity performed through your account. Tell a moderator or administrator right away if you believe someone else has access to it.',
    ],
  },
  {
    title: 'Eligibility and accounts',
    body: [
      'Registration requires an official NU Dasma email address. The email domain determines whether an account is a college student, senior high student, or faculty or staff account.',
      'The details you submit must be accurate. Enrolling another person’s face or submitting a photo, video, or other presentation of someone else is not allowed.',
    ],
  },
  {
    title: 'Recognition and attendance records',
    body: [
      'A recognition match is recorded only when the liveness and attendance state checks pass. Flagged scans do not become attendance records; they are held as security alerts for staff review.',
      'If a record looks wrong, ask a moderator or administrator to review it. FaceTrack is an attendance tool and does not replace official school records or academic judgment.',
    ],
  },
  {
    title: 'Acceptable use',
    body: [
      'Do not attempt to bypass liveness checks, probe the system for vulnerabilities, upload malicious files, or access records that belong to another role.',
      'Moderator and administrator tools must be used only for legitimate attendance management. Actions taken with elevated access may be reviewed and archived.',
    ],
  },
  {
    title: 'Availability and changes',
    body: [
      'The platform depends on cameras, network access, and server availability, so uninterrupted access is not guaranteed. Features may change as campus operations and the system evolve.',
      'If these terms change in a meaningful way, the updated version will be posted on this page.',
    ],
  },
];

const LegalPage = ({ kind }: LegalPageProps) => {
  const isPrivacy = kind === 'privacy';
  const sections = isPrivacy ? PRIVACY_SECTIONS : TERMS_SECTIONS;
  const title = isPrivacy ? 'Privacy policy' : 'Terms of service';
  const intro = isPrivacy
    ? 'How FaceTrack handles account details, face enrollment captures, attendance records, and security alerts across the NU Dasma campus workspace.'
    : 'The ground rules for using FaceTrack, from account eligibility and face enrollment to acceptable use of attendance records and staff tools.';

  return (
    <div className="static-page">
      <a href="#legal-content" className="skip-link">Skip to content</a>

      <header className="static-header">
        <div className="static-header-inner">
          <Brand to="/" />
          <nav className="static-nav" aria-label="Static pages">
            <Link to="/privacy" className={isPrivacy ? 'is-active' : ''}>Privacy</Link>
            <Link to="/terms" className={!isPrivacy ? 'is-active' : ''}>Terms</Link>
            <ThemeToggle />
            <Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>
          </nav>
        </div>
      </header>

      <main className="static-main" id="legal-content">
        <div className="static-intro">
          <span className="static-eyebrow">
            <ShieldCheck size={14} />
            {isPrivacy ? 'Your information' : 'Using the platform'}
          </span>
          <h1>{title}</h1>
          <p>{intro}</p>
          <span className="static-updated">Last updated December 2026</span>
        </div>

        <div className="static-layout">
          <aside className="static-toc" aria-label="On this page">
            <span>On this page</span>
            {sections.map((section, index) => (
              <a href={`#section-${index + 1}`} key={section.title}>
                {section.title}
              </a>
            ))}
          </aside>

          <article className="static-body">
            {sections.map((section, index) => (
              <section key={section.title} id={`section-${index + 1}`}>
                <h2>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  {section.title}
                </h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </section>
            ))}

            <div className="static-contact">
              <div>
                <strong>Questions about {isPrivacy ? 'privacy' : 'these terms'}?</strong>
                <p>Reach Team Jarvis and the FaceTrack administrators by email.</p>
              </div>
              <a href="mailto:teamjarvis.technologies@gmail.com" className="btn btn-secondary">
                Contact the team
                <ArrowRight size={16} />
              </a>
            </div>

            <Link to={isPrivacy ? '/terms' : '/privacy'} className="static-next-link">
              <ArrowLeft size={16} />
              {isPrivacy ? 'Read the terms of service' : 'Read the privacy policy'}
            </Link>
          </article>
        </div>
      </main>

      <footer className="static-footer">
        <span>© {new Date().getFullYear()} FaceTrack · Team Jarvis</span>
        <Link to="/">Back to home</Link>
      </footer>
    </div>
  );
};

export default LegalPage;
