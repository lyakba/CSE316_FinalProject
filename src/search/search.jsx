import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { screens } from './app.js';
import { dateAt } from './inventory.js';
import { searchFlightLeg } from './flightApi.js';
import { filterByPrice } from './priceFilter.js';
import { isReturnAfterArrival } from './itinerary.js';

import AuthForm from '../auth/AuthForm.jsx';
import { getSession, signOut } from '../auth/authApi.js';
import FlightAdministration from '../admin/FlightAdministration.jsx';
import { createAdminPreview } from '../admin/flightAdministration.js';
import { airports, formatFlightTimes } from '../shared/airportData.js';
import PassengerDetails from '../checkout/PassengerDetails.jsx';
import MyBookings from '../bookings/MyBookings.jsx';
import ServerBookings from '../bookings/ServerBookings.jsx';
import { cancelBookingSegment, cancelWholeBooking } from '../bookings/segmentCancellation.js';
import { cancelBookingPassengers } from '../bookings/passengerCancellation.js';

// Keep demo booking and login separate from the server-backed site.
const previewEnabled = import.meta.env.DEV && new URLSearchParams(location.search).has('passengerPreview');

// Simulate a delayed login response without sending credentials to a server.
const demoLogin = previewEnabled ? {
  accounts: [
    { email: 'traveler@example.test', password: 'ReSkyDemo2026!', role: 'traveler' },
    { email: 'admin@example.test', password: 'ReSkyAdmin2026!', role: 'admin' },
  ],
  async verify(email, password) {
    await new Promise(resolve => setTimeout(resolve, 900));
    return this.accounts.find(account =>
      account.email === email.trim().toLowerCase() && account.password === password)?.role;
  },
} : undefined;

const money = (amount) => 'KRW ' + amount.toLocaleString('en-US');

// Airport options are shared by the origin and destination selectors.
function Airport({ label, value, onChange, all = false, error }) {
  const field = all ? 'destination' : 'origin';
  const labelId = field + '-label';
  const errorId = field + '-error';

  return (
    <label>
      <span id={labelId}>{label}</span>
      <select name={field} value={value} required aria-labelledby={labelId}
        aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}>
        <option value="">{all ? 'Choose an arrival airport' : 'Choose a departure airport'}</option>
        {all && <option value="ALL">All Regions</option>}
        {Object.entries(airports).map(([code, { name }]) => (
          <option key={code} value={code}>{name} ({code})</option>
        ))}
      </select>
      {error && <small id={errorId} className="field-error" role="alert">{error}</small>}
    </label>
  );
}

