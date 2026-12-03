import React, { useState, useEffect } from 'react';
import { auth, googleProvider, functions } from '../firebase';
import { signInWithEmailAndPassword, signInWithCustomToken, signInWithPopup, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { isNative } from '../utils/native';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Segmented from '../ui/Segmented';
import PhoneField from '../ui/PhoneField';
import { Field, TextInput } from '../ui/Field';
import { controlClass } from '../ui/styles';

// Sign-in fields are a little taller than the app's.
const INPUT = 'text-base py-2.5';
const LABEL = 'block text-sm font-semibold mb-1.5';
const PRIMARY = 'w-full font-semibold py-2.5 text-base';
const METHODS = [{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Phone number' }];

// Firebase reports a wrong password, an unknown email and an account with no password alike
// as invalid-credential, so the message has to cover all three.
function emailErrorMessage(err) {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return "That email and password don't match, or there's no account for this email.";
    case 'auth/invalid-email': return "That doesn't look like an email address.";
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/user-disabled': return 'This account has been switched off. Contact the school office.';
    case 'auth/network-request-failed': return 'No connection. Check your internet and try again.';
    default: return "Couldn't sign you in. Check your connection and try again.";
  }
}

// The server answers a wrong, expired or used-up code (and a number it won't send to) with the
// same invalid-argument, so nothing leaks about who can sign in.
function codeErrorMessage(err) {
  switch (err?.code) {
    case 'functions/permission-denied': return 'This account has been switched off. Contact the school office.';
    case 'functions/invalid-argument': return "That code didn't work. It may be wrong, expired or used too many times. Send a new code, and if none arrives this number isn't set up for sign-in.";
    default: return "Couldn't sign you in. Check your connection and try again.";
  }
}

const RESEND_SECONDS = 30;

export default function Login() {
  const [method, setMethod] = useState('email');
  const [error, setError] = useState(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // Phone sign-in: a code sent on Arattai (requestTeacherCode / verifyTeacherCode; the server
  // decides from the number whether this is staff or a parent).
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const chooseMethod = (m) => {
    setMethod(m);
    setError(null);
  };

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(emailErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = async (e) => {
    e?.preventDefault();
    if (!phone.trim() || busy || wait > 0) return;
    setBusy(true);
    setError(null);
    try {
      await httpsCallable(functions, 'requestTeacherCode')({ phone: phone.trim() });
      setCodeSent(true);
      setCode('');
      setWait(RESEND_SECONDS);
    } catch (err) {
      console.error('Requesting a sign-in code failed', err);
      setError("Couldn't send the code. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await httpsCallable(functions, 'verifyTeacherCode')({ phone: phone.trim(), code: code.trim() });
      await signInWithCustomToken(auth, data.token);
    } catch (err) {
      setError(codeErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeNumber = () => {
    setCodeSent(false);
    setCode('');
    setError(null);
  };

  const handleGoogleLogin = async () => {
    setError(null);
    try {
      if (isNative) {
        // Popups can't open inside the iOS app: sign in with the native Google SDK,
        // then hand its token to the JS SDK so the rest of the app is unchanged.
        const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
        const result = await FirebaseAuthentication.signInWithGoogle();
        await signInWithCredential(auth, GoogleAuthProvider.credential(result.credential?.idToken, result.credential?.accessToken));
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (err) {
      // Closing the Google sheet isn't an error worth showing.
      if (isNative && /cancel/i.test(err?.message || '')) return;
      setError(err.message);
    }
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center p-4 bg-brand-bg text-brand-text transition-colors duration-300">
      <div className="w-full max-w-md p-6 sm:p-8 bg-brand-card border border-brand-card-border rounded-2xl shadow-lg transition-colors duration-300">
        <div className="flex justify-center mb-6">
          <img src="/logo-white.png" alt="Abhishri Logo" className="h-16 object-contain hidden dark:block" />
          <img src="/logo-coral.png" alt="Abhishri Logo" className="h-16 object-contain block dark:hidden" />
        </div>
        <h1 className="text-2xl font-bold text-center mb-6">Sign in</h1>

        {error && <Alert tone="error" className="mb-5">{error}</Alert>}

        <Button onClick={handleGoogleLogin} className="w-full gap-3 font-semibold py-2.5 text-base">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
          Continue with Google
        </Button>

        <div className="my-5 flex items-center gap-4">
          <div className="flex-1 h-px bg-brand-card-border"></div>
          <span className="text-brand-text-dim text-xs font-semibold uppercase tracking-wider">or</span>
          <div className="flex-1 h-px bg-brand-card-border"></div>
        </div>

        <Segmented options={METHODS} value={method} onChange={chooseMethod} ariaLabel="Sign in with" fill className="mb-5 mask-none" />

        {method === 'email' ? (
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <Field label="Email" look="form" labelClassName={LABEL}>
              <TextInput type="email" autoComplete="email" value={email} onChange={setEmail} className={INPUT} placeholder="name@abhishriacademy.in" required />
            </Field>
            <Field label="Password" look="form" labelClassName={LABEL}>
              <TextInput type="password" autoComplete="current-password" value={password} onChange={setPassword} className={INPUT} placeholder="••••••••" required />
            </Field>
            <Button type="submit" variant="primary" loading={loading} className={PRIMARY}>
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        ) : (
          <form onSubmit={codeSent ? verifyCode : sendCode} className="space-y-4">
            <PhoneField label="Phone number" value={phone} onChange={setPhone} required look="form" labelClassName={LABEL} placeholder="+91 98765 43210" inputClassName={`w-full ${controlClass} ${INPUT} ${codeSent ? 'opacity-60' : ''}`} />
            {codeSent ? (
              <>
                <Alert tone="success">If this number is set up for sign-in, we've sent a code on Arattai.</Alert>
                <Field label="6-digit code" look="form" labelClassName={LABEL}>
                  <TextInput type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(v) => setCode(v.replace(/\D/g, ''))} className={`${INPUT} tracking-widest`} placeholder="123456" required />
                </Field>
                <Button type="submit" variant="primary" disabled={code.length !== 6} loading={busy} className={PRIMARY}>
                  {busy ? 'Signing in...' : 'Sign in'}
                </Button>
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={sendCode} disabled={busy || wait > 0} className="flex-1">
                    {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
                  </Button>
                  <Button variant="ghost" onClick={changeNumber} className="flex-1">Change number</Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-brand-text-dim">We'll send a 6-digit code to this number on Arattai.</p>
                <Button type="submit" variant="primary" loading={busy} className={PRIMARY}>
                  {busy ? 'Sending...' : 'Send code'}
                </Button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
