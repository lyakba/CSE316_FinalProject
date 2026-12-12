import React, { useId, useState } from 'react';
import { formatFlightTimes } from '../shared/airportData.js';
import './passenger.css';
import SeatSelection from './SeatSelection.jsx';
import BookingReview from './BookingReview.jsx';

function BookingStep({ title, open, disabled, onOpen, children }) {
  const id = useId();
  return (
    <section className="booking-step">
      <h2>
        <button type="button" id={id + '-heading'} aria-expanded={open} aria-controls={id}
          disabled={disabled} onClick={onOpen}>
          <span>{title}</span><span className="booking-step-arrow" aria-hidden="true" />
        </button>
      </h2>
      <div id={id} role="region" aria-labelledby={id + '-heading'} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

export default function PassengerDetails({ flights, count, total, onBack, onChooseFlights, onBookingConfirmed, onViewBookings }) {
  const [checked, setChecked] = useState(false);
  const [step, setStep] = useState('details');
  const [names, setNames] = useState([]);
  const [email, setEmail] = useState('');
  const [detailsReady, setDetailsReady] = useState(false);
  const [reviewReady, setReviewReady] = useState(false);
  const [purchasePending, setPurchasePending] = useState(false);
  const [complete, setComplete] = useState(false);
  // Keep seat assignments here so changing accordion steps preserves each traveler's seats.
  const [assignments, setAssignments] = useState(() => flights.map(() => Array(count).fill('')));
  // Once payment starts, earlier steps cannot change the itinerary being confirmed.
  const locked = purchasePending || complete;

  function openStep(next) {
    setStep(next);
    window.scrollTo(0, 0);
  }

  function validate(event) {
    event.preventDefault();
    setChecked(true);
    if (!event.currentTarget.checkValidity()) return;
    const data = new FormData(event.currentTarget);
    setNames(data.getAll('traveler').map(name => name.trim()));
    setEmail(data.get('email').trim());
    setDetailsReady(true);
    openStep('seats');
  }

  return (
    <section className="passenger-page booking-accordion" aria-labelledby="reservation-heading">
      {!complete && <button type="button" className="ghost" onClick={onBack} disabled={purchasePending}>
        Back to flight selection
      </button>}
      <h1 id="reservation-heading">Complete your reservation</h1>
      <p>{flights[0].flight.from} → {flights[0].flight.to} · {flights.length === 2 ? 'Round trip' : 'One way'} · {count} {count === 1 ? 'passenger' : 'passengers'}</p>
      <div className="passenger-layout">
        <div>
          <BookingStep title="Passenger details" open={step === 'details'} disabled={locked}
            onOpen={() => openStep('details')}>
            <form className={checked ? 'passenger-form checked' : 'passenger-form'} noValidate
              onSubmit={validate} onChange={() => {
                setDetailsReady(false);
                setReviewReady(false);
              }}>
              {Array.from({ length: count }, (_, index) => (
                <label key={index}>Passenger {index + 1} name
                  <input name="traveler" required pattern=".*\S.*" autoComplete={'section-traveler' + index + ' name'}
                    aria-describedby={'name-error-' + index} />
                  <small id={'name-error-' + index}>Enter this passenger’s name.</small>
                </label>
              ))}
              <label>Booking contact email
                <input name="email" type="email" required autoComplete="email" aria-describedby="email-error" />
                <small id="email-error">Enter a valid contact email.</small>
              </label>
              <button className="action">Continue to seat selection</button>
            </form>
          </BookingStep>
          <BookingStep title="Seat selection" open={step === 'seats'} disabled={!detailsReady || locked}
            onOpen={() => openStep('seats')}>
            {names.length > 0 && <SeatSelection flights={flights} names={names} assignments={assignments}
              onAssignmentsChange={updated => {
                setAssignments(updated);
                setReviewReady(false);
              }}
              onContinue={() => {
                setReviewReady(true);
                openStep('review');
              }} />}
          </BookingStep>
          <BookingStep title={complete ? 'Confirmation' : 'Review and payment'} open={step === 'review'}
            disabled={!reviewReady || locked} onOpen={() => openStep('review')}>
            {step === 'review' && <BookingReview flights={flights} names={names} assignments={assignments}
              email={email} onBack={() => openStep('seats')} onChooseFlights={onChooseFlights}
              onCheckingChange={setPurchasePending} onViewBookings={onViewBookings}
              onBookingConfirmed={booking => {
                setComplete(true);
                onBookingConfirmed(booking);
              }} />}
          </BookingStep>
        </div>
        {step !== 'review' && (
          <aside className="fare-summary">
            <h2>Your itinerary</h2>
            {flights.map(({ flight, date }, index) => (
              <article className="leg-card" key={flight.id}>
                <strong>{index === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}</strong>
                <p>{date} · {formatFlightTimes(flight)}</p>
                <small>{flight.number} · Economy</small>
              </article>
            ))}
            <p>Estimated total <strong>{total}</strong></p>
          </aside>
        )}
      </div>
    </section>
  );
}
