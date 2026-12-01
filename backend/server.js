import { createServer } from 'node:http';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { databaseUrl, adminPassword } from './config.js';

const { PORT = 3000 } = process.env;
const connectionString = databaseUrl();
const ADMIN_PASSWORD = adminPassword();
const db = new pg.Pool({connectionString, connectionTimeoutMillis:5000, query_timeout:8000});
db.on('error', error => console.error('Idle database connection failed:', error.code));
const [wheel, admin] = await Promise.all(['index.html','admin.html'].map(file =>
  readFile(new URL('./public/' + file, import.meta.url))
));
const prizes = [
  ['Vé xem phim Galaxy',5], ['Voucher 10%',30], ['1.000.000đ tiền mặt',0],
  ['Kem Aice',40], ['Bia Hạ Long Saphire',5],
  ['Chúc may mắn lần sau',10], ['Hồng trà sữa',0]
];
const total = prizes.reduce((sum, [, weight]) => sum + weight, 0);
const digest = value => createHash('sha256').update(value).digest();
const adminAuth = digest('Bearer ' + Buffer.from(ADMIN_PASSWORD).toString('base64'));

const validPhone = /^0[35789][0-9]{8}$/;
const normalizePhone = phone => typeof phone === 'string' && phone.length <= 24
  ? phone.replace(/[\s.()-]/g,'').replace(/^(?:\+84|84)/,'0') : '';

const vietnamDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Ho_Chi_Minh'});
function validBirthDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      value < '0001-01-01' || value > vietnamDate.format()) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}

async function reserve({requestId, email, phone, birthDate}) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    // Serialize eligibility checks across both Gmail and phone, including overlapping pairs.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('blue_moon_wheel_spins'))");
    let {rows:[existing]} = await client.query(
      'SELECT email, phone, prize_index AS index, reward_code AS code, spun_at AS at, eligible_at AS "eligibleAt" FROM wheel_spins WHERE request_id = $1',
      [requestId]
    );
    let outcome;
    if (existing) {
      outcome = existing.email === email && existing.phone === phone
        ? {record:{index:existing.index, code:existing.code, at:+existing.at, eligibleAt:+existing.eligibleAt}}
        : {conflict:true};
    } else {
      const {rows:[blocked]} = await client.query(
        'SELECT eligible_at FROM wheel_spins WHERE (email = $1 OR phone = $2) AND eligible_at > clock_timestamp() ORDER BY eligible_at DESC LIMIT 1',
        [email, phone]
      );
      if (blocked) {
        outcome = {blockedUntil:+blocked.eligible_at};
      } else {
        let roll = randomInt(total);
        const index = prizes.findIndex(([, weight]) => (roll -= weight) < 0);
        const code = index === 5 ? null : 'BM-' + randomBytes(8).toString('hex').toUpperCase();
        const {rows:[row]} = await client.query(
          `WITH spin_clock AS (SELECT clock_timestamp() AS now)
           INSERT INTO wheel_spins (request_id,email,phone,prize_index,prize_name,reward_code,spun_at,eligible_at,birth_date)
           SELECT $1,$2,$3,$4,$5,$6,now,now + interval '720 hours',$7 FROM spin_clock
           RETURNING spun_at, eligible_at`,
          [requestId,email,phone,index,prizes[index][0],code,birthDate]
        );
        outcome = {record:{index, code, at:+row.spun_at, eligibleAt:+row.eligible_at}};
      }
    }
    await client.query('COMMIT');
    return outcome;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, payload, type = 'application/json; charset=utf-8') => {
    res.writeHead(status, {'Content-Type':type, 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY'});
    res.end(type.startsWith('application/json') ? JSON.stringify(payload) : payload);
  };
  try {
    if (req.method === 'GET' && url.pathname === '/') return send(200,wheel,'text/html; charset=utf-8');
    if (req.method === 'GET' && ['/admin','/admin/'].includes(url.pathname)) {
      return send(200,admin,'text/html; charset=utf-8');
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (!timingSafeEqual(adminAuth,digest(req.headers.authorization || ''))) {
        return send(401,{error:'Mật khẩu quản trị không đúng.'});
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/spins') {
        const phone = normalizePhone(req.headers['x-phone-search']);
        if (req.headers['x-phone-search'] !== undefined && !validPhone.test(phone)) {
          return send(400,{error:'Nhập đủ 10 chữ số hoặc dùng đầu +84.'});
        }
        const used = url.searchParams.get('view') === 'used';
        const filters = [];
        if (used) filters.push('redeemed_at IS NOT NULL');
        if (phone) filters.push('phone = $1');
        const where = filters.length ? 'WHERE ' + filters.join(' AND ') : '';
        const order = used ? 'redeemed_at' : 'spun_at';
        const {rows} = await db.query(
          `SELECT email, phone, prize_name, reward_code, spun_at, redeemed_at, birth_date::text AS birth_date
           FROM wheel_spins ${where} ORDER BY ${order} DESC LIMIT 100`,
          phone ? [phone] : []
        );
        return send(200,{rows});
      }
      const redemption = /^\/api\/admin\/spins\/(BM-[0-9A-F]{16})\/redeem$/.exec(url.pathname);
      if (req.method === 'POST' && redemption) {
        const {rows:[row]} = await db.query(
          'UPDATE wheel_spins SET redeemed_at = COALESCE(redeemed_at, clock_timestamp()) WHERE reward_code = $1 RETURNING redeemed_at',
          [redemption[1]]
        );
        return row ? send(200,row) : send(404,{error:'Không tìm thấy mã nhận quà.'});
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/spin') {
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(415,{error:'Yêu cầu không hợp lệ.'});
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4096) return send(413,{error:'Dữ liệu quá dài.'});
      }
      let input;
      try { input = JSON.parse(body); } catch { return send(400,{error:'Dữ liệu không hợp lệ.'}); }
      const {requestId, email, phone, birthDate} = input || {};
      if (birthDate != null && birthDate !== '' && !validBirthDate(birthDate)) {
        return send(400,{error:'Ngày sinh không hợp lệ.'});
      }
      const gmail = typeof email === 'string' && email.length <= 254 && /^[a-z0-9._%+-]+@gmail\.com$/i.test(email)
        ? email.toLowerCase().split('@')[0].split('+')[0].replaceAll('.','') : '';
      const number = normalizePhone(phone);
      if (!gmail || !validPhone.test(number) ||
          typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) {
        return send(400,{error:'Gmail hoặc số điện thoại không hợp lệ.'});
      }
      const outcome = await reserve({requestId,email:gmail+'@gmail.com',phone:number,birthDate:birthDate || null});
      return send(outcome.conflict ? 409 : 200,outcome);
    }
    return send(404,{error:'Không tìm thấy trang.'});
  } catch (error) {
    console.error('Request failed:', error.code || error.name);
    return send(503,{error:'Hệ thống tạm thời chưa phản hồi. Vui lòng thử lại.'});
  }
}).listen(Number(PORT),'0.0.0.0');
