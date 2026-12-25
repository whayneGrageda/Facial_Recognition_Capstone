import { Link } from 'react-router-dom';

interface BrandMarkProps {
  className?: string;
}

export const BrandMark = ({ className = '' }: BrandMarkProps) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M9.5 13V9.5h3.5M19 9.5h3.5V13M22.5 19v3.5H19M13 22.5H9.5V19"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="16" cy="14" r="3.4" stroke="currentColor" strokeWidth="2.2" />
    <path
      d="M11.8 22c.8-2.2 2.3-3.3 4.2-3.3s3.4 1.1 4.2 3.3"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

interface BrandProps {
  to?: string;
  tone?: 'dark' | 'light';
  compact?: boolean;
  subtitle?: string;
  className?: string;
}

const Brand = ({ to, tone = 'dark', compact = false, subtitle, className = '' }: BrandProps) => {
  const content = (
    <>
      <span className="brand-mark">
        <BrandMark />
      </span>
      {!compact && (
        <span className="brand-copy">
          <span className="brand-name">FaceTrack</span>
          {subtitle && <span className="brand-sub">{subtitle}</span>}
        </span>
      )}
    </>
  );

  const classes = `brand brand-${tone} ${className}`.trim();

  if (to) {
    return (
      <Link to={to} className={classes} aria-label="FaceTrack home">
        {content}
      </Link>
    );
  }

  return <div className={classes}>{content}</div>;
};

export default Brand;
