import React, { useEffect, useState } from 'react';
import Search from './search/search.jsx';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { screenTitles } from './search/app.js';
import AuthForm from './auth/AuthForm.jsx';
import { getSession, signOut } from './auth/authApi.js';
import FlightAdministration from './admin/FlightAdministration.jsx';
import { createAdminPreview } from './admin/flightAdministration.js';
import MyBookings from './bookings/MyBookings.jsx';
import ServerBookings from './bookings/ServerBookings.jsx';
import { cancelBookingSegment, cancelWholeBooking } from './bookings/segmentCancellation.js';
import { cancelBookingPassengers } from './bookings/passengerCancellation.js';

// Keep demo booking and login separate from the server-backed site.
const previewEnabled =
  import.meta.env.DEV && new URLSearchParams(location.search).has('passengerPreview');

// Simulate a delayed login response without sending credentials to a server.
const demoLogin = previewEnabled
  ? {
      accounts: [
        { email: 'traveler@example.test', password: 'ReSkyDemo2026!', role: 'traveler' },
        { email: 'admin@example.test', password: 'ReSkyAdmin2026!', role: 'admin' },
      ],
      async verify(email, password) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        return this.accounts.find(
          (account) =>
            account.email === email.trim().toLowerCase() && account.password === password,
        )?.role;
      },
    }
  : undefined;

const screenPaths = {
  passengers: '/reservation',
  bookings: '/my-bookings',
  login: '/login',
  register: '/register',
};

function initialNavigation() {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/$/, '');
  const isReservationLink = path === screenPaths.passengers;
  const next = url.searchParams.get('next');
  const isBookingsLink = path === screenPaths.bookings;
  if (
    isReservationLink ||
    isBookingsLink ||
    path === screenPaths.login ||
    path === screenPaths.register
  ) {
    let destination = null;
    if (isBookingsLink || next === 'bookings') destination = 'bookings';
    if (isReservationLink || (!isBookingsLink && next === 'reservation'))
      destination = 'reservation-link';
    return {
      screen: path === screenPaths.register && !previewEnabled ? 'register' : 'login',
      destination,
    };
  }
  return { screen: 'search', destination: null };
}

