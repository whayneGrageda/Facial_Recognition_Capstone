import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getErrorMessage } from '../../utils/errorHandler';
import AuthLayout from '../../components/AuthLayout';
import './LoginPage.css';

interface LoginLocationState {
  notice?: string;
}

const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, user } = useAuth();
  const notice = (location.state as LoginLocationState | null)?.notice;

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && user) {
      const roleRoutes: Record<string, string> = {
        admin: '/admin',
        moderator: '/moderator',
        student: '/user/dashboard',
        faculty: '/user/dashboard',
      };
      navigate(roleRoutes[user.role] || '/login', { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login({ email: formData.email, password: formData.password });
    } catch (err) {
      setError(getErrorMessage(err, 'We could not sign you in. Check your email and password, then try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (error) setError('');
  };

  return (
    <AuthLayout>
      <div className="login-panel">
        <div className="auth-header">
          <span className="auth-header-icon">
            <ShieldCheck size={20} />
          </span>
          <h1>Welcome back</h1>
          <p>Sign in to open your FaceTrack workspace and pick up where you left off.</p>
        </div>

        {notice && !error && (
          <div className="auth-alert auth-alert-success" role="status">
            <ShieldCheck size={17} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="auth-alert auth-alert-error" role="alert" id="login-error">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form login-form" noValidate>
          <div className="auth-field">
            <label htmlFor="email" className="form-label">
              Email address
            </label>
            <div className="auth-input-wrap has-icon">
              <Mail size={16} className="auth-input-icon" aria-hidden="true" />
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="form-input"
                placeholder="you@nu-dasma.edu.ph"
                autoComplete="username"
                autoFocus
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'login-error' : undefined}
              />
            </div>
          </div>

          <div className="auth-field">
            <div className="auth-field-row">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <Link to="/forgot-password" className="auth-field-link">
                Forgot password?
              </Link>
            </div>
            <div className="auth-input-wrap has-icon">
              <Lock size={16} className="auth-input-icon" aria-hidden="true" />
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                className="form-input"
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'login-error' : undefined}
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Signing in...
              </>
            ) : (
              <>
                Sign in
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <div className="auth-divider login-divider">New to FaceTrack?</div>

        <Link to="/register" className="btn btn-secondary auth-secondary">
          Create an account
        </Link>

        <p className="auth-footnote">
          <ShieldCheck size={14} />
          Accounts are tied to official NU Dasma email addresses and stay scoped to your role.
        </p>
      </div>
    </AuthLayout>
  );
};

export default LoginPage;
