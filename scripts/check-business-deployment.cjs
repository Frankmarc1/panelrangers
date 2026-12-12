// Read deployment metadata only. Never serialize function environment variables.
const fs = require('node:fs');
const path = require('node:path');
const backend = process.env.BUSINESS_BACKEND_DIR || path.resolve(__dirname, '../../Funciones/functions');
const admin = require(path.join(backend, 'node_modules/firebase-admin'));
admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: 'rangers-37359' });
const names = ['registerBusinessOwner', 'activateVeryGoStore', 'createBusinessStore', 'updateBusinessStore',
  'getBusinessTeam', 'upsertBusinessTeamMember', 'getBusinessAgencyOrders', 'getBusinessAgencyReports',
  'adminCreateBusinessStore', 'enableBusinessOwnerMobileAccess', 'linkBusinessAgencyRestaurant',
  'provisionBusinessFromAgency', 'unlinkBusinessAgencyRestaurant', 'onBusinessAgencyRenamed', 'replaceEmpresaAccountAccess', 'updateAgencyRestaurantLocation', 'updateAgencyRestaurant', 'createAgencyRestaurant'];
async function main() {
  const credentials = await admin.app().options.credential.getAccessToken();
  const response = await fetch('https://cloudfunctions.googleapis.com/v2/projects/rangers-37359/locations/us-central1/functions?pageSize=1000',
    { headers: { Authorization: `Bearer ${credentials.access_token}` } });
  if (!response.ok) throw new Error(`Deployment verification HTTP ${response.status}`);
  const data = await response.json();
  const functions = names.map(name => {
    const fn = data.functions?.find(f => f.name.endsWith(`/${name}`));
    if (!fn) return { name, state: 'NOT_FOUND' };
    return { name, region: 'us-central1', state: fn.state, updateTime: fn.updateTime, revision: fn.serviceConfig?.revision,
      runtime: fn.buildConfig?.runtime, cpu: fn.serviceConfig?.availableCpu, memory: fn.serviceConfig?.availableMemory,
      maxInstances: fn.serviceConfig?.maxInstanceCount, concurrency: fn.serviceConfig?.maxInstanceRequestConcurrency,
      businessAccessReady: fn.serviceConfig?.environmentVariables?.BUSINESS_ACCESS_READY === 'true',
      operationalGateApplies: !['onBusinessAgencyRenamed', 'replaceEmpresaAccountAccess', 'updateAgencyRestaurantLocation', 'updateAgencyRestaurant', 'createAgencyRestaurant', 'linkBusinessAgencyRestaurant', 'unlinkBusinessAgencyRestaurant'].includes(name),
      ...(fn.stateMessages?.length ? { messages: fn.stateMessages.map(m => m.message) } : {}) };
  });
  const report = { checkedAt: new Date().toISOString(), functions };
  fs.writeFileSync('docs/business-access/deployment-status.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => admin.app().delete());
