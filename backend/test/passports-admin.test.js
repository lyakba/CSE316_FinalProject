import test from 'node:test';
import assert from 'node:assert/strict';
import { passportInput,localDate } from '../src/passports.js';
import { flightInput } from '../src/flight-admin.js';

test('passport validates the full triple and inclusive destination-local arrival date',()=>{
  const input={issuingCountry:'kr',passportNumber:'m12345678',expirationDate:'2100-03-02'};
  const final=localDate('2100-03-01T16:00:00Z','Asia/Tokyo');
  assert.equal(final,'2100-03-02');
  assert.equal(passportInput(input,final).passportNumber,'M12345678');
  for(const bad of [{...input,expirationDate:'2100-02-29'},{...input,issuingCountry:'ZZ'},
    {...input,passportNumber:'A-123'},{...input,passportNumber:'a'.repeat(21)},
    {...input,expirationDate:undefined},{...input,issuingCountry:undefined},{...input,passportNumber:undefined}]) {
    assert.throws(()=>passportInput(bad,final),e=>e.code==='INVALID_PASSPORT');
  }
  assert.throws(()=>passportInput({...input,expirationDate:'2100-03-01'},final),e=>e.code==='PASSPORT_EXPIRES_BEFORE_ARRIVAL');
});
test('admin inputs require explicit timezone, real dates and bounded fare',()=>{
  const input={flightNumber:'RS700',origin:'ICN',destination:'NRT',departureAt:'2100-03-01T01:00:00Z',arrivalAt:'2100-03-01T03:00:00Z',farePerPassenger:100000};
  assert.equal(flightInput(input).flightNumber,'RS700');
  for(const bad of [{...input,departureAt:'2100-03-01T01:00:00'}, {...input,departureAt:'2100-02-30T01:00:00Z'},
    {...input,arrivalAt:input.departureAt},{...input,farePerPassenger:0},{...input,farePerPassenger:238609295},
    {...input,capacity:200},{...input,destination:'ICN'}]) assert.throws(()=>flightInput(bad),e=>e.code==='INVALID_FLIGHT');
});