function App() {
  const [initial] = useState(initialNavigation);
  const [screen, setScreen] = useState(initial.screen);
  const [destination, setDestination] = useState(initial.destination);
  const [reservationNotice, setReservationNotice] = useState('');
  const [userRole, setUserRole] = useState(null);
  const [checkingSession, setCheckingSession] = useState(!previewEnabled);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [adminPreview, setAdminPreview] = useState(null);
  const showingAdmin = screen === 'admin' && userRole === 'admin';
  const showingAuth = screen === 'login' || screen === 'register';
  // Checkout and My Bookings share this preview state. Keep personal data out of browser storage.
  const [bookings, setBookings] = useState([]);
  const [passports, setPassports] = useState({});

  useEffect(() => {
    if (previewEnabled) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    getSession(signal)
      .then(({ user }) => {
        if (request.signal.aborted || !user) return;
        setUserRole(user.role);
        if (initial.destination === 'reservation-link') {
          setReservationNotice('Select your flights to start a reservation.');
        }
        if (initial.screen === 'login' || initial.screen === 'register') {
          setScreen((current) =>
            current === 'login' || current === 'register'
              ? initial.destination === 'bookings'
                ? 'bookings'
                : 'search'
              : current,
          );
          setDestination(null);
        }
      })
      .catch(() => {
        // A failed restore leaves the login form available so the user can retry.
      })
      .finally(() => {
        if (!request.signal.aborted) setCheckingSession(false);
      });
    return () => request.abort();
  }, [initial]);

  useEffect(() => {
    const url = new URL(window.location.href);
    document.title = 'ReSky | ' + screenTitles[screen];
    const path = screenPaths[screen] ?? '/';
    if (url.pathname !== path) url.hash = '';
    url.pathname = path;

    // Retain the login intent on reload without putting itinerary details in the URL.
    if (showingAuth && destination === 'bookings') {
      url.searchParams.set('next', 'bookings');
    } else if (
      showingAuth &&
      (destination === 'passengers' || destination === 'reservation-link')
    ) {
      url.searchParams.set('next', 'reservation');
    } else {
      url.searchParams.delete('next');
    }
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [screen, destination, showingAuth]);

  function showScreen(nextScreen) {
    setScreen(nextScreen);
    if (nextScreen !== 'search') window.scrollTo(0, 0);
  }

  // Keep Search mounted so signing in can resume the selected itinerary.
  function openScreen(nextScreen) {
    if (nextScreen === 'admin' && userRole !== 'admin') return;
    setReservationNotice('');
    if ((nextScreen === 'passengers' || nextScreen === 'bookings') && !userRole) {
      setDestination(nextScreen);
      showScreen('login');
      return;
    }

    setDestination(null);
    showScreen(nextScreen);
  }

  function resumeAfterSessionExpiry(nextScreen) {
    setUserRole(null);
    setAdminPreview(null);
    setDestination(nextScreen);
    showScreen('login');
  }

  function completeLogin(role) {
    setRegisteredEmail('');
    setUserRole(role);
    if (previewEnabled && role === 'admin') setAdminPreview(createAdminPreview());
    // A direct link has no in-memory flight selection to resume.
    if (destination === 'reservation-link') {
      setReservationNotice('Select your flights to start a reservation.');
      showScreen('search');
    } else {
      showScreen(destination ?? 'search');
    }
    setDestination(null);
  }

  function completeRegistration(email) {
    setRegisteredEmail(email);
    showScreen('login');
  }

  async function logout() {
    if (signingOut) return;
    setLogoutError('');
    if (!previewEnabled) {
      setSigningOut(true);
      try {
        await signOut(AbortSignal.timeout(10000));
      } catch {
        setLogoutError('Could not sign out. Try again.');
        return;
      } finally {
        setSigningOut(false);
      }
    }
    setUserRole(null);
    setAdminPreview(null);
    setBookings([]);
    setPassports({});
    openScreen('search');
  }

  function addBooking(booking) {
    setBookings((previous) => [booking, ...previous]);
  }

  function savePassport(reference, passengerId, details) {
    setPassports((previous) => ({
      ...previous,
      [reference]: { ...previous[reference], [passengerId]: details },
    }));
  }

  function cancelSegment(reference, flightId, now) {
    setBookings((previous) =>
      previous.map((booking) =>
        booking.reference === reference
          ? cancelBookingSegment(booking, flightId, now)
          : booking,
      ),
    );
  }

  function cancelBooking(reference, now) {
    setBookings((previous) =>
      previous.map((booking) =>
        booking.reference === reference ? cancelWholeBooking(booking, now) : booking,
      ),
    );
  }

  function cancelPassengers(reference, passengerIds, now) {
    const splitReference = 'DEMO-CX-' + crypto.randomUUID();
    setBookings((previous) =>
      previous.flatMap((booking) =>
        booking.reference === reference
          ? cancelBookingPassengers(booking, passengerIds, splitReference, now)
          : [booking],
      ),
    );
  }

  function navigateToSearch(event, scrollToForm = false) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openScreen('search');
    if (scrollToForm) {
      window.requestAnimationFrame(() => document.getElementById('search')?.scrollIntoView());
    } else {
      window.scrollTo(0, 0);
    }
  }

  const homeUrl = previewEnabled ? '/?passengerPreview' : '/';
  return (
    <>
      {createPortal(
        <a className="logo" href={homeUrl} onClick={(event) => navigateToSearch(event)}>
          ReSky
        </a>,
        document.getElementById('resky-brand'),
      )}
      {previewEnabled && (
        <p role="note">
          <strong>Demo mode.</strong> Demo bookings are cleared when you log out or refresh.{' '}
          <a href="/">Go to the database-backed site</a>
        </p>
      )}
      {createPortal(
        <>
          <a
            aria-current={screen === 'search' ? 'page' : undefined}
            href={homeUrl + '#search'}
            onClick={(event) => navigateToSearch(event, true)}
          >
            Search Flights
          </a>
          <button
            type="button"
            aria-current={screen === 'bookings' ? 'page' : undefined}
            disabled={checkingSession}
            onClick={() => openScreen('bookings')}
          >
            My Bookings
          </button>
          {userRole === 'admin' && (
            <button
              type="button"
              aria-current={showingAdmin ? 'page' : undefined}
              onClick={() => openScreen('admin')}
            >
              Flight Administration
            </button>
          )}
          {userRole ? (
            <button type="button" onClick={logout} disabled={signingOut}>
              {signingOut ? 'Signing out…' : 'Logout'}
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-current={screen === 'login' ? 'page' : undefined}
                disabled={checkingSession}
                onClick={() => openScreen('login')}
              >
                Login
              </button>
              {!previewEnabled && (
                <button
                  type="button"
                  aria-current={screen === 'register' ? 'page' : undefined}
                  disabled={checkingSession}
                  onClick={() => openScreen('register')}
                >
                  Register
                </button>
              )}
            </>
          )}
        </>,
        document.getElementById('booking-nav'),
      )}
      {screen === 'search' && (
        <div className="title">
          <h1 className="wrap">{screenTitles.search}</h1>
        </div>
      )}
      {logoutError && <p role="alert">{logoutError}</p>}
      <div hidden={showingAuth || showingAdmin || screen === 'bookings'}>
        <Search
          previewEnabled={previewEnabled}
          showPassengers={screen === 'passengers'}
          onChangeScreen={openScreen}
          onBookingConfirmed={addBooking}
          reservationNotice={reservationNotice}
          checkingSession={checkingSession}
          onSessionExpired={resumeAfterSessionExpiry}
        />
      </div>
      {showingAuth && (
        <AuthForm
          key={screen}
          screen={screen}
          destination={destination}
          onChangeScreen={showScreen}
          demoLogin={demoLogin}
          onLoginSuccess={completeLogin}
          onRegistrationSuccess={completeRegistration}
          registeredEmail={registeredEmail}
          checkingSession={checkingSession}
        />
      )}
      {showingAdmin && (
        <FlightAdministration
          state={adminPreview}
          setState={setAdminPreview}
          server={!previewEnabled}
          onSessionExpired={() => resumeAfterSessionExpiry('admin')}
        />
      )}
      {screen === 'bookings' && !previewEnabled && (
        <ServerBookings
          onSearch={() => showScreen('search')}
          onSessionExpired={() => resumeAfterSessionExpiry('bookings')}
        />
      )}
      {screen === 'bookings' && previewEnabled && (
        <MyBookings
          bookings={bookings}
          passports={passports}
          onSavePassport={savePassport}
          onSearch={() => showScreen('search')}
          onCancelSegment={cancelSegment}
          onCancelPassengers={cancelPassengers}
          onCancelBooking={cancelBooking}
        />
      )}
    </>
  );
}

createRoot(document.getElementById('view')).render(<App />);
