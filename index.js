require('dotenv').config({ override: true });

const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');

const {
  INTUIT_CLIENT_ID,
  INTUIT_CLIENT_SECRET,
  QBO_REALM_ID
} = process.env;

function updateEnvValue(key, value) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  const regex = new RegExp(`^${key}=.*$`, 'm');

  if (regex.test(envContent)) {
    const updated = envContent.replace(regex, `${key}=${value}`);
    fs.writeFileSync(envPath, updated);
  } else {
    fs.writeFileSync(envPath, `${envContent}\n${key}=${value}\n`);
  }
}

async function refreshTokens() {
  const tokenUrl = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';

  const basicAuth = Buffer.from(
    `${INTUIT_CLIENT_ID}:${INTUIT_CLIENT_SECRET}`
  ).toString('base64');

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: process.env.QBO_REFRESH_TOKEN
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body
  });

  const text = await res.text();

  if (!res.ok) {
    throw new Error(`Refresh failed: ${res.status} ${text}`);
  }

  const data = JSON.parse(text);

  updateEnvValue('QBO_ACCESS_TOKEN', data.access_token);
  updateEnvValue('QBO_REFRESH_TOKEN', data.refresh_token);

  process.env.QBO_ACCESS_TOKEN = data.access_token;
  process.env.QBO_REFRESH_TOKEN = data.refresh_token;

  return data.access_token;
}

async function qboFetch(urlPath) {
  const baseUrl = `https://sandbox-quickbooks.api.intuit.com/v3/company/${QBO_REALM_ID}`;
  let accessToken = process.env.QBO_ACCESS_TOKEN;

  let res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  let text = await res.text();

  if (res.status === 401) {
    console.log('Access token expired. Refreshing...');
    accessToken = await refreshTokens();

    res = await fetch(`${baseUrl}${urlPath}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    });

    text = await res.text();
  }

  if (!res.ok) {
    throw new Error(`QBO request failed: ${res.status} ${text}`);
  }

  return JSON.parse(text);
}

async function main() {
  try {
    const query = encodeURIComponent("SELECT * FROM Item WHERE Type = 'Inventory' MAXRESULTS 5");
    const data = await qboFetch(`/query?query=${query}`);

    const items = data.QueryResponse?.Item || [];

    console.log('Inventory items returned:', items.length);

    items.forEach((item, index) => {
      console.log(`${index}: ${item.Name}`);
    });
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

main();