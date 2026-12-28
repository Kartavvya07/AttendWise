import { useEffect, useState } from 'react';
import type React from 'react';
import { useAuth } from '@/src/context/AuthContext';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertCircle, LogIn, UserPlus } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'login' | 'register';
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-4 w-4">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.6-4.1 6v5h6.6c3.9-3.6 6.1-8.8 6.1-14.7Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4v-5.2H5.8a20 20 0 0 0 0 17.8l6.8-5.2Z" />
      <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15.1l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z" />
    </svg>
  );
}

export function AuthModal({ isOpen, onClose, defaultMode = 'login' }: AuthModalProps) {
  const { login, register, googleLogin, error, clearError } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [googleButtonElement, setGoogleButtonElement] = useState<HTMLDivElement | null>(null);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  useEffect(() => {
    if (!isOpen || !googleClientId || !googleButtonElement) return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;
    const mountButton = () => {
      const google = (window as any).google;
      if (cancelled || !google?.accounts?.id || !googleButtonElement) return;
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }: { credential: string }) => {
          setLocalError(null);
          setIsSubmitting(true);
          try {
            await googleLogin(credential);
            onClose();
          } catch (err: any) {
            setLocalError(err.message || 'Google sign-in failed');
          } finally {
            setIsSubmitting(false);
          }
        },
      });
      let renderedWidth = 0;
      const renderButton = () => {
        const width = Math.min(400, googleButtonElement.clientWidth);
        if (width <= 0 || width === renderedWidth) return;
        renderedWidth = width;
        google.accounts.id.renderButton(googleButtonElement, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width });
      };
      renderButton();
      resizeObserver = new ResizeObserver(renderButton);
      resizeObserver.observe(googleButtonElement);
    };
    if ((window as any).google?.accounts?.id) mountButton();
    else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = mountButton;
      script.onerror = () => setLocalError('Google sign-in could not load. Check your connection and try again.');
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
    };
  }, [isOpen, mode, googleClientId, googleButtonElement, googleLogin, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();
    setIsSubmitting(true);

    try {
      if (mode === 'register') {
        if (!displayName.trim()) {
          setLocalError('Please enter your name');
          setIsSubmitting(false);
          return;
        }
        await register(displayName, email, password);
      } else {
        await login(email, password);
      }
      onClose();
    } catch (err: any) {
      setLocalError(err.message || 'Authentication failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (newMode: 'login' | 'register') => {
    setMode(newMode);
    setLocalError(null);
    clearError();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            {mode === 'login' ? (
              <LogIn className="w-5 h-5 text-teal-800" />
            ) : (
              <UserPlus className="w-5 h-5 text-teal-800" />
            )}
            <DialogTitle className="text-xl">
              {mode === 'login' ? 'Sign In to AttendWise' : 'Create AttendWise Account'}
            </DialogTitle>
          </div>
          <DialogDescription>
            {mode === 'login'
              ? 'Enter your academic email and password to access your attendance vault.'
              : 'Sign up to safely track your college attendance and manage certificates.'}
          </DialogDescription>
        </DialogHeader>

        {(localError || error) && (
          <div role="alert" className="flex items-center gap-2 p-3 text-sm text-red-800 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{localError || error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="min-w-0 space-y-4 py-2 [&_input]:max-sm:h-11">
          {googleClientId ? (
            <>
              <div ref={setGoogleButtonElement} className="flex min-h-10 justify-center" />
              <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or use email<span className="h-px flex-1 bg-border" /></div>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" className="w-full gap-2" disabled>
                <GoogleMark />Continue with Google
              </Button>
              <p className="-mt-2 text-center text-xs text-muted-foreground">Google sign-in needs an OAuth client ID to be configured.</p>
              <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or use email<span className="h-px flex-1 bg-border" /></div>
            </>
          )}
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-muted-foreground">Full Name</label>
              <Input id="auth-name"
                placeholder="Alex Johnson"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                autoComplete="name"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-muted-foreground">Email Address</label>
            <Input id="auth-email"
              type="email"
              placeholder="alex@college.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="text-xs font-medium text-muted-foreground">Password</label>
            <Input id="auth-password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            {mode === 'register' && (
              <p className="text-xs text-muted-foreground">Must be at least 8 characters.</p>
            )}
          </div>

          <Button type="submit" className="w-full mt-4" disabled={isSubmitting}>
            {isSubmitting
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </Button>
        </form>

        <div className="text-center pt-2 border-t text-sm text-muted-foreground">
          {mode === 'login' ? (
            <p>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                className="font-semibold text-teal-900 underline underline-offset-4"
                onClick={() => switchMode('register')}
              >
                Sign up
              </button>
            </p>
          ) : (
            <p>
              Already registered?{' '}
              <button
                type="button"
                className="font-semibold text-teal-900 underline underline-offset-4"
                onClick={() => switchMode('login')}
              >
                Sign in
              </button>
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