// Render the matching flights and let the traveler select one for this leg.
function Results({ title, rows, date, selected, onSelect, passengerCount, sortBy }) {
  // Sort a copy so the stored search results remain unchanged.
  const sortedFlights = [...rows].sort((first, second) => {
    if (sortBy === "price") {
      return first.fare - second.fare;
    }
    return Date.parse(first.departureAt) - Date.parse(second.departureAt);
  });

  return (
    <section>
      <h3>{title} · {date}</h3>
      {rows.length === 0 && (
        <p>
          No flights match these criteria. Try changing the price range.
          {title === "Outbound" && " Try All Regions as your destination."}
        </p>
      )}
      {sortedFlights.map((flight) => {
        const isSelected = selected?.id === flight.id;
        // A flight stays visible even if the group cannot fit on it.
        const hasEnoughSeats = flight.seats >= passengerCount;
        return (
          <article className="flight" key={flight.id}>
            <div>
              <strong>{flight.from} → {flight.to}</strong>
              <p>{formatFlightTimes(flight)} · {flight.duration} min</p>
              <small>{flight.number} · {flight.aircraft} · Economy</small>
            </div>
            <div>
              <strong>{money(flight.fare)}</strong>
              <p>per passenger</p>
              <small>{flight.seats} seats available</small>
              {!hasEnoughSeats && <p>Not enough seats for this group</p>}
              <br />
              <button
                type="button"
                className={isSelected ? 'action selected-flight' : 'ghost'}
                aria-pressed={isSelected}
                disabled={!hasEnoughSeats}
                onClick={() => onSelect(flight)}
              >
                {isSelected ? 'Selected' : 'Select'}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function Search({ showPassengers, onChangeScreen, onBookingConfirmed, reservationNotice, checkingSession, onSessionExpired }) {
  // Keep the demo schedule stable while this page is open.
  const [clock] = useState(() => Date.now());
  const [trip, setTrip] = useState('round');
  const [from, setFrom] = useState('ICN');
  const [to, setTo] = useState('NRT');
  const [outboundDate, setOutboundDate] = useState(dateAt(7, clock));
  const [returnDate, setReturnDate] = useState(dateAt(10, clock));
  const [passengers, setPassengers] = useState('1');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [sortBy, setSortBy] = useState('departure');
  const [minimumPrice, setMinimumPrice] = useState('');
  const [maximumPrice, setMaximumPrice] = useState('');
  const [outboundFlight, setOutboundFlight] = useState(null);
  const [returnFlight, setReturnFlight] = useState(null);
  const [itineraryError, setItineraryError] = useState('');

  // A changed search invalidates both the old results and selected itinerary.
  function clearSearch() {
    // Invalidate any response that belongs to previous form values.
    requestVersion.current += 1;
    setLoading(false);
    setResults(null);
    setError('');
    setFieldErrors({});
    setItineraryError('');
    setOutboundFlight(null);
    setReturnFlight(null);
  }

  function submitSearch(event) {
    event.preventDefault();
    const errors = {};

    if (!from) errors.origin = 'Choose a departure airport.';
    if (!to) {
      errors.destination = 'Choose an arrival airport.';
    } else if (from === to) {
      errors.destination = 'Choose a destination different from your departure airport.';
    }
    if (!outboundDate) {
      errors.outboundDate = 'Choose a departure date.';
    } else if (outboundDate < dateAt(0)) {
      errors.outboundDate = 'Departure date cannot be in the past.';
    }
    if (trip === 'round') {
      if (!returnDate) {
        errors.returnDate = 'Choose a return date.';
      } else if (outboundDate && returnDate < outboundDate) {
        errors.returnDate = 'Return date cannot be earlier than the departure date.';
      }
    }
    if (!passengers) {
      errors.passengers = 'Enter the number of passengers.';
    } else if (!/^[1-9]$/.test(passengers)) {
      errors.passengers = 'Enter a whole number from 1 to 9.';
    }

    setFieldErrors(errors);
    const firstInvalidField = Object.keys(errors)[0];
    if (firstInvalidField) {
      event.currentTarget.elements[firstInvalidField].focus();
      return;
    }

    searchFlights();
  }

  async function searchFlights() {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    setItineraryError('');
    setResults(null);
    setOutboundFlight(null);
    setReturnFlight(null);

    try {
      const outboundRequest = searchFlightLeg({
        origin: from, destination: to, date: outboundDate, passengers,
      });
      // The search endpoint accepts one direction per request.
      const returnRequest = trip === 'round' && to !== 'ALL'
        ? searchFlightLeg({
            origin: to, destination: from, date: returnDate, passengers,
          })
        : Promise.resolve(null);
      const [outbound, returnRows] = await Promise.all([outboundRequest, returnRequest]);
      if (version !== requestVersion.current) return;

      setResults({
        outbound,
        returns: returnRows === null ? [] : [{ code: to, rows: returnRows }],
        outboundDate,
        returnDate,
      });
    } catch (requestError) {
      if (version === requestVersion.current) {
        setError(requestError.message || 'Flight search is temporarily unavailable.');
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  async function selectOutbound(flight) {
    setOutboundFlight(flight);
    setReturnFlight(null);
    setError('');
    setItineraryError('');

    // All Regions requires the selected outbound destination for the return request.
    if (trip !== 'round' || to !== 'ALL') return;
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const rows = await searchFlightLeg({
        origin: flight.to, destination: from, date: returnDate, passengers,
      });
      if (version !== requestVersion.current) return;
      setResults((previous) => previous
        ? { ...previous, returns: [{ code: flight.to, rows }] }
        : previous);
    } catch (requestError) {
      if (version === requestVersion.current) {
        setError(requestError.message || 'Return flight search is temporarily unavailable.');
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  function selectReturn(flight) {
    // Compare full timestamps, not just calendar dates or display times.
    if (!outboundFlight) {
      setItineraryError('Select an outbound flight first.');
      return;
    }
    if (!isReturnAfterArrival(outboundFlight, flight)) {
      setReturnFlight(null);
      setItineraryError('The return flight must depart after the outbound flight arrives.');
      return;
    }
    setItineraryError('');
    setReturnFlight(flight);
  }

  // A specific destination can show its return flights immediately.
  // For All Regions, wait until an outbound destination is chosen.
  const matchingReturns = results?.returns.filter((route) => {
    if (outboundFlight) {
      return route.code === outboundFlight.to;
    }
    return to !== "ALL" && route.code === to;
  }) ?? [];
  // Empty price limits are allowed. Invalid or reversed ranges are not.
  const isValidPrice = (value) =>
    value === '' || (/^\d+$/.test(value) && Number.isSafeInteger(Number(value)));
  const priceRangeInvalid =
    !isValidPrice(minimumPrice) ||
    !isValidPrice(maximumPrice) ||
    (minimumPrice !== '' && maximumPrice !== '' && Number(minimumPrice) > Number(maximumPrice));

  const itineraryComplete = outboundFlight && (trip === 'one' || returnFlight);
  const total = itineraryComplete
    ? (outboundFlight.fare + (returnFlight?.fare ?? 0)) * Number(passengers)
    : null;

  if (showPassengers && itineraryComplete) {
    const flights = [{ flight: outboundFlight, date: results.outboundDate }];
    if (returnFlight) flights.push({ flight: returnFlight, date: results.returnDate });
    return <PassengerDetails flights={flights} count={Number(passengers)} total={money(total)}
      onBack={() => onChangeScreen('search')}
      onBookingConfirmed={onBookingConfirmed} serverBooking={!previewEnabled}
      onSessionExpired={() => onSessionExpired('passengers')}
      onViewBookings={() => onChangeScreen('bookings')}
      onChooseFlights={() => {
        onChangeScreen('search');
        searchFlights();
      }} />;
  }

  return (
    <div className="searchpanel">
      {reservationNotice && <p role="status">{reservationNotice}</p>}
      <form id="search" noValidate onSubmit={submitSearch} onChange={clearSearch}>
        <fieldset>
          <legend>Trip type</legend>
          <div className="trip-options">
            <label className="trip-option">
              <input type="radio" name="trip" value="round" checked={trip === 'round'}
                onChange={() => setTrip('round')} />
              <span>Round trip</span>
            </label>
            <label className="trip-option">
              <input type="radio" name="trip" value="one" checked={trip === 'one'}
                onChange={() => setTrip('one')} />
              <span>One way</span>
            </label>
          </div>
        </fieldset>
        <div className="fields">
          <Airport label="From" value={from} onChange={setFrom} error={fieldErrors.origin} />
          <Airport label="To" value={to} onChange={setTo} all error={fieldErrors.destination} />
          <label>
            <span id="outboundDate-label">Departure date</span>
            <input name="outboundDate" aria-labelledby="outboundDate-label" required type="date" min={dateAt(0)} value={outboundDate}
              aria-invalid={Boolean(fieldErrors.outboundDate)}
              aria-describedby={fieldErrors.outboundDate ? 'outbound-date-error' : undefined}
              onChange={(event) => setOutboundDate(event.target.value)} />
            {fieldErrors.outboundDate && <small id="outbound-date-error" className="field-error" role="alert">
              {fieldErrors.outboundDate}
            </small>}
          </label>
          {trip === 'round' && (
            <label>
              <span id="returnDate-label">Return date</span>
              <input name="returnDate" aria-labelledby="returnDate-label" required type="date" min={outboundDate || dateAt(0)} value={returnDate}
                aria-invalid={Boolean(fieldErrors.returnDate)}
                aria-describedby={fieldErrors.returnDate ? 'return-date-error' : undefined}
                onChange={(event) => setReturnDate(event.target.value)} />
              {fieldErrors.returnDate && <small id="return-date-error" className="field-error" role="alert">
                {fieldErrors.returnDate}
              </small>}
            </label>
          )}
          <label>
            <span id="passengers-label">Passengers</span>
            <input name="passengers" aria-labelledby="passengers-label" required type="number" min="1" max="9" step="1" value={passengers}
              aria-invalid={Boolean(fieldErrors.passengers)}
              aria-describedby={fieldErrors.passengers ? 'passenger-count-error' : undefined}
              onChange={(event) => setPassengers(event.target.value)} />
            {fieldErrors.passengers && <small id="passenger-count-error" className="field-error" role="alert">
              {fieldErrors.passengers}
            </small>}
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="action" disabled={loading}>Search flights</button>
        {loading && <p role="status">Searching flights…</p>}
      </form>

      {/* Results are announced when a search or selection changes. */}
      <div aria-live="polite">
        {results && (
          <>
            <h2>Flight results</h2>
            <label className="sort-control">
              Sort flights
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="departure">Departure time</option>
                <option value="price">Lowest price</option>
              </select>
            </label>
            <fieldset className="price-filter">
              <legend>Price per passenger (KRW)</legend>
              <label>
                Minimum
                <input type="number" min="0" step="1" value={minimumPrice}
                  onChange={(event) => setMinimumPrice(event.target.value)} />
              </label>
              <label>
                Maximum
                <input type="number" min="0" step="1" value={maximumPrice}
                  onChange={(event) => setMaximumPrice(event.target.value)} />
              </label>
            </fieldset>
            {priceRangeInvalid && (
              <p role="alert">Enter whole, non-negative prices. The minimum cannot exceed the maximum.</p>
            )}
            {!priceRangeInvalid && <Results title="Outbound" rows={filterByPrice(results.outbound, minimumPrice, maximumPrice)} date={results.outboundDate}
              selected={outboundFlight} onSelect={selectOutbound} passengerCount={Number(passengers)} sortBy={sortBy} />}
            {!priceRangeInvalid && matchingReturns.map((route) => (
              <Results key={route.code} title={'Return · ' + route.code + ' → ' + from}
                rows={filterByPrice(route.rows, minimumPrice, maximumPrice)} date={results.returnDate}
                selected={returnFlight} onSelect={selectReturn} passengerCount={Number(passengers)} sortBy={sortBy} />
            ))}
            {itineraryError && (
              <div className="itinerary-alert" role="alert">
                <div>
                  <strong>Check your flights</strong>
                  <p>{itineraryError}</p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss warning"
                  onClick={() => setItineraryError('')}
                >
                  ×
                </button>
              </div>
            )}
            {outboundFlight && (
              <section className="itinerary" aria-label="Selected flights">
                <h3>Selected flights</h3>
                <p>Outbound: {outboundFlight.number} · {outboundFlight.from} → {outboundFlight.to}</p>
                {trip === 'round' && (
                  <p>
                    Return: {outboundFlight.to} → {outboundFlight.from}
                    {returnFlight ? ' · ' + returnFlight.number : ' · Choose a return flight'}
                  </p>
                )}
                {itineraryComplete && (
                  <p>Flight total for {passengers} {Number(passengers) === 1 ? 'passenger' : 'passengers'}: <strong>{money(total)}</strong></p>
                )}
                {itineraryComplete && (
                  <p><button type="button" className="action" disabled={checkingSession || (!previewEnabled && (trip !== 'one' || Number(passengers) !== 1))}
                    onClick={() => onChangeScreen('passengers')}>
                    Continue to reservation
                  </button></p>
                )}
                {!previewEnabled && itineraryComplete && (trip !== 'one' || Number(passengers) !== 1) && (
                  <p>Online booking currently supports one passenger on a one-way flight.{' '}
                    {import.meta.env.DEV && <a href="/?passengerPreview">Try other itineraries in demo mode</a>}</p>
                )}
                <small>Selection is temporary. No seats are reserved yet.</small>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const screenPaths = { passengers: '/reservation', bookings: '/my-bookings', login: '/login', register: '/register' };

function initialNavigation() {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/$/, '');
  const isReservationLink = path === screenPaths.passengers;
  const next = url.searchParams.get('next');
  const isBookingsLink = path === screenPaths.bookings;
  if (isReservationLink || isBookingsLink || path === screenPaths.login || path === screenPaths.register) {
    let destination = null;
    if (isBookingsLink || next === 'bookings') destination = 'bookings';
    if (isReservationLink || (!isBookingsLink && next === 'reservation')) destination = 'reservation-link';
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
    getSession(signal).then(({ user }) => {
      if (request.signal.aborted || !user) return;
      setUserRole(user.role);
      if (user.role === 'admin') setAdminPreview(createAdminPreview());
      if (initial.destination === 'reservation-link') {
        setReservationNotice('Select your flights to start a reservation.');
      }
      if (initial.screen === 'login' || initial.screen === 'register') {
        setScreen(current => current === 'login' || current === 'register'
          ? (initial.destination === 'bookings' ? 'bookings' : 'search')
          : current);
        setDestination(null);
      }
    }).catch(() => {
      // A failed restore leaves the login form available so the user can retry.
    }).finally(() => {
      if (!request.signal.aborted) setCheckingSession(false);
    });
    return () => request.abort();
  }, [initial]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const path = screenPaths[screen] ?? '/';
    if (url.pathname !== path) url.hash = '';
    url.pathname = path;

    // Retain the login intent on reload without putting itinerary details in the URL.
    if (showingAuth && destination === 'bookings') {
      url.searchParams.set('next', 'bookings');
    } else if (showingAuth && (destination === 'passengers' || destination === 'reservation-link')) {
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
    if (role === 'admin') setAdminPreview(createAdminPreview());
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
    setBookings(previous => [booking, ...previous]);
  }

  function savePassport(reference, passengerId, details) {
    setPassports(previous => ({
      ...previous,
      [reference]: { ...previous[reference], [passengerId]: details },
    }));
  }

  function cancelSegment(reference, flightId, now) {
    setBookings(previous => previous.map(booking => booking.reference === reference
      ? cancelBookingSegment(booking, flightId, now)
      : booking));
  }

  function cancelBooking(reference, now) {
    setBookings(previous => previous.map(booking => booking.reference === reference
      ? cancelWholeBooking(booking, now)
      : booking));
  }

  function cancelPassengers(reference, passengerIds, now) {
    const splitReference = 'DEMO-CX-' + crypto.randomUUID();
    setBookings(previous => previous.flatMap(booking => booking.reference === reference
      ? cancelBookingPassengers(booking, passengerIds, splitReference, now)
      : [booking]));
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
        <a className="logo" href={homeUrl} style={{ textDecoration: 'none' }}
          onClick={event => navigateToSearch(event)}>ReSky</a>,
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
          <a href={homeUrl + '#search'} onClick={event => navigateToSearch(event, true)}>Search Flights</a>
          <button type="button" aria-current={screen === 'bookings' ? 'page' : undefined}
            disabled={checkingSession} onClick={() => openScreen('bookings')}>My Bookings</button>
          {userRole === 'admin' && (
            <button type="button" aria-current={showingAdmin ? 'page' : undefined}
              onClick={() => openScreen('admin')}>Flight Administration</button>
          )}
          {userRole ? (
            <button type="button" onClick={logout} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Logout'}</button>
          ) : (
            <>
              <button type="button" aria-current={screen === 'login' ? 'page' : undefined}
                disabled={checkingSession} onClick={() => openScreen('login')}>Login</button>
              {!previewEnabled && <button type="button" aria-current={screen === 'register' ? 'page' : undefined}
                disabled={checkingSession} onClick={() => openScreen('register')}>Register</button>}
            </>
          )}
        </>,
        document.getElementById('booking-nav'),
      )}
      {logoutError && <p role="alert">{logoutError}</p>}
      <div hidden={showingAuth || showingAdmin || screen === 'bookings'}>
        <Search showPassengers={screen === 'passengers'} onChangeScreen={openScreen}
          onBookingConfirmed={addBooking} reservationNotice={reservationNotice} checkingSession={checkingSession}
          onSessionExpired={resumeAfterSessionExpiry} />
      </div>
      {showingAuth && (
        <AuthForm key={screen} screen={screen} destination={destination} onChangeScreen={showScreen}
          demoLogin={demoLogin} onLoginSuccess={completeLogin} onRegistrationSuccess={completeRegistration}
          registeredEmail={registeredEmail} checkingSession={checkingSession} />
      )}
      {showingAdmin && <FlightAdministration state={adminPreview} setState={setAdminPreview} />}
      {screen === 'bookings' && !previewEnabled && <ServerBookings onSearch={() => showScreen('search')}
        onSessionExpired={() => resumeAfterSessionExpiry('bookings')} />}
      {screen === 'bookings' && previewEnabled && (
        <MyBookings bookings={bookings} passports={passports} onSavePassport={savePassport}
          onSearch={() => showScreen('search')}
          onCancelSegment={cancelSegment} onCancelPassengers={cancelPassengers} onCancelBooking={cancelBooking} />
      )}
    </>
  );
}

// Barbara's screen metadata supplies the heading and explanatory sidebar.
const searchScreen = screens.find((screen) => screen.id === 'search');
document.getElementById('screen-heading').textContent = searchScreen.name;
document.getElementById('screen-description').textContent = searchScreen.description;
document.getElementById('screen-notes').textContent = searchScreen.behavior;
createRoot(document.getElementById('view')).render(<App />);
