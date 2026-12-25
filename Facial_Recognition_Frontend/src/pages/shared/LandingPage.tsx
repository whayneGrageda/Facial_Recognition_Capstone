import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Camera,
  Check,
  ChevronDown,
  Clock,
  GraduationCap,
  Layers,
  Lock,
  Mail,
  Menu,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import Brand from '../../components/BrandMark';
import ThemeToggle from '../../components/ThemeToggle';
import './LandingPage.css';

const TAGLINE_WORDS = ['Walk', 'in.', 'Get', 'marked', 'present.', 'Keep', 'moving.'];

const NAV_LINKS = [
  { href: '#product', label: 'Product' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#security', label: 'Security' },
  { href: '#faq', label: 'FAQ' },
];

const METRICS = [
  { value: '2', label: 'Camera streams', detail: 'Time In and Time Out run side by side.' },
  { value: '50', label: 'Frames per profile', detail: 'Captured in about five seconds during enrollment.' },
  { value: '10–100×', label: 'Faster matching', detail: 'FAISS vector search replaces linear scans.' },
  { value: '3', label: 'Role portals', detail: 'Admin, moderator, and student or faculty views.' },
];

const FAQ_ITEMS = [
  {
    question: 'What is FaceTrack?',
    answer:
      'FaceTrack is a facial recognition attendance platform for NU Dasma. It logs Time In and Time Out records from two camera streams and gives students, faculty, moderators, and administrators a shared view of attendance.',
  },
  {
    question: 'Who can create an account?',
    answer:
      'Registration is limited to official NU Dasma email addresses. College students use @students.nu-dasma.edu.ph, senior high students use @shs.nu-dasma.edu.ph, and faculty or staff use @nu-dasma.edu.ph. The email domain selects the right account type automatically.',
  },
  {
    question: 'How are Time In and Time Out recorded?',
    answer:
      'The recognition station runs a Time In camera and a Time Out camera at the same time. Each match is checked against your attendance state before a record is written, so the same scan cannot be logged twice.',
  },
  {
    question: 'What happens if someone holds up a photo or a phone?',
    answer:
      'Liveness and anti spoofing checks run before a face is accepted. Distance thresholds reject small or low quality captures, and suspicious attempts are recorded as security alerts for staff to review.',
  },
  {
    question: 'Can I see my own attendance records?',
    answer:
      'Yes. Students and faculty get a personal dashboard with today’s Time In and Time Out, attendance rate, weekly presence, full history, filters, and notifications.',
  },
  {
    question: 'Who manages users and records?',
    answer:
      'Moderators manage college and senior high users, attendance logs, analytics, and archives. Administrators also manage faculty, guests, moderators, courses, strands, and departments.',
  },
  {
    question: 'Do I need to install an app?',
    answer:
      'No. FaceTrack runs in the browser on a laptop, tablet, or phone. You only need a camera for the guided face enrollment step during registration.',
  },
];

const LandingPage = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [litWords, setLitWords] = useState<boolean[]>(() => TAGLINE_WORDS.map(() => false));
  const pageRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  // Mobile menu: lock the page and close on Escape.
  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  // Section reveals, once per section.
  useEffect(() => {
    const nodes = pageRef.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!nodes || nodes.length === 0) return;

    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window)
    ) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  // Tagline: each word lights up when it crosses its own trigger line.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      setLitWords(TAGLINE_WORDS.map(() => true));
      return;
    }

    const observers: IntersectionObserver[] = [];
    const lastIndex = Math.max(1, TAGLINE_WORDS.length - 1);

    wordRefs.current.forEach((word, index) => {
      if (!word) return;

      const bottomInset = Math.round(window.innerHeight * (0.46 + (index / lastIndex) * 0.34));
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            setLitWords((previous) => {
              if (previous[index]) return previous;
              const next = [...previous];
              next[index] = true;
              return next;
            });
            observer.disconnect();
          });
        },
        { rootMargin: `0px 0px -${bottomInset}px 0px`, threshold: 0 }
      );

      observer.observe(word);
      observers.push(observer);
    });

    return () => observers.forEach((observer) => observer.disconnect());
  }, []);

  return (
    <div className="landing-page" ref={pageRef}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      {/* Floating navigation */}
      <header className="lp-nav-wrap">
        <nav className="lp-nav" aria-label="Primary">
          <Brand to="/" />

          <ul className="lp-nav-links">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>

          <div className="lp-nav-actions">
            <ThemeToggle />
            <Link to="/login" className="lp-nav-signin">
              Sign in
            </Link>
            <Link to="/register" className="lp-btn lp-btn-primary lp-btn-sm lp-nav-cta">
              Create account
              <ArrowRight size={15} />
            </Link>
            <button
              type="button"
              className="lp-menu-toggle"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="lp-mobile-menu"
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </nav>
      </header>

      {/* Full height mobile menu */}
      <div
        id="lp-mobile-menu"
        className={`lp-mobile-menu ${menuOpen ? 'is-open' : ''}`}
        aria-hidden={!menuOpen}
      >
        <div className="lp-mobile-menu-inner">
          <p className="lp-mobile-menu-label">Explore FaceTrack</p>
          <ul>
            {NAV_LINKS.map((link, index) => (
              <li key={link.href} style={{ transitionDelay: menuOpen ? `${80 + index * 60}ms` : '0ms' }}>
                <a href={link.href} onClick={() => setMenuOpen(false)}>
                  {link.label}
                  <ArrowUpRight size={20} />
                </a>
              </li>
            ))}
          </ul>
          <div className="lp-mobile-menu-actions">
            <Link to="/login" className="lp-btn lp-btn-secondary lp-btn-lg" onClick={() => setMenuOpen(false)}>
              Sign in
            </Link>
            <Link to="/register" className="lp-btn lp-btn-primary lp-btn-lg" onClick={() => setMenuOpen(false)}>
              Create account
              <ArrowRight size={18} />
            </Link>
          </div>
          <p className="lp-mobile-menu-note">
            Built for NU Dasma students, faculty, and administrators.
          </p>
        </div>
      </div>

      <main id="main">
        {/* Hero */}
        <section className="lp-hero">
          <div className="lp-hero-inner">
            <div className="lp-hero-copy">
              <span className="lp-eyebrow">
                <span className="lp-eyebrow-icon">
                  <ScanFace size={14} />
                </span>
                Campus attendance, without the roll call
              </span>

              <h1 className="lp-title">
                Every arrival,
                <br />
                accounted for.
              </h1>

              <p className="lp-sub">
                FaceTrack turns one glance into a verified Time In or Time Out. Built for NU Dasma,
                it gives students, faculty, and administrators one calm source of truth for who is
                on campus.
              </p>

              <div className="lp-cta-row">
                <Link to="/login" className="lp-btn lp-btn-primary lp-btn-lg">
                  Sign in to FaceTrack
                  <ArrowRight size={18} />
                </Link>
                <a href="#how-it-works" className="lp-btn lp-btn-secondary lp-btn-lg">
                  See how it works
                </a>
              </div>

              <div className="lp-hero-proof">
                <span className="lp-proof-badge">
                  <GraduationCap size={15} />
                  NU Dasma
                </span>
                <span>Works with official campus email addresses. No app install needed.</span>
              </div>
            </div>

            <div className="lp-hero-visual" aria-hidden="true">
              <div className="lp-preview-glow" />
              <div className="lp-preview">
                <div className="lp-preview-bar">
                  <div className="lp-preview-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="lp-preview-url">
                    <Lock size={11} />
                    app.facetrack.edu/dashboard
                  </div>
                  <span className="lp-preview-sample">Sample workspace</span>
                </div>

                <div className="lp-preview-app">
                  <aside className="lp-preview-side">
                    <div className="lp-preview-side-brand">
                      <span className="lp-mini-mark">
                        <ScanFace size={14} />
                      </span>
                      <span>FaceTrack</span>
                    </div>
                    <div className="lp-preview-side-group">
                      <span className="lp-mini-label">Workspace</span>
                      <span className="lp-mini-nav is-active">
                        <Activity size={14} />
                        Dashboard
                      </span>
                      <span className="lp-mini-nav">
                        <BarChart3 size={14} />
                        Overview
                      </span>
                      <span className="lp-mini-nav">
                        <Users size={14} />
                        People
                      </span>
                      <span className="lp-mini-nav">
                        <Bell size={14} />
                        Alerts
                      </span>
                    </div>
                    <div className="lp-preview-side-card">
                      <span className="lp-preview-side-card-label">Status</span>
                      <strong>Systems ready</strong>
                      <span className="lp-preview-side-card-meta">2 of 2 cameras online</span>
                    </div>
                  </aside>

                  <div className="lp-preview-main">
                    <div className="lp-preview-head">
                      <div>
                        <span className="lp-preview-kicker">Saturday, December 26</span>
                        <h2>Attendance overview</h2>
                      </div>
                      <span className="lp-live-pill">
                        <span className="lp-pulse-dot" />
                        Live
                      </span>
                    </div>

                    <div className="lp-preview-stats">
                      <div className="lp-preview-stat">
                        <span>Present today</span>
                        <strong>1,284</strong>
                        <small>
                          <span className="lp-up">+4.2%</span> vs last Saturday
                        </small>
                      </div>
                      <div className="lp-preview-stat">
                        <span>Attendance rate</span>
                        <strong>91.6%</strong>
                        <div className="lp-mini-progress">
                          <span style={{ width: '91.6%' }} />
                        </div>
                      </div>
                      <div className="lp-preview-stat lp-preview-stat-dark">
                        <span>Security status</span>
                        <strong>Secure</strong>
                        <small>No active alerts</small>
                      </div>
                    </div>

                    <div className="lp-preview-grid">
                      <div className="lp-preview-card lp-preview-feed">
                        <div className="lp-preview-card-head">
                          <strong>Live attendance</strong>
                          <span className="lp-tag-green">Real time</span>
                        </div>
                        <div className="lp-feed-row">
                          <span className="lp-feed-avatar">MS</span>
                          <div className="lp-feed-name">
                            <strong>Maria Santos</strong>
                            <small>BS Computer Science</small>
                          </div>
                          <span className="lp-tag-green">Time In</span>
                        </div>
                        <div className="lp-feed-row">
                          <span className="lp-feed-avatar lp-feed-avatar-alt">JR</span>
                          <div className="lp-feed-name">
                            <strong>Jose Reyes</strong>
                            <small>Faculty · CCS</small>
                          </div>
                          <span className="lp-tag-green">Time In</span>
                        </div>
                        <div className="lp-feed-row">
                          <span className="lp-feed-avatar lp-feed-avatar-warm">AC</span>
                          <div className="lp-feed-name">
                            <strong>Ana Cruz</strong>
                            <small>STEM · Grade 12</small>
                          </div>
                          <span className="lp-tag-green">Time In</span>
                        </div>
                      </div>

                      <div className="lp-preview-card lp-preview-chart">
                        <div className="lp-preview-card-head">
                          <strong>Weekly rhythm</strong>
                          <span className="lp-tag-muted">Attendance</span>
                        </div>
                        <div className="lp-bars">
                          {[56, 74, 68, 88, 96, 82, 48].map((height, index) => (
                            <div className="lp-bar-col" key={index}>
                              <span
                                className={`lp-bar ${index === 4 ? 'is-peak' : ''}`}
                                style={{ height: `${height}%` }}
                              />
                              <small>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</small>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lp-float lp-float-match">
                <span className="lp-float-icon">
                  <Check size={15} />
                </span>
                <div>
                  <strong>Face matched</strong>
                  <small>Time In recorded · 8:02 AM</small>
                </div>
              </div>

              <div className="lp-float lp-float-camera">
                <span className="lp-float-icon lp-float-icon-soft">
                  <Camera size={15} />
                </span>
                <div>
                  <strong>Two cameras online</strong>
                  <small>Time In · Time Out</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Real capability metrics */}
        <section className="lp-metrics" aria-label="Platform facts">
          <div className="lp-metrics-inner">
            {METRICS.map((metric) => (
              <div className="lp-metric" key={metric.label}>
                <span className="lp-metric-value">{metric.value}</span>
                <div>
                  <strong>{metric.label}</strong>
                  <p>{metric.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Tagline reveal */}
        <section className="lp-tagline" aria-label="FaceTrack in one line">
          <div className="lp-tagline-inner">
            <p className="lp-tagline-label">The whole idea</p>
            <h2 className="lp-tagline-text">
              {TAGLINE_WORDS.map((word, index) => (
                <span
                  key={`${word}-${index}`}
                  ref={(node) => {
                    wordRefs.current[index] = node;
                  }}
                  className={`lp-tagline-word ${litWords[index] ? 'is-lit' : ''}`}
                >
                  {word}{' '}
                </span>
              ))}
            </h2>
          </div>
        </section>

        {/* Product bento */}
        <section className="lp-section lp-product" id="product">
          <div className="lp-section-inner">
            <div className="lp-section-head" data-reveal>
              <span className="lp-kicker">One system, every angle</span>
              <h2 className="lp-section-title">Built for the rhythm of campus life.</h2>
              <p className="lp-section-copy">
                From the gate to the classroom, FaceTrack keeps every arrival organized and every
                record easy to trust.
              </p>
            </div>

            <div className="lp-bento">
              <article className="lp-feature lp-feature-wide" data-reveal>
                <div className="lp-feature-copy">
                  <span className="lp-feature-icon">
                    <Camera size={20} />
                  </span>
                  <h3>Two cameras, one flow.</h3>
                  <p>
                    A Time In stream and a Time Out stream run at the same time. State checks stop
                    duplicate logs, so the record matches what actually happened.
                  </p>
                </div>
                <div className="lp-dual-camera">
                  <div className="lp-camera-panel">
                    <div className="lp-camera-panel-head">
                      <span>Camera 01</span>
                      <span className="lp-tag-green">Time In</span>
                    </div>
                    <div className="lp-scan-frame">
                      <ScanFace size={42} />
                      <span className="lp-scan-corner tl" />
                      <span className="lp-scan-corner tr" />
                      <span className="lp-scan-corner bl" />
                      <span className="lp-scan-corner br" />
                    </div>
                    <div className="lp-camera-status">
                      <span className="lp-pulse-dot" />
                      Matching live
                    </div>
                  </div>
                  <div className="lp-camera-panel lp-camera-panel-alt">
                    <div className="lp-camera-panel-head">
                      <span>Camera 02</span>
                      <span className="lp-tag-indigo">Time Out</span>
                    </div>
                    <div className="lp-scan-frame">
                      <ScanFace size={42} />
                      <span className="lp-scan-corner tl" />
                      <span className="lp-scan-corner tr" />
                      <span className="lp-scan-corner bl" />
                      <span className="lp-scan-corner br" />
                    </div>
                    <div className="lp-camera-status">
                      <Clock size={13} />
                      Ready for dismissal
                    </div>
                  </div>
                </div>
              </article>

              <article className="lp-feature lp-feature-liveness" data-reveal>
                <span className="lp-feature-icon">
                  <ShieldCheck size={20} />
                </span>
                <h3>Liveness you can lean on.</h3>
                <p>
                  Spoof checks and distance thresholds run before a match is accepted, then flag
                  anything unusual for review.
                </p>
                <ul className="lp-check-list">
                  <li>
                    <Check size={15} />
                    Photo and replay rejection
                  </li>
                  <li>
                    <Check size={15} />
                    Confidence weighted voting
                  </li>
                  <li>
                    <Check size={15} />
                    Capture saved with each alert
                  </li>
                </ul>
              </article>

              <article className="lp-feature lp-feature-roles" data-reveal>
                <span className="lp-feature-icon">
                  <Layers size={20} />
                </span>
                <h3>A dashboard for every role.</h3>
                <p>Each person sees exactly what their day needs, from a personal history to a campus wide view.</p>
                <div className="lp-role-stack">
                  <div className="lp-role">
                    <span className="lp-role-avatar">
                      <ShieldCheck size={15} />
                    </span>
                    <div>
                      <strong>Admin</strong>
                      <small>Every group, metadata, and archive</small>
                    </div>
                  </div>
                  <div className="lp-role">
                    <span className="lp-role-avatar lp-role-avatar-sky">
                      <Users size={15} />
                    </span>
                    <div>
                      <strong>Moderator</strong>
                      <small>College and senior high operations</small>
                    </div>
                  </div>
                  <div className="lp-role">
                    <span className="lp-role-avatar lp-role-avatar-green">
                      <GraduationCap size={15} />
                    </span>
                    <div>
                      <strong>Student or faculty</strong>
                      <small>Today, history, and notifications</small>
                    </div>
                  </div>
                </div>
              </article>

              <article className="lp-feature lp-feature-analytics lp-feature-wide" data-reveal>
                <div className="lp-feature-copy">
                  <span className="lp-feature-icon">
                    <BarChart3 size={20} />
                  </span>
                  <h3>Numbers that explain the day.</h3>
                  <p>
                    Monthly trends, peak hours, and a weekday heatmap show when campus is busiest
                    and where attendance needs a closer look.
                  </p>
                </div>
                <div className="lp-mini-analytics" aria-hidden="true">
                  <div className="lp-mini-analytics-head">
                    <span>Peak attendance</span>
                    <span className="lp-tag-muted">Mon to Fri</span>
                  </div>
                  <div className="lp-heatmap">
                    {[
                      [0, 1, 2, 3, 2, 1, 2, 3, 2, 1, 0, 0],
                      [0, 2, 3, 3, 1, 1, 2, 2, 3, 2, 1, 0],
                      [1, 2, 3, 2, 2, 1, 3, 3, 2, 1, 1, 0],
                      [0, 1, 2, 3, 3, 2, 2, 3, 3, 2, 1, 0],
                      [0, 2, 2, 2, 1, 1, 2, 2, 2, 1, 0, 0],
                    ].map((row, rowIndex) => (
                      <div className="lp-heatmap-row" key={rowIndex}>
                        <span>{['M', 'T', 'W', 'T', 'F'][rowIndex]}</span>
                        {row.map((level, cellIndex) => (
                          <i key={cellIndex} data-level={level} />
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="lp-heatmap-legend">
                    <span>Quiet</span>
                    <div>
                      <i data-level="0" />
                      <i data-level="1" />
                      <i data-level="2" />
                      <i data-level="3" />
                    </div>
                    <span>Busy</span>
                  </div>
                </div>
              </article>

              <article className="lp-feature lp-feature-enroll" data-reveal>
                <span className="lp-feature-icon">
                  <Sparkles size={20} />
                </span>
                <h3>Enrollment that takes a minute.</h3>
                <p>A guided five step signup checks your campus email and captures a clean face profile.</p>
                <div className="lp-mini-steps">
                  {['Account', 'Name', 'Email', 'Program', 'Face scan'].map((step, index) => (
                    <div className="lp-mini-step" key={step}>
                      <span>{index + 1}</span>
                      <strong>{step}</strong>
                      {index < 4 && <i />}
                    </div>
                  ))}
                </div>
              </article>

              <article className="lp-feature lp-feature-alerts" data-reveal>
                <span className="lp-feature-icon">
                  <AlertTriangle size={20} />
                </span>
                <h3>Alerts when it matters.</h3>
                <p>Suspicious scans become security alerts with the capture, severity, and AI notes attached.</p>
                <div className="lp-alert-demo">
                  <div className="lp-alert-demo-head">
                    <span className="lp-alert-badge">Review</span>
                    <small>Just now</small>
                  </div>
                  <strong>Unusual scan at Time In</strong>
                  <p>Capture flagged by the liveness check. Confirm or resolve from the dashboard.</p>
                  <div className="lp-alert-demo-actions">
                    <span>View analysis</span>
                    <span className="lp-alert-resolve">Resolve</span>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="lp-section lp-how" id="how-it-works">
          <div className="lp-section-inner">
            <div className="lp-section-head" data-reveal>
              <span className="lp-kicker">How it works</span>
              <h2 className="lp-section-title">From first sign in to first scan.</h2>
              <p className="lp-section-copy">
                Three small steps. After that, attendance simply happens as people arrive.
              </p>
            </div>

            <div className="lp-steps">
              <article className="lp-step" data-reveal>
                <div className="lp-step-top">
                  <span className="lp-step-number">01</span>
                  <span className="lp-step-icon">
                    <Mail size={20} />
                  </span>
                </div>
                <h3>Create your account</h3>
                <p>
                  Register with your NU Dasma email. We verify the address, detect whether you are
                  college, senior high, or faculty, and ask for your program details.
                </p>
                <span className="lp-step-note">Takes about one minute</span>
              </article>

              <article className="lp-step" data-reveal>
                <div className="lp-step-top">
                  <span className="lp-step-number">02</span>
                  <span className="lp-step-icon">
                    <ScanFace size={20} />
                  </span>
                </div>
                <h3>Enroll your face</h3>
                <p>
                  A guided webcam capture collects 50 frames in about five seconds. Good lighting
                  and a centered face are all you need.
                </p>
                <span className="lp-step-note">Camera permission required</span>
              </article>

              <article className="lp-step" data-reveal>
                <div className="lp-step-top">
                  <span className="lp-step-number">03</span>
                  <span className="lp-step-icon">
                    <Clock size={20} />
                  </span>
                </div>
                <h3>Walk in. You are marked present.</h3>
                <p>
                  The recognition station logs your Time In or Time Out, and your dashboard updates
                  right away with the time and status.
                </p>
                <span className="lp-step-note">No queues, no roll calls</span>
              </article>
            </div>

            <div className="lp-how-cta" data-reveal>
              <Link to="/register" className="lp-btn lp-btn-primary lp-btn-lg">
                Create your account
                <ArrowRight size={18} />
              </Link>
              <span>Already enrolled? <Link to="/login">Sign in instead</Link></span>
            </div>
          </div>
        </section>

        {/* Security */}
        <section className="lp-section lp-security" id="security">
          <div className="lp-section-inner">
            <div className="lp-security-card" data-reveal>
              <div className="lp-security-copy">
                <span className="lp-kicker lp-kicker-light">Security and privacy</span>
                <h2 className="lp-section-title">Built to notice what does not belong.</h2>
                <p className="lp-section-copy">
                  Attendance data is sensitive. FaceTrack keeps access scoped, verifies every
                  enrollment, and makes unusual activity easy to review.
                </p>

                <ul className="lp-security-list">
                  <li>
                    <span><ShieldCheck size={17} /></span>
                    <div>
                      <strong>Liveness before identity</strong>
                      <p>Captures are checked for depth and distance before they can become a record.</p>
                    </div>
                  </li>
                  <li>
                    <span><Mail size={17} /></span>
                    <div>
                      <strong>Verified campus accounts</strong>
                      <p>Only official NU Dasma email domains can finish registration.</p>
                    </div>
                  </li>
                  <li>
                    <span><Lock size={17} /></span>
                    <div>
                      <strong>Scoped by role</strong>
                      <p>Students see their own history. Moderators and admins see only what their role allows.</p>
                    </div>
                  </li>
                  <li>
                    <span><AlertTriangle size={17} /></span>
                    <div>
                      <strong>Alerts with context</strong>
                      <p>Each flagged scan carries a snapshot, camera source, severity, and plain language analysis.</p>
                    </div>
                  </li>
                </ul>
              </div>

              <div className="lp-security-visual" aria-hidden="true">
                <div className="lp-security-badge">
                  <span className="lp-security-badge-icon">
                    <ShieldCheck size={22} />
                  </span>
                  <div>
                    <strong>All clear</strong>
                    <small>0 unresolved alerts</small>
                  </div>
                  <span className="lp-tag-green">Secure</span>
                </div>

                <div className="lp-security-feed">
                  <div className="lp-security-feed-head">
                    <span>Recent scans</span>
                    <span>Confidence</span>
                  </div>
                  <div className="lp-security-feed-row">
                    <span className="lp-feed-avatar">MS</span>
                    <div>
                      <strong>Maria Santos</strong>
                      <small>Time In · Camera 01</small>
                    </div>
                    <span className="lp-confidence">
                      <i style={{ width: '94%' }} />
                    </span>
                    <strong>94%</strong>
                  </div>
                  <div className="lp-security-feed-row">
                    <span className="lp-feed-avatar lp-feed-avatar-alt">JR</span>
                    <div>
                      <strong>Jose Reyes</strong>
                      <small>Time In · Camera 01</small>
                    </div>
                    <span className="lp-confidence">
                      <i style={{ width: '91%' }} />
                    </span>
                    <strong>91%</strong>
                  </div>
                  <div className="lp-security-feed-row">
                    <span className="lp-feed-avatar lp-feed-avatar-warm">AC</span>
                    <div>
                      <strong>Ana Cruz</strong>
                      <small>Time In · Camera 01</small>
                    </div>
                    <span className="lp-confidence">
                      <i style={{ width: '97%' }} />
                    </span>
                    <strong>97%</strong>
                  </div>
                </div>

                <div className="lp-security-note">
                  <span className="lp-security-note-icon">
                    <ShieldCheck size={16} />
                  </span>
                  <div>
                    <strong>Flagged scans never become attendance records.</strong>
                    <p>They wait as alerts until a moderator or admin resolves them.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="lp-section lp-faq" id="faq">
          <div className="lp-section-inner lp-faq-layout">
            <div className="lp-faq-intro" data-reveal>
              <span className="lp-kicker">Questions, answered</span>
              <h2 className="lp-section-title">Everything you might ask before your first scan.</h2>
              <p className="lp-section-copy">
                Still unsure about something? Reach the team at{' '}
                <a href="mailto:teamjarvis.technologies@gmail.com">teamjarvis.technologies@gmail.com</a>.
              </p>
            </div>

            <div className="lp-faq-list" data-reveal>
              {FAQ_ITEMS.map((item, index) => (
                <details className="lp-faq-item" key={item.question} open={index === 0}>
                  <summary>
                    <span>{item.question}</span>
                    <ChevronDown size={18} />
                  </summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="lp-section lp-final">
          <div className="lp-section-inner">
            <div className="lp-final-card" data-reveal>
              <div className="lp-final-copy">
                <span className="lp-kicker lp-kicker-light">Your next arrival</span>
                <h2 className="lp-section-title">Ready to stop calling names?</h2>
                <p>
                  Create your FaceTrack account today. Your first Time In is one enrollment away.
                </p>
              </div>
              <div className="lp-final-actions">
                <Link to="/register" className="lp-btn lp-btn-light lp-btn-lg">
                  Create your account
                  <ArrowRight size={18} />
                </Link>
                <Link to="/login" className="lp-btn lp-btn-dark-ghost lp-btn-lg">
                  Sign in
                </Link>
              </div>
              <div className="lp-final-orbit" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-brand">
            <Brand to="/" />
            <p>Smart campus attendance for NU Dasma. Built by Team Jarvis.</p>
          </div>

          <div className="lp-footer-col">
            <strong>Product</strong>
            <a href="#product">Product tour</a>
            <a href="#how-it-works">How it works</a>
            <a href="#security">Security</a>
            <a href="#faq">FAQ</a>
          </div>

          <div className="lp-footer-col">
            <strong>Account</strong>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Create account</Link>
            <Link to="/forgot-password">Reset password</Link>
          </div>

          <div className="lp-footer-col">
            <strong>More</strong>
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms of service</Link>
            <a href="mailto:teamjarvis.technologies@gmail.com">Contact support</a>
          </div>
        </div>

        <div className="lp-footer-bottom">
          <span>© {new Date().getFullYear()} FaceTrack. All rights reserved.</span>
          <span>Team Jarvis · NU Dasma</span>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
