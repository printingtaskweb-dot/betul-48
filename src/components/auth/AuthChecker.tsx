import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

interface AuthCheckerProps {
  children: React.ReactNode;
}

const AUTH_REQUIRED_PATHS = ['/profile'];

export const AuthChecker: React.FC<AuthCheckerProps> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const requiresAuth = AUTH_REQUIRED_PATHS.some((path) =>
    location.pathname.startsWith(path)
  );

  useEffect(() => {
    if (loading) return;

    // Guest browsing, complaint submission (/complaint/new, /department/green),
    // tracking (/track), news (/news), and callbacks (/callback) are public on both Web and APK.
    // Personal profile settings (/profile) and role-guarded dashboards remain protected.
    if (!user && requiresAuth) {
      navigate('/auth', { replace: true, state: { from: location.pathname } });
    }
  }, [user, loading, requiresAuth, location.pathname, navigate]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--theme-bg, #F6F1F1)',
          color: 'var(--theme-primary, #146C94)',
          fontWeight: 800,
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 48,
              height: 48,
              border: '4px solid #e2e8f0',
              borderTopColor: '#146C94',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto 16px',
            }}
          />
          <div>Loading Betul Nagar…</div>
        </div>
        <style>{`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  if (!user && requiresAuth) {
    return null;
  }

  return <>{children}</>;
};

export default AuthChecker;
