import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { createFlightAdminService } from '../src/flight-admin.js';
import { createPassportService } from '../src/passports.js';
import { createBookingService } from '../src/booking-service.js';
import { ensureTestAccount } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { createFlightsRouter } from '../src/flights.js';
import { databaseReadiness } from '../src/readiness.js';
import { readFile } from 'node:fs/promises';

test('passports and administrative flight lifecycle', {skip:process.env.RUN_MYSQL_TESTS!=='1'},async t=>{
  const pool=mysql.createPool({host:'127.0.0.1',port:13317,user:'resky_app',password:'isolated_test_app',database:'resky',timezone:'Z',connectionLimit:8,allowPublicKeyRetrieval:true});
  t.after(()=>pool.end());
  const password='passport-test-password';
  const owner=await ensureTestAccount(pool,{email:'passport@test.invalid',password});
  const other=await ensureTestAccount(pool,{email:'passport-other@test.invalid',password});
  const adminUser=await ensureTestAccount(pool,{email:'admin@test.invalid',password});
  await pool.execute("UPDATE users SET role='admin' WHERE id=?",[adminUser.id]);
  const admin=createFlightAdminService(pool),passports=createPassportService(pool),bookings=createBookingService(pool);
  const input=(n,day,origin='ICN',destination='NRT')=>({flightNumber:'ADM'+n,origin,destination,
    departureAt:`2100-03-${day}T12:00:00Z`,arrivalAt:`2100-03-${day}T16:00:00Z`,farePerPassenger:200000});
  const out=await admin.create(input('101','01'));
  const back=await admin.create(input('102','05','NRT','ICN'));
  let sequence=0;const key=()=>`passport-test-${++sequence}`;
  const buy=async (row='1',flights=[out,back])=>{
    const held=await bookings.hold(owner.id,{passengers:[{id:'p1',name:'Alice'},{id:'p2',name:'Alice'}],
      segments:flights.map(f=>({flightId:f.id,seats:[{passengerId:'p1',seatNumber:row+'A'},{passengerId:'p2',seatNumber:row+'B'}]}))},key());
    return bookings.confirm(owner.id,{holdId:held.holdId,holdVersion:held.version,contactEmail:'passport@test.invalid',acceptedTotalKrw:held.quote.totalFare},key());
  };
  const booking=await buy();
  const valid={issuingCountry:'KR',passportNumber:'M12345678',expirationDate:'2100-03-06'};
  const code=expected=>e=>e.code===expected;

  await t.test('optional checkout, per-passenger storage, local final arrival and owner isolation',async()=>{
    const initial=await passports.get(owner.id,booking.reference);
    assert.equal(initial.finalArrivalDate,'2100-03-06');
    assert.ok(initial.passengers.every(p=>p.passport===null));
    await assert.rejects(passports.save(owner.id,booking.reference,'p1',{...valid,expirationDate:'2100-03-05'}),code('PASSPORT_EXPIRES_BEFORE_ARRIVAL'));
    await passports.save(owner.id,booking.reference,'p1',valid);
    await passports.save(owner.id,booking.reference,'p2',{...valid,passportNumber:'B123'});
    await passports.save(owner.id,booking.reference,'p1',{...valid,passportNumber:'UPDATED'});
    const saved=await passports.get(owner.id,booking.reference);
    assert.equal(saved.passengers.find(p=>p.id==='p1').passport.passportNumber,'UPDATED');
    assert.equal(saved.passengers.find(p=>p.id==='p2').passport.passportNumber,'B123');
    await assert.rejects(passports.get(other.id,booking.reference),code('BOOKING_NOT_FOUND'));
    await assert.rejects(passports.save(other.id,booking.reference,'p1',valid),code('BOOKING_NOT_FOUND'));
    await assert.rejects(passports.save(owner.id,booking.reference,'unknown',valid),code('PASSENGER_NOT_FOUND'));
    await assert.rejects(passports.save(owner.id,booking.reference,'p1',{...valid,passportNumber:''}),code('INVALID_PASSPORT'));
    assert.equal((await passports.get(owner.id,booking.reference)).passengers.find(p=>p.id==='p1').passport.passportNumber,'UPDATED');
  });

  await t.test('admin create/list/edit/delete checks inventory, overlap, holds and permanent history',async()=>{
    assert.equal(out.capacity,180);
    assert.equal((await bookings.seats(out.id)).seats.length,180);
    await assert.rejects(admin.create({...input('103','01'),departureAt:'2100-03-01T13:00:00Z'}),code('AIRCRAFT_CONFLICT'));
    const empty=await admin.create(input('104','10'));
    await assert.rejects(admin.create({...input('105','11'),origin:'XXX'}),code('INVALID_FLIGHT'));
    const hold=await bookings.hold(owner.id,{flightId:empty.id,seatNumber:'2A'},key());
    await assert.rejects(admin.delete(empty.id),code('ACTIVE_HOLDS'));
    await assert.rejects(admin.edit(empty.id,{arrivalAt:'2100-03-10T17:00:00Z'}),code('ACTIVE_HOLDS'));
    await bookings.release(owner.id,hold.holdId);
    assert.equal((await admin.edit(empty.id,{flightNumber:'ADMEDIT'})).flightNumber,'ADMEDIT');
    assert.equal((await admin.delete(empty.id)).deleted,true);
    await assert.rejects(admin.get(empty.id),code('FLIGHT_NOT_FOUND'));
    assert.ok(!(await admin.list({limit:'100'})).flights.some(f=>f.id===empty.id));
    await assert.rejects(bookings.hold(owner.id,{flightId:empty.id,seatNumber:'2A'},key()),code('FLIGHT_UNAVAILABLE'));
    await assert.rejects(admin.delete(out.id),code('BOOKING_HISTORY'));
    await assert.rejects(admin.edit(out.id,{flightNumber:'ADMBLOCK'}),code('ACTIVE_RESERVATIONS'));
    assert.equal((await admin.edit(out.id,{farePerPassenger:99999})).farePerPassenger,99999);
    const [[item]]=await pool.execute('SELECT purchase_fare_krw FROM booking_items WHERE flight_id=? LIMIT 1',[out.id]);
    assert.equal(item.purchase_fare_krw,200000);
  });

  await t.test('flight cancellation refunds only that leg, races traveler refund safely and retries once',async()=>{
    const results=await Promise.allSettled([admin.cancel(out.id),bookings.cancel(owner.id,booking.reference,{scope:'passengers',passengerIds:['p1']},key())]);
    assert.ok(results.some(r=>r.status==='fulfilled'));
    for(const r of results) if(r.status==='rejected') assert.equal(r.reason.code,'RETRY_REQUEST');
    await admin.cancel(out.id);
    const detail=await bookings.detail(owner.id,booking.reference);
    assert.equal(detail.status,'partially_cancelled');
    assert.ok(detail.segments.find(f=>f.flightId===out.id).passengers.every(p=>p.status==='cancelled'));
    assert.equal(detail.segments.find(f=>f.flightId===back.id).passengers.find(p=>p.id==='p2').status,'confirmed');
    assert.equal((await bookings.seats(back.id)).seats.find(s=>s.seatNumber==='1B').status,'occupied');
    const retry=await admin.cancel(out.id); assert.equal(retry.refund.amountKrw,0);
    const [[dupes]]=await pool.query('SELECT COUNT(*) AS n FROM (SELECT item_id FROM booking_refunds GROUP BY item_id HAVING COUNT(*)>1) x');
    assert.equal(dupes.n,0);
    await assert.rejects(admin.delete(out.id),code('BOOKING_HISTORY'));
    await assert.rejects(admin.edit(out.id,{farePerPassenger:100}),code('FLIGHT_UNAVAILABLE'));
  });

  await t.test('cancelled booking history blocks deletion while schedule edits preserve the purchased itinerary',async()=>{
    const flight=await admin.create(input('110','12'));
    const booking=await buy('3',[flight]);
    await bookings.cancel(owner.id,booking.reference,{scope:'booking'},key());
    assert.equal((await admin.get(flight.id)).activeReservations,0);
    assert.equal((await admin.edit(flight.id,{arrivalAt:'2100-03-12T17:00:00Z',destination:'CJU'})).destination,'CJU');
    await admin.edit(flight.id,{arrivalAt:'2100-03-12T18:00:00Z'});
    await assert.rejects(admin.delete(flight.id),code('BOOKING_HISTORY'));
    const original=await bookings.detail(owner.id,booking.reference);
    assert.equal(original.segments[0].destination,'NRT');
    assert.equal(original.segments[0].arrivalAt,flight.arrivalAt);
    assert.equal((await passports.get(owner.id,booking.reference)).international,true);
  });

  await t.test('failed later admin refund rolls back cancellation of the entire flight',async()=>{
    const f=await admin.create(input('106','15'));
    await buy('4',[f]);
    const broken={getConnection:async()=>{
      const c=await pool.getConnection();let n=0;const execute=c.execute.bind(c);
      c.execute=async(sql,...args)=>{if(sql.startsWith('INSERT INTO booking_refunds')&&++n===2) throw new Error('injected refund failure');return execute(sql,...args);};
      const release=c.release.bind(c);c.release=()=>{c.execute=execute;release();};return c;
    }};
    await assert.rejects(createFlightAdminService(broken).cancel(f.id),/injected/);
    assert.equal((await admin.get(f.id)).status,'scheduled');
    assert.equal((await bookings.seats(f.id)).seats.find(s=>s.seatNumber==='4A').status,'occupied');
    assert.equal((await admin.cancel(f.id)).refund.amountKrw,400000);
  });

  await t.test('domestic booking rejects passport save; legacy international passenger IDs work',async()=>{
    const domestic=await admin.create(input('107','20','ICN','CJU'));
    const b=await buy('5',[domestic]);
    assert.equal((await passports.get(owner.id,b.reference)).international,false);
    await assert.rejects(passports.save(owner.id,b.reference,'p1',valid),code('DOMESTIC_BOOKING'));
    const f=await admin.create(input('108','25'));
    const h=await bookings.hold(owner.id,{flightId:f.id,seatNumber:'5A'},key());
    const legacy=await bookings.confirm(owner.id,{holdId:h.holdId,holdVersion:1,passengerName:'Legacy',contactEmail:'passport@test.invalid',acceptedTotalKrw:h.quote.totalFare},key());
    const id=(await bookings.detail(owner.id,legacy.reference)).segments[0].passengerId;
    await passports.save(owner.id,legacy.reference,id,{...valid,expirationDate:'2100-03-26'});
    assert.equal((await passports.get(owner.id,legacy.reference)).passengers[0].passport.passportNumber,valid.passportNumber);
  });

  await t.test('HTTP admin authorization, CSRF, passport no-store, and migration readiness',async()=>{
    const server=createApp(pool,{flightsRouter:createFlightsRouter(pool)}).listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
    const base=`http://127.0.0.1:${server.address().port}`;
    const login=async email=>{
      const session=await fetch(base+'/api/auth/session');let cookie=session.headers.get('set-cookie').split(';')[0];const {csrfToken}=await session.json();
      const response=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost:5173',Cookie:cookie,'X-CSRF-Token':csrfToken},body:JSON.stringify({email,password})});
      cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();
      return {Cookie:cookie,Origin:'http://localhost:5173','X-CSRF-Token':body.csrfToken,'Content-Type':'application/json'};
    };
    assert.equal((await fetch(base+'/api/admin/flights')).status,401);
    const traveler=await login('passport@test.invalid');
    for(const method of ['GET','POST','PATCH','DELETE']) assert.equal((await fetch(base+'/api/admin/flights'+(method==='PATCH'||method==='DELETE'?'/'+back.id:''),{method,headers:traveler,...(method==='POST'||method==='PATCH'?{body:'{}'}:{})})).status,403);
    const headers=await login('admin@test.invalid');
    assert.equal((await fetch(base+'/api/admin/flights',{headers})).status,200);
    assert.equal((await fetch(base+'/api/admin/flights',{method:'POST',headers:{Cookie:headers.Cookie,'Content-Type':'application/json'},body:JSON.stringify(input('109','28'))})).status,403);
    const created=await fetch(base+'/api/admin/flights',{method:'POST',headers,body:JSON.stringify(input('109','28'))});assert.equal(created.status,201);
    const createdFlight=await created.json();
    assert.equal((await fetch(base+'/api/admin/flights/'+createdFlight.id,{method:'PATCH',headers,body:JSON.stringify({farePerPassenger:300000})})).status,200);
    assert.equal((await fetch(base+'/api/admin/flights/'+createdFlight.id+'/cancellations',{method:'POST',headers:traveler})).status,403);
    assert.equal((await fetch(base+'/api/admin/flights/'+createdFlight.id+'/cancellations',{method:'POST',headers})).status,200);
    assert.equal((await fetch(base+'/api/admin/flights/'+createdFlight.id,{method:'DELETE',headers})).status,200);
    const passportUrl=base+`/api/bookings/${booking.reference}/passengers/p1/passport`;
    assert.equal((await fetch(passportUrl,{method:'PUT',headers:traveler,body:JSON.stringify(valid)})).status,200);
    const stranger=await login('passport-other@test.invalid');
    assert.equal((await fetch(passportUrl,{method:'PUT',headers:stranger,body:JSON.stringify(valid)})).status,404);
    assert.equal((await fetch(passportUrl,{method:'PUT',headers:{Cookie:traveler.Cookie,'Content-Type':'application/json'},body:JSON.stringify(valid)})).status,403);
    const passportResponse=await fetch(base+`/api/bookings/${booking.reference}/passports`,{headers:traveler});
    assert.equal(passportResponse.status,200);assert.equal(passportResponse.headers.get('cache-control'),'no-store');
    await pool.query('RENAME TABLE passenger_passports TO test_hidden_passports');
    try { const health=await databaseReadiness(pool);assert.equal(health.status,503);assert.ok(health.body.missingObjects.includes('passenger_passports')); }
    finally {await pool.query('RENAME TABLE test_hidden_passports TO passenger_passports');}
    assert.equal((await databaseReadiness(pool)).status,200);
  });

  await t.test('additive migration replay preserves purchased and passport data',async()=>{
    const snapshot=async()=>{
      const [b]=await pool.query('SELECT * FROM bookings ORDER BY id');
      const [i]=await pool.query('SELECT * FROM booking_items ORDER BY id');
      const [p]=await pool.query('SELECT * FROM passenger_passports ORDER BY booking_id,passenger_id');
      return {b,i,p};
    };
    const before=await snapshot();
    const sql=await readFile(new URL('../database/008_passports_admin.sql',import.meta.url),'utf8');
    for(let attempt=0;attempt<2;attempt++) for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean)) await pool.query(statement);
    assert.deepEqual(await snapshot(),before);
  });
});
