import React, { useState, useEffect } from 'react';
import { auth, googleProvider, functions, emailLinkSettings } from '../firebase';
import { signInWithEmailAndPassword, signInWithCustomToken, signInWithPopup, signInWithCredential, GoogleAuthProvider, sendPasswordResetEmail } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { isNative } from '../utils/native';
import { Mail, Lock, Phone, KeyRound } from 'lucide-react';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { controlClass } from '../ui/styles';

// Sign-in fields carry an icon at the left, and are a little taller than the app's.
const SIGN_IN_INPUT = `w-full ${controlClass} text-base py-2.5 pl-10`;
const SIGN_IN_LABEL = 'block text-sm font-semibold mb-2';
const PRIMARY = 'w-full font-semibold py-2.5 text-base';
const LINK = 'w-full font-semibold text-brand-primary! hover:text-brand-primary-hover!';

// Firebase's email/password errors, in words staff can act on. Firebase reports a wrong
// password, an unknown email and an account with no password alike as invalid-credential,
// so the message has to cover all three.
function passwordErrorMessage(err) {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return "That email and password don't match. If you haven't set a password yet, or forgot it, press \"First time here, or forgot your password?\" below. Gmail addresses can use the Google button instead.";
    case 'auth/invalid-email': return "That doesn't look like an email address.";
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes, or reset your password.';
    case 'auth/user-disabled': return 'This account has been switched off. Contact the school office.';
    case 'auth/network-request-failed': return 'No connection. Check your internet and try again.';
    default: return "Couldn't sign you in. Check your connection and try again.";
  }
}

const RESEND_SECONDS = 30;
const SENT_NOTE = 'If this number is set up for sign-in, a code is on its way on Arattai.';

export default function Login() {
  // Teachers can sign in with a code sent on Arattai (requestTeacherCode / verifyTeacherCode).
  const [teacherMode, setTeacherMode] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resetSentTo, setResetSentTo] = useState('');
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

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
      setError(err?.code === 'functions/permission-denied'
        ? 'This account has been switched off. Contact the school office.'
        : err?.code === 'functions/invalid-argument'
          ? "That code didn't work. Check it, or press \"Send a new code\"."
          : "Couldn't sign you in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const leaveTeacherMode = () => {
    setTeacherMode(false);
    setCodeSent(false);
    setCode('');
    setError(null);
  };

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(passwordErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // Being given access creates no sign-in account, so first make sure one exists for an
  // address on the access list (prepareStaffPasswordSetup), then have Firebase email the
  // link. Following it sets the password and confirms the email, which is what unlocks
  // the account. Same answer whatever the address, so this can't reveal who has access.
  const handlePasswordReset = async () => {
    const address = email.trim().toLowerCase();
    setError(null);
    setResetSentTo('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Type your email address above first, then press "First time here, or forgot your password?".');
      return;
    }
    setResetting(true);
    try {
      await httpsCallable(functions, 'prepareStaffPasswordSetup')({ email: address });
      await sendPasswordResetEmail(auth, address, emailLinkSettings);
      setResetSentTo(address);
    } catch (err) {
      console.error('Password reset failed', err);
      setError(err?.code === 'auth/too-many-requests'
        ? 'Too many emails sent. Wait a few minutes and try again.'
        : "Couldn't send the email. Check your connection and try again.");
    } finally {
      setResetting(false);
    }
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
      <div className="w-full max-w-md p-8 bg-brand-card border border-brand-card-border rounded-2xl shadow-lg transition-colors duration-300">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-8">
            <img src="/logo-white.png" alt="Abhishri Logo" className="h-20 object-contain hidden dark:block" />
            <img src="/logo-coral.png" alt="Abhishri Logo" className="h-20 object-contain block dark:hidden" />
          </div>
          <h2 className="text-2xl font-bold">Welcome to Abhishri</h2>
          <p className="text-brand-text-dim mt-2 text-sm">
            Sign in to your school workspace
          </p>
        </div>

        <>
            {error && (
              <Alert tone="error" className="mb-6">{error}</Alert>
            )}
            {resetSentTo && (
              <Alert tone="success" className="mb-6">
                If {resetSentTo} has access, we've emailed it a link. Open it, choose a password, and you'll be signed straight in. Check spam if it doesn't arrive in a few minutes.
              </Alert>
            )}

            {teacherMode ? (
              <form onSubmit={codeSent ? verifyCode : sendCode} className="space-y-5">
                <div>
                  <label htmlFor="login-phone" className={SIGN_IN_LABEL}>Mobile number</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={18} />
                    <input
                      id="login-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={codeSent}
                      autoComplete="tel"
                      className={SIGN_IN_INPUT}
                      placeholder="98765 43210"
                      required
                    />
                  </div>
                </div>
                {codeSent ? (
                  <>
                    <Alert tone="success">{SENT_NOTE}</Alert>
                    <div>
                      <label htmlFor="login-code" className={SIGN_IN_LABEL}>6-digit code</label>
                      <div className="relative">
                        <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={18} />
                        <input
                          id="login-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                          className={`${SIGN_IN_INPUT} tracking-widest`}
                          placeholder="123456"
                          required
                        />
                      </div>
                    </div>
                    <Button type="submit" variant="primary" disabled={code.length !== 6} loading={busy} className={PRIMARY}>
                      {busy ? 'Signing in...' : 'Sign In'}
                    </Button>
                    <Button variant="ghost" onClick={sendCode} disabled={busy || wait > 0} className={LINK}>
                      {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
                    </Button>
                  </>
                ) : (
                  <Button type="submit" variant="primary" loading={busy} className={PRIMARY}>
                    {busy ? 'Sending...' : 'Send code'}
                  </Button>
                )}
                <Button variant="ghost" onClick={leaveTeacherMode} className="w-full font-semibold">
                  Back to email sign-in
                </Button>
              </form>
            ) : (
            <>
            <form onSubmit={handleEmailLogin} className="space-y-5">
              <div>
                <label htmlFor="login-email" className={SIGN_IN_LABEL}>Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={18} />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={SIGN_IN_INPUT}
                    placeholder="you@abhishri.edu.in"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className={SIGN_IN_LABEL}>Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={18} />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={SIGN_IN_INPUT}
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" loading={loading} className={PRIMARY}>
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
              <Button variant="ghost" onClick={handlePasswordReset} disabled={resetting} className={LINK}>
                {resetting ? 'Sending...' : 'First time here, or forgot your password?'}
              </Button>
            </form>

            <div className="mt-6 flex items-center gap-4">
              <div className="flex-1 h-px bg-brand-card-border"></div>
              <span className="text-brand-text-dim text-xs font-semibold uppercase tracking-wider">Or continue with</span>
              <div className="flex-1 h-px bg-brand-card-border"></div>
            </div>

            <Button onClick={handleGoogleLogin} className="mt-6 w-full gap-3 font-semibold py-2.5 text-base">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
              Google
            </Button>
            <Button variant="ghost" onClick={() => { setTeacherMode(true); setError(null); }} className={`mt-4 ${LINK}`}>
              Teacher? Sign in with Arattai
            </Button>
            </>
            )}
          <p className="mt-6 text-center text-xs text-brand-text-dim">Parents: open the Abhishri Academy mini app in Arattai.</p>
        </>
      </div>
    </div>
  );
}
