import React, { useEffect, useRef, useState } from 'react';
import './auth.css';

export default function AuthForm({ screen, destination, onChangeScreen, demoLogin, onLoginSuccess }) {
  const registering = screen === 'register';
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');

  const [loginState, setLoginState] = useState('idle');
  const activeAttempt = useRef(null);
  const submitting = loginState === 'submitting';

  useEffect(() => {
    return () => activeAttempt.current?.abort();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (activeAttempt.current) return;
    const form = event.currentTarget;
    const email = form.elements.email;
    const password = form.elements.password.value;
    const nextErrors = {};

    if (!email.value.trim()) {
      nextErrors.email = 'Enter your email address.';
    } else if (email.validity.typeMismatch) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    } else if (registering && (password.length < 8 || password.length > 64)) {
      nextErrors.password = 'Use a password with 8 to 64 characters.';
    }
    if (registering) {
      const confirmation = form.elements.confirmation.value;
      if (!confirmation) {
        nextErrors.confirmation = 'Confirm your password.';
      } else if (password !== confirmation) {
        nextErrors.confirmation = 'The passwords do not match.';
      }
    }

    setErrors(nextErrors);
    setLoginState('idle');
    const firstInvalidField = Object.keys(nextErrors)[0];
    if (firstInvalidField) {
      setMessage('');
      form.elements[firstInvalidField].focus();
      return;
    }

    form.elements.password.value = '';
    if (registering) {
      form.elements.confirmation.value = '';
      setMessage('Account creation is unavailable until the registration service is connected.');
      return;
    }
    if (!demoLogin) {
      setMessage('Login is unavailable until the authentication service is connected.');
      return;
    }

    // Only the current login screen can finish this attempt.
    const attempt = new AbortController();
    activeAttempt.current = attempt;
    setMessage('');
    setLoginState('submitting');
    try {
      const role = await demoLogin.verify(email.value, password);
      if (attempt.signal.aborted) return;
      if (role) {
        onLoginSuccess(role);
      } else {
        setErrors({ password: 'Email or password is incorrect.' });
        setLoginState('retry');
      }
    } catch {
      if (!attempt.signal.aborted) {
        setMessage('We could not complete your login. Try again.');
        setLoginState('retry');
      }
    } finally {
      activeAttempt.current = null;
    }
  }

  return (
    <section className="auth-page" aria-labelledby="auth-title">
      <h1 id="auth-title">{registering ? 'Create an account' : 'Log in'}</h1>
      {destination && (
        <p>Log in to {destination === 'bookings' ? 'view My Bookings' : 'continue your reservation'}.</p>
      )}
      <form noValidate onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="auth-email">Email address</label>
          <input id="auth-email" name="email" type="email" autoComplete="username" required readOnly={submitting}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'auth-email-error' : undefined} />
          {errors.email && <small id="auth-email-error" role="alert">{errors.email}</small>}
        </div>
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" required readOnly={submitting}
            autoComplete={registering ? 'new-password' : 'current-password'}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'auth-password-error' : undefined} />
          {errors.password && <small id="auth-password-error" role="alert">{errors.password}</small>}
          {registering && <small>Use 8 to 64 characters.</small>}
        </div>
        {registering && (
          <div className="auth-field">
            <label htmlFor="auth-confirmation">Confirm password</label>
            <input id="auth-confirmation" name="confirmation" type="password" autoComplete="new-password" required
              aria-invalid={Boolean(errors.confirmation)}
              aria-describedby={errors.confirmation ? 'auth-confirmation-error' : undefined} />
            {errors.confirmation && <small id="auth-confirmation-error" role="alert">{errors.confirmation}</small>}
          </div>
        )}
        <button className="action" type="submit" disabled={submitting}>
          {registering ? 'Create account' : loginState === 'retry' ? 'Try again' : 'Log in'}
        </button>
        {submitting && <p className="auth-progress" role="status">Signing in…</p>}
        {message && <p className="auth-message" role="status">{message}</p>}
      </form>
      <div className="auth-links">
        <button type="button" className="ghost" onClick={() => onChangeScreen(registering ? 'login' : 'register')}>
          {registering ? 'Back to login' : 'Create an account'}
        </button>
      </div>
      {!registering && demoLogin && (
        <div className="auth-demo">
          <small>Demo accounts</small>
          {demoLogin.accounts.map(account => (
            <div key={account.role}>
              <strong>{account.role === 'admin' ? 'Administrator' : 'Traveler'}</strong>
              {' · '}<code>{account.email}</code>{' · '}<code>{account.password}</code>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
