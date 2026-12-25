import { Link } from 'react-router-dom';
import { ArrowRight, Compass } from 'lucide-react';
import Brand from '../../components/BrandMark';
import ThemeToggle from '../../components/ThemeToggle';
import './StaticPage.css';

const NotFoundPage = () => {
  return (
    <div className="static-page not-found-page">
      <header className="static-header">
        <div className="static-header-inner">
          <Brand to="/" />
          <nav className="static-nav" aria-label="Account links">
            <ThemeToggle />
            <Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>
          </nav>
        </div>
      </header>

      <main className="not-found-main">
        <div className="not-found-card">
          <span className="not-found-icon">
            <Compass size={24} />
          </span>
          <p className="not-found-code">404</p>
          <h1>This page is not on the map.</h1>
          <p>
            The link may be old, or the address may have a typo. Head back to the home page or sign
            in to your workspace.
          </p>
          <div className="not-found-actions">
            <Link to="/" className="btn btn-primary btn-lg">
              Back to home
              <ArrowRight size={17} />
            </Link>
            <Link to="/login" className="btn btn-secondary btn-lg">
              Sign in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default NotFoundPage;
