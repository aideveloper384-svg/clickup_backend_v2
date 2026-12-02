'use strict';

// Shared hosted-Supabase connection helper.
// Reads DATABASE_URL from .env.local first, then .env. Never prints secrets.

const fs = require('fs');
const path = require('path');
const dns = require('dns');
const dnsPromises = dns.promises;
const tls = require('tls');
const dotenv = require('dotenv');
const { Client } = require('pg');

// Some hosts advertise AAAA records that are not routable from the build agent.
// Prefer IPv4 while keeping TLS certificate verification fully enabled.
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const ROOT = path.resolve(__dirname, '..');
const CA_PATH = path.join(ROOT, 'certs', 'supabase-pooler-ca.pem');

const POOLER_HOSTS = [
  'aws-0-us-east-1.pooler.supabase.com',
  'aws-0-us-east-2.pooler.supabase.com',
  'aws-0-us-west-1.pooler.supabase.com',
  'aws-0-us-west-2.pooler.supabase.com',
  'aws-0-eu-west-1.pooler.supabase.com',
  'aws-0-eu-west-2.pooler.supabase.com',
  'aws-0-eu-west-3.pooler.supabase.com',
  'aws-0-eu-central-1.pooler.supabase.com',
  'aws-0-ap-southeast-1.pooler.supabase.com',
  'aws-0-ap-southeast-2.pooler.supabase.com',
  'aws-0-ap-northeast-1.pooler.supabase.com',
  'aws-0-ap-south-1.pooler.supabase.com',
  'aws-0-sa-east-1.pooler.supabase.com',
  'aws-0-ca-central-1.pooler.supabase.com',
  'aws-1-us-east-1.pooler.supabase.com',
  'aws-1-us-east-2.pooler.supabase.com',
  'aws-1-us-west-1.pooler.supabase.com',
  'aws-1-us-west-2.pooler.supabase.com',
  'aws-1-eu-west-1.pooler.supabase.com',
  'aws-1-eu-west-2.pooler.supabase.com',
  'aws-1-eu-central-1.pooler.supabase.com',
  'aws-1-ap-southeast-1.pooler.supabase.com',
  'aws-1-ap-southeast-2.pooler.supabase.com',
  'aws-1-ap-northeast-1.pooler.supabase.com',
  'aws-2-us-east-1.pooler.supabase.com',
  'aws-2-us-east-2.pooler.supabase.com',
  'aws-2-us-west-1.pooler.supabase.com',
  'aws-2-us-west-2.pooler.supabase.com',
  'aws-2-eu-west-1.pooler.supabase.com',
  'aws-2-eu-west-2.pooler.supabase.com',
  'aws-2-eu-central-1.pooler.supabase.com',
  'aws-2-ap-southeast-1.pooler.supabase.com',
  'aws-2-ap-southeast-2.pooler.supabase.com',
  'aws-2-ap-northeast-1.pooler.supabase.com',
];

// Supabase's pooler certificates are issued by its own private CA. Keep full
// certificate verification and trust that published root in addition to the
// Node.js built-in public roots.
function sslOptions(servername) {
  const ca = [...tls.rootCertificates];
  if (fs.existsSync(CA_PATH)) {
    ca.push(fs.readFileSync(CA_PATH, 'utf8'));
  }
  return { rejectUnauthorized: true, ca, servername };
}

async function ipv4For(hostname) {
  try {
    const addresses = await dnsPromises.lookup(hostname, { family: 4, all: true });
    return addresses[0]?.address ?? null;
  } catch (_) {
    return null;
  }
}

/**
 * Connect with verified TLS. If the configured direct host has no IPv4 route
 * from this machine, fall back to Supabase's official session pooler using the
 * same credentials (username becomes postgres.<project-ref>).
 */
async function connectDatabase(connectionString) {
  const url = new URL(connectionString);
  const port = Number(url.port || 5432);
  const database = decodeURIComponent(url.pathname.slice(1) || 'postgres');
  const password = decodeURIComponent(url.password);
  const user = decodeURIComponent(url.username);

  const directIp = await ipv4For(url.hostname);
  if (directIp) {
    const client = new Client({
      host: directIp,
      port,
      user,
      password,
      database,
      ssl: sslOptions(url.hostname),
      connectionTimeoutMillis: 10000,
    });
    try {
      await client.connect();
      return client;
    } catch (_) {
      try { await client.end(); } catch (_) {}
    }
  }

  const ref = url.hostname.replace(/^db\./, '').split('.')[0];
  for (const hostname of POOLER_HOSTS) {
    const ip = await ipv4For(hostname);
    if (!ip) continue;
    const client = new Client({
      host: ip,
      port,
      user: `postgres.${ref}`,
      password,
      database,
      ssl: sslOptions(hostname),
      connectionTimeoutMillis: 10000,
    });
    try {
      await client.connect();
      return client;
    } catch (_) {
      try { await client.end(); } catch (_) {}
    }
  }
  return null;
}

async function connectFromEnvironment() {
  loadEnvironment();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required.');
  }
  if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    throw new Error('DATABASE_URL must start with postgres:// or postgresql://.');
  }
  return connectDatabase(connectionString);
}

function loadEnvironment() {
  // dotenv does not override already-set variables, so .env.local wins.
  dotenv.config({ path: path.join(ROOT, '.env.local') });
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: path.join(ROOT, '.env') });
  }
}

module.exports = {
  ROOT,
  connectDatabase,
  connectFromEnvironment,
  loadEnvironment,
};
