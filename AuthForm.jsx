import React, { useState } from 'react';
import './auth.css';

export default function AuthForm({ screen, destination, onChangeScreen, onPreviewLogin }) {
  const registering = screen === 'register';
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');

  function submit(event) {
    event.preventDefault();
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
    const firstInvalidField = Object.keys(nextErrors)[0];
    if (firstInvalidField) {
      setMessage('');
      form.elements[firstInvalidField].focus();
      return;
    }

    // Until the API is available, keep credentials out of storage and requests.
    form.elements.password.value = '';
    if (registering) form.elements.confirmation.value = '';
    setMessage(registering
      ? 'Account creation is unavailable until the registration service is connected.'
      : 'Login is unavailable until the authentication service is connected.');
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
          <input id="auth-email" name="email" type="email" autoComplete="username" required
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'auth-email-error' : undefined} />
          {errors.email && <small id="auth-email-error" role="alert">{errors.email}</small>}
        </div>
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" required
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
        <button className="action" type="submit">{registering ? 'Create account' : 'Log in'}</button>
        {message && <p className="auth-message" role="status">{message}</p>}
      </form>
      <div className="auth-links">
        <button type="button" className="ghost" onClick={() => onChangeScreen(registering ? 'login' : 'register')}>
          {registering ? 'Back to login' : 'Create an account'}
        </button>
        {!registering && onPreviewLogin && (
          <button type="button" className="ghost" onClick={onPreviewLogin}>Continue as demo traveler</button>
        )}
      </div>
    </section>
  );
}
