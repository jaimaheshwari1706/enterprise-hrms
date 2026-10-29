import { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Loader2, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { loginWithGoogle, loginWithMicrosoft } from '../../features/auth/authSlice';

function parseJwt(token) {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export default function OAuthCallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const [status, setStatus] = useState('processing'); // 'processing' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState(null);
  const [userInfo, setUserInfo] = useState(null);

  useEffect(() => {
    async function processOAuth() {
      // 1. Check hash and query parameters
      const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
      const queryParams = new URLSearchParams(location.search);

      const idToken = hashParams.get('id_token') || queryParams.get('id_token');
      const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
      const error = hashParams.get('error') || queryParams.get('error');

      if (error) {
        setStatus('error');
        setErrorMessage(`OAuth authentication error: ${error}`);
        return;
      }

      let email = null;
      let name = null;

      // Check if the server callback already extracted and passed email/name as query params
      const serverEmail = queryParams.get('email');
      const serverName = queryParams.get('name');

      if (serverEmail) {
        email = serverEmail;
        name = serverName || null;
      }

      // Try decoding id_token
      if (!email && idToken) {
        const decoded = parseJwt(idToken);
        if (decoded) {
          email = decoded.email;
          name = decoded.name || decoded.preferred_username;
        }
      }

      // If access_token exists, try fetching Google userinfo endpoint
      if (!email && accessToken) {
        try {
          const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const data = await res.json();
            email = data.email;
            name = data.name;
          }
        } catch {
          // ignore network failure
        }
      }

      const isMicrosoft = location.pathname.includes('microsoft') || queryParams.get('provider') === 'microsoft';
      const action = isMicrosoft ? loginWithMicrosoft : loginWithGoogle;

      if (email) {
        setUserInfo({ email, name });
        const result = await dispatch(action({ email, name, token: idToken || accessToken }));
        if (action.fulfilled.match(result)) {
          setStatus('success');
          setTimeout(() => {
            navigate('/dashboard', { replace: true });
          }, 800);
          return;
        } else {
          setStatus('error');
          setErrorMessage(result.payload || 'Failed to initialize authenticated session.');
          return;
        }
      }

      // If redirected with no payload or params
      setStatus('error');
      setErrorMessage(
        'Identity provider returned without token parameters. Please ensure your OAuth callback is permitted.'
      );
    }

    processOAuth();
  }, [location, dispatch, navigate]);

  // Fallback demo sign in helper in case Google console redirect URI is not yet configured for localhost
  const handleQuickLogin = async (email, name) => {
    setStatus('processing');
    const result = await dispatch(loginWithGoogle({ email, name }));
    if (loginWithGoogle.fulfilled.match(result)) {
      setStatus('success');
      navigate('/dashboard', { replace: true });
    } else {
      setStatus('error');
      setErrorMessage(result.payload || 'Failed to sign in.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#131314] text-white font-sans">
      <div className="w-full max-w-md rounded-3xl bg-[#1e1f20] border border-[#2d2e30] p-8 text-center shadow-2xl">
        {status === 'processing' && (
          <div className="flex flex-col items-center">
            <Loader2 className="h-10 w-10 text-emerald-400 animate-spin mb-4" />
            <h2 className="text-xl font-medium text-white">Verifying account credentials...</h2>
            <p className="mt-2 text-xs text-slate-400">
              Communicating with identity provider and creating your HRONE session.
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-400 mb-3" />
            <h2 className="text-xl font-bold text-white">Authentication Successful!</h2>
            <p className="mt-2 text-xs text-slate-300">
              Welcome back, <span className="font-semibold text-emerald-300">{userInfo?.name || userInfo?.email}</span>.
              Redirecting to workspace...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center">
            <AlertCircle className="h-12 w-12 text-rose-400 mb-3" />
            <h2 className="text-xl font-bold text-white">Sign-In Callback Notice</h2>
            <p className="mt-2 text-xs text-slate-300 bg-rose-950/40 border border-rose-900/60 p-3 rounded-xl text-left">
              {errorMessage}
            </p>

            <div className="mt-6 w-full space-y-3">
              <button
                type="button"
                onClick={() => handleQuickLogin('vaishaliubitech07@gmail.com', 'vaishali sharma')}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                <span>Continue as vaishali sharma (vaishaliubitech07@gmail.com)</span>
                <ArrowRight size={14} />
              </button>

              <Link
                to="/login"
                className="block text-xs text-slate-400 hover:text-white underline pt-1"
              >
                Return to Login Page
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
