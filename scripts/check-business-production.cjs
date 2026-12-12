// Read-only verification. Credentials are supplied through ADC; never print tokens or setup links.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const backend = process.env.BUSINESS_BACKEND_DIR || path.resolve(__dirname, '../../Funciones/functions');
const admin = require(path.join(backend, 'node_modules/firebase-admin'));
admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: 'rangers-37359' });
const clean = value => JSON.parse(JSON.stringify(value, (key, data) => data?.path && typeof data.get === 'function' ? { path: data.path } : data));
const checksum = data => crypto.createHash('sha256').update(data.replace(/\r\n/g, '\n').trim()).digest('hex');
async function main() {
  const baseline = JSON.parse(fs.readFileSync('docs/business-access/production-baseline.json', 'utf8'));
  const checks = [];
  for (const entry of baseline.accounts) {
    const user = await admin.auth().getUserByEmail(entry.email);
    const doc = await admin.firestore().doc(`accounts/empresas/account_empresa/${user.uid}`).get();
    assert.equal(user.uid, entry.uid); assert.equal(user.disabled, entry.authDisabled);
    assert.deepEqual(user.providerData.map(p => p.providerId), entry.providers);
    assert.equal(user.tokensValidAfterTime, entry.tokensValidAfterTime);
    assert.deepEqual(clean(doc.data()), entry.account);
    checks.push({ email: entry.email, uid: user.uid, status: doc.data().status, mobileAccess: doc.data().mobileAccess ?? null, unchanged: true });
  }
  const credentials = await admin.app().options.credential.getAccessToken();
  const headers = { Authorization: `Bearer ${credentials.access_token}` };
  async function get(url) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`Verification HTTP ${response.status}`);
    return response.json();
  }
  const release = await get('https://firebaserules.googleapis.com/v1/projects/rangers-37359/releases/cloud.firestore');
  const ruleset = await get(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
  const source = ruleset.source.files.find(f => f.name.endsWith('.rules')).content;
  const report = { checkedAt: new Date().toISOString(), accounts: checks, ruleset: release.rulesetName,
    newRulesDeployed: checksum(source) === checksum(fs.readFileSync('firestore.rules', 'utf8')),
    productionRulesUnchanged: checksum(source) === checksum(fs.readFileSync('docs/business-access/deployed-before.rules', 'utf8')) };
  fs.writeFileSync('docs/business-access/production-verification.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => admin.app().delete());
