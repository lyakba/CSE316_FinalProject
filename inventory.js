// All four demo airports use UTC+09:00 with no daylight-saving transition.
export function dateAt(offset, now = Date.now()) {
  return new Date(now + (9 + 24 * offset) * 3600000).toISOString().slice(0,10);
}
export function inventory(now) {
  return [
    ['RS101','ICN','NRT',7,'10:00','12:30',200000,178],
    ['RS102','ICN','NRT',7,'15:00','17:30',220000,178],
    ['RS103','ICN','NRT',7,'18:00','20:30',180000,1],
    ['RS301','NRT','ICN',10,'13:00','15:30',180000,178]
  ].map(([number,from,to,offset,start,end,fare,seats]) =>
    ({number,from,to,date:dateAt(offset,now),start,end,fare,seats}));
}
// Keep matching flights visible even when the requested group cannot select them.
export function matches(rows,from,to,date,count,now=Date.now()) {
  return rows.filter(f=>f.from===from && (to==='ALL'||f.to===to) && f.date===date &&
    Date.parse(f.date+'T'+f.start+':00+09:00')>now);
}
