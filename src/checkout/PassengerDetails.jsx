import React, { useEffect, useId, useRef, useState } from 'react';
import { formatFlightTimes } from '../shared/airportData.js';
import './passenger.css';
import SeatSelection from './SeatSelection.jsx';
import BookingReview from './BookingReview.jsx';
import { holdItinerary, releaseHold } from './bookingApi.js';

function BookingStep({ title, open, disabled, onOpen, children }) {
  const id = useId();
  const stepButton = useRef(null);

  useEffect(() => {
    // Keep keyboard focus in the step that replaced the previous form.
    if (open) stepButton.current?.focus();
  }, [open]);

  return (
    <section className="booking-step">
      <h2>
        <button
          type="button"
          id={id + '-heading'}
          ref={stepButton}
          aria-expanded={open}
          aria-controls={id}
          disabled={disabled}
          onClick={onOpen}
        >
          <span>{title}</span>
          <span className="booking-step-arrow" aria-hidden="true" />
        </button>
      </h2>
      <div id={id} role="region" aria-labelledby={id + '-heading'} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

export default function PassengerDetails({
  flights,
  count,
  total,
  onBack,
  onChooseFlights,
  onBookingConfirmed,
  onViewBookings,
  serverBooking,
  onSessionExpired,
}) {
  const [checked, setChecked] = useState(false);
  const [step, setStep] = useState('details');
  const [names, setNames] = useState([]);
  const [email, setEmail] = useState('');
  const [detailsReady, setDetailsReady] = useState(false);
  const [reviewReady, setReviewReady] = useState(false);
  const [purchasePending, setPurchasePending] = useState(false);
  const [purchaseUnresolved, setPurchaseUnresolved] = useState(false);
  const [complete, setComplete] = useState(false);
  const [hold, setHold] = useState(null);
  const [holdError, setHoldError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [holding, setHolding] = useState(false);
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const currentHold = useRef(null);
  const holdAction = useRef(null);
  const pendingHold = useRef(null);
  const purchaseStarted = useRef(false);
  const rejectedHold = useRef(null);

  useEffect(
    () => () => {
      pendingHold.current?.abort();
      const active = currentHold.current;
      // Let an in-flight purchase finish. Unconfirmed holds expire on the server.
      if (active && !purchaseStarted.current) {
        releaseHold(active.holdId, AbortSignal.timeout(5000)).catch(() => {});
      }
    },
    [],
  );
  // Keep seat assignments here so changing accordion steps preserves each traveler's seats.
  const [assignments, setAssignments] = useState(() =>
    flights.map(() => Array(count).fill('')),
  );
  // Once payment starts, earlier steps cannot change the itinerary being confirmed.
  const locked = holding || purchasePending || purchaseUnresolved || complete;

  function openStep(next) {
    setStep(next);
    window.scrollTo(0, 0);
  }

  async function continueToReview({ replaceHold = false } = {}) {
    if (!serverBooking) {
      setReviewReady(true);
      openStep('review');
      return;
    }
    if (pendingHold.current) return;

    const passengers = names.map((name, index) => ({ id: 'p' + (index + 1), name }));
    const itinerary = {
      passengers,
      segments: flights.map(({ flight }, legIndex) => ({
        flightId: String(flight.id),
        seats: passengers.map(({ id }, passengerIndex) => ({
          passengerId: id,
          seatNumber: assignments[legIndex][passengerIndex],
        })),
      })),
    };
    const signature = JSON.stringify(itinerary);
    const request = new AbortController();
    pendingHold.current = request;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    setHoldError('');
    setHolding(true);
    try {
      const previous = currentHold.current;
      if (
        previous &&
        !replaceHold &&
        previous.holdId !== rejectedHold.current &&
        previous.signature === signature
      ) {
        setReviewReady(true);
        openStep('review');
        return;
      }
      if (previous) {
        await releaseHold(previous.holdId, signal);
        currentHold.current = null;
        setHold(null);
        setReviewReady(false);
      }

      // Recover an uncertain hold before sending a different selection.
      const pending = holdAction.current;
      if (pending && pending.signature !== signature) {
        let stale;
        try {
          stale = await holdItinerary(pending.itinerary, pending.key, signal);
        } catch (error) {
          if (
            ![
              'SEAT_UNAVAILABLE',
              'SEAT_NOT_FOUND',
              'FLIGHT_UNAVAILABLE',
              'FLIGHT_NOT_FOUND',
              'INVALID_ROUND_TRIP',
              'INVALID_ITINERARY',
            ].includes(error.code)
          )
            throw error;
        }
        if (stale?.status === 'active') await releaseHold(stale.holdId, signal);
        holdAction.current = null;
      }
      holdAction.current ??= { itinerary, signature, key: crypto.randomUUID() };
      const next = await holdItinerary(itinerary, holdAction.current.key, signal);
      if (request.signal.aborted) return;
      if (next.status !== 'active') {
        holdAction.current = null;
        throw new Error('The seat hold expired. Try again to hold the seat.');
      }
      holdAction.current = null;
      currentHold.current = { ...next, signature };
      purchaseStarted.current = false;
      setHold(next);
      setReviewReady(true);
      openStep('review');
    } catch (error) {
      if (!request.signal.aborted) {
        setHoldError(
          error.name === 'TimeoutError' ? 'The seat hold timed out. Try again.' : error.message,
        );
        if (error.code === 'AUTH_REQUIRED') setSessionExpired(true);
        if (['SEAT_UNAVAILABLE', 'SEAT_NOT_FOUND'].includes(error.code)) {
          holdAction.current = null;
          setInventoryVersion((value) => value + 1);
        }
        setReviewReady(false);
        openStep('seats');
      }
    } finally {
      pendingHold.current = null;
      if (!request.signal.aborted) setHolding(false);
    }
  }

  function validate(event) {
    event.preventDefault();
    setChecked(true);
    if (!event.currentTarget.checkValidity()) return;
    const data = new FormData(event.currentTarget);
    setNames(data.getAll('traveler').map((name) => name.trim()));
    setEmail(data.get('email').trim());
    setDetailsReady(true);
    openStep('seats');
  }

  return (
    <section className="passenger-page booking-accordion" aria-labelledby="reservation-heading">
      {!complete && (
        <button type="button" className="ghost" onClick={onBack} disabled={locked}>
          Back to flight selection
        </button>
      )}
      <h1 id="reservation-heading">Complete your reservation</h1>
      <p>
        {flights[0].flight.from} → {flights[0].flight.to} ·{' '}
        {flights.length === 2 ? 'Round trip' : 'One way'} · {count}{' '}
        {count === 1 ? 'passenger' : 'passengers'}
      </p>
      <div className="passenger-layout">
        <div>
          <BookingStep
            title="Passenger details"
            open={step === 'details'}
            disabled={locked}
            onOpen={() => openStep('details')}
          >
            <form
              className={checked ? 'passenger-form checked' : 'passenger-form'}
              noValidate
              onSubmit={validate}
              onChange={() => {
                setDetailsReady(false);
                setReviewReady(false);
              }}
            >
              {Array.from({ length: count }, (_, index) => (
                <label key={index}>
                  Passenger {index + 1} name
                  <input
                    name="traveler"
                    required
                    maxLength={100}
                    pattern=".*\S.*"
                    autoComplete={'section-traveler' + index + ' name'}
                    aria-describedby={'name-error-' + index}
                  />
                  <small id={'name-error-' + index}>Enter this passenger’s name.</small>
                </label>
              ))}
              <label>
                Booking contact email
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  aria-describedby="email-error"
                />
                <small id="email-error">Enter a valid contact email.</small>
              </label>
              <button className="action">Continue to seat selection</button>
            </form>
          </BookingStep>
          <BookingStep
            title="Seat selection"
            open={step === 'seats'}
            disabled={!detailsReady || locked}
            onOpen={() => openStep('seats')}
          >
            {holdError && <p role="alert">{holdError}</p>}
            {sessionExpired && (
              <button type="button" className="action" onClick={onSessionExpired}>
                Log in again
              </button>
            )}
            {names.length > 0 && (
              <SeatSelection
                flights={flights}
                names={names}
                assignments={assignments}
                serverBooking={serverBooking}
                holding={holding || sessionExpired}
                inventoryVersion={inventoryVersion}
                onAssignmentsChange={(updated) => {
                  setAssignments(updated);
                  setHoldError('');
                  setReviewReady(false);
                }}
                onContinue={() => continueToReview()}
              />
            )}
          </BookingStep>
          <BookingStep
            title={complete ? 'Confirmation' : 'Review and payment'}
            open={step === 'review'}
            disabled={!reviewReady || locked}
            onOpen={() => openStep('review')}
          >
            {step === 'review' && (!serverBooking || hold) && (
              <BookingReview
                key={hold?.holdId}
                flights={flights}
                names={names}
                assignments={assignments}
                hold={hold}
                email={email}
                purchaseUnresolved={purchaseUnresolved}
                onPurchaseUnresolved={setPurchaseUnresolved}
                onSessionExpired={onSessionExpired}
                onBack={() => openStep('seats')}
                onChooseFlights={onChooseFlights}
                onRenewHold={() => continueToReview({ replaceHold: true })}
                renewing={holding}
                onReselectSeat={() => {
                  rejectedHold.current = hold.holdId;
                  setHold(null);
                  setReviewReady(false);
                  setInventoryVersion((value) => value + 1);
                  openStep('seats');
                }}
                onCheckingChange={(checking) => {
                  if (checking) purchaseStarted.current = true;
                  setPurchasePending(checking);
                }}
                onViewBookings={onViewBookings}
                onBookingConfirmed={(booking) => {
                  currentHold.current = null;
                  setComplete(true);
                  onBookingConfirmed(booking);
                }}
              />
            )}
          </BookingStep>
        </div>
        {step !== 'review' && (
          <aside className="fare-summary">
            <h2>Your itinerary</h2>
            {flights.map(({ flight, date }, index) => (
              <article className="leg-card" key={flight.id}>
                <strong>
                  {index === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}
                </strong>
                <p>
                  {date} · {formatFlightTimes(flight)}
                </p>
                <small>{flight.number} · Economy</small>
              </article>
            ))}
            <p>
              Estimated total <strong>{total}</strong>
            </p>
          </aside>
        )}
      </div>
    </section>
  );
}
