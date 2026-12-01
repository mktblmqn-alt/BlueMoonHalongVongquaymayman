export function databaseUrl() {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) throw new Error('DATABASE_URL is missing. Set it in Render → Environment.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  // Preserve certificate and hostname checks as pg changes its sslmode defaults.
  if (url.searchParams.get('sslmode') === 'require' && url.searchParams.get('uselibpqcompat') !== 'true') {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.href;
}

export function adminPassword() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password?.trim()) {
    throw new Error('ADMIN_PASSWORD is missing. Set it in Render → Environment.');
  }
  if (password.length < 24) {
    throw new Error('ADMIN_PASSWORD must have at least 24 characters.');
  }
  return password;
}
