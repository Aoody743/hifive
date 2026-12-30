// Run on campus, under a dedicated peer-authenticated Unix account.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import pg from 'pg';

const db = new pg.Pool({host:'/var/run/postgresql', database:'hifive', user:'hfi_inbox',
  max:4, connectionTimeoutMillis:2500, statement_timeout:12000});
db.on('error', () => console.error('Inbox connection error'));
let active = 0;
const inFlight = new Set();
const server = createServer({requestTimeout:150000, headersTimeout:10000}, async (req,res) => {
  function finish(status) {
    res.writeHead(status, {'Cache-Control':'no-store', Connection:'close'}).end();
  }
  const token = req.headers['x-upload-ticket'];
  const n = Number(req.headers['content-length']);
  if (req.method !== 'PUT' || req.url !== '/v1/blob' || !/^[a-f0-9]{64}$/.test(token ?? '')
      || !Number.isInteger(n) || n < 29 || n > 52428828) return finish(400);
  if (active >= 3 || inFlight.has(token)) return finish(429);
  active++;
  inFlight.add(token);
  try {
    const args = [createHash('sha256').update(token).digest(), n - 28];
    const where = 'WHERE ticket_hash=$1 AND size=$2 AND expires>now() AND payload IS NULL';
    const available = await db.query('SELECT 1 FROM public.hfi_upload_inbox '+where, args);
    if (!available.rowCount) return finish(403);
    const data = Buffer.allocUnsafe(n);
    let pos = 0;
    for await (const bytes of req) {
      if (pos + bytes.length > n) return finish(400);
      pos += bytes.copy(data,pos);
    }
    if (pos !== n) return finish(400);
    const saved = await db.query('UPDATE public.hfi_upload_inbox SET payload=$3 '+where, [...args,data]);
    finish(saved.rowCount === 1 ? 204 : 409);
  } catch {
    if (!res.destroyed) finish(503);
  } finally {
    active--;
    inFlight.delete(token);
  }
});
server.maxConnections = 24;
server.listen(18761, '127.0.0.1');
