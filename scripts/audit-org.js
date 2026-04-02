const https = require('https');
const http = require('http');
const url = require('url');

// Usage: node audit-org.js [instance-url] [username] [password]
// Or set env vars: SF_INSTANCE_URL, SF_USERNAME, SF_PASSWORD
const ORG_URL = process.argv[2] || process.env.SF_INSTANCE_URL || 'https://cu1773164577154.lightning.force.com';
const USERNAME = process.argv[3] || process.env.SF_USERNAME || 'grygorii.bielan@customertimes.com2026_03_10_19-34-52.demo';
const PASSWORD = process.argv[4] || process.env.SF_PASSWORD || '03172026CT!';
const API_VERSION = '59.0';

function soapLogin(loginUrl, username, password) {
  return new Promise((resolve, reject) => {
    const soapBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="urn:partner.soap.sforce.com">
  <soap:Body>
    <tns:login>
      <tns:username>${username}</tns:username>
      <tns:password>${password}</tns:password>
    </tns:login>
  </soap:Body>
</soap:Envelope>`;

    // Use login.salesforce.com for SOAP login
    const parsed = url.parse('https://login.salesforce.com/services/Soap/u/' + API_VERSION);
    const options = {
      hostname: parsed.hostname,
      port: 443,
      path: parsed.path,
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=UTF-8',
        'SOAPAction': 'login',
        'Content-Length': Buffer.byteLength(soapBody)
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          // Try to extract fault message
          const faultMatch = data.match(/<faultstring>(.*?)<\/faultstring>/);
          reject(new Error(`SOAP login failed (${res.statusCode}): ${faultMatch ? faultMatch[1] : data.substring(0, 500)}`));
          return;
        }
        const tokenMatch = data.match(/<sessionId>(.*?)<\/sessionId>/);
        const urlMatch = data.match(/<serverUrl>(.*?)<\/serverUrl>/);
        if (!tokenMatch || !urlMatch) {
          reject(new Error('Could not parse login response: ' + data.substring(0, 500)));
          return;
        }
        // Extract instance URL from serverUrl
        const serverUrl = urlMatch[1];
        const instanceUrl = serverUrl.match(/(https:\/\/[^/]+)/)[1];
        resolve({ accessToken: tokenMatch[1], instanceUrl });
      });
    });
    req.on('error', reject);
    req.write(soapBody);
    req.end();
  });
}

function sfRequest(instanceUrl, accessToken, path) {
  return new Promise((resolve, reject) => {
    const parsed = url.parse(instanceUrl + path);
    const options = {
      hostname: parsed.hostname,
      port: 443,
      path: parsed.path,
      method: 'GET',
      headers: {
        'Authorization': 'Bearer ' + accessToken,
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`API request failed (${res.statusCode}): ${data.substring(0, 500)}`));
          return;
        }
        resolve(JSON.parse(data));
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function sfToolingQuery(instanceUrl, accessToken, query) {
  const encodedQuery = encodeURIComponent(query);
  return sfRequest(instanceUrl, accessToken, `/services/data/v${API_VERSION}/tooling/query/?q=${encodedQuery}`);
}

function sfQuery(instanceUrl, accessToken, query) {
  const encodedQuery = encodeURIComponent(query);
  return sfRequest(instanceUrl, accessToken, `/services/data/v${API_VERSION}/query/?q=${encodedQuery}`);
}

async function main() {
  console.log('=== Salesforce Org Audit ===\n');
  console.log(`Connecting to: ${ORG_URL}`);
  console.log(`Username: ${USERNAME}\n`);

  // Step 1: Login
  console.log('Authenticating via SOAP API...');
  let accessToken, instanceUrl;
  try {
    const loginResult = await soapLogin(ORG_URL, USERNAME, PASSWORD);
    accessToken = loginResult.accessToken;
    instanceUrl = loginResult.instanceUrl;
    console.log(`Authenticated successfully. Instance: ${instanceUrl}\n`);
  } catch (err) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }

  // Step 2: Org Info
  console.log('--- Org Information ---');
  try {
    const orgInfo = await sfQuery(instanceUrl, accessToken,
      "SELECT Id, Name, OrganizationType, IsSandbox, InstanceName, NamespacePrefix FROM Organization");
    if (orgInfo.records && orgInfo.records.length > 0) {
      const org = orgInfo.records[0];
      console.log(`  Name: ${org.Name}`);
      console.log(`  Type: ${org.OrganizationType}`);
      console.log(`  Sandbox: ${org.IsSandbox}`);
      console.log(`  Instance: ${org.InstanceName}`);
      console.log(`  Namespace: ${org.NamespacePrefix || 'None'}`);
    }
  } catch (err) {
    console.log(`  Could not fetch org info: ${err.message}`);
  }
  console.log();

  // Step 3: Installed Packages
  console.log('--- Installed Managed Packages ---');
  try {
    const packages = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT Id, SubscriberPackage.Name, SubscriberPackage.NamespacePrefix,
              SubscriberPackageVersion.Name, SubscriberPackageVersion.MajorVersion,
              SubscriberPackageVersion.MinorVersion, SubscriberPackageVersion.PatchVersion,
              SubscriberPackageVersion.BuildNumber
       FROM InstalledSubscriberPackage
       ORDER BY SubscriberPackage.Name`);

    if (packages.records && packages.records.length > 0) {
      console.log(`  Found ${packages.records.length} managed package(s):\n`);
      packages.records.forEach((pkg, i) => {
        const sp = pkg.SubscriberPackage;
        const ver = pkg.SubscriberPackageVersion;
        const version = `${ver.MajorVersion}.${ver.MinorVersion}.${ver.PatchVersion}` +
                        (ver.BuildNumber ? `.${ver.BuildNumber}` : '');
        console.log(`  ${i + 1}. ${sp.Name}`);
        console.log(`     Namespace: ${sp.NamespacePrefix}`);
        console.log(`     Version: ${version} (${ver.Name})`);
        console.log();
      });
    } else {
      console.log('  No managed packages found.');
    }
  } catch (err) {
    console.log(`  Could not fetch packages: ${err.message}`);
  }

  // Step 4: Custom Objects
  console.log('--- Custom Objects ---');
  try {
    const objects = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT DeveloperName, NamespacePrefix, Description
       FROM CustomObject
       WHERE ManageableState = 'unmanaged'
       ORDER BY DeveloperName`);
    if (objects.records && objects.records.length > 0) {
      console.log(`  Found ${objects.records.length} custom object(s):\n`);
      objects.records.forEach((obj) => {
        const ns = obj.NamespacePrefix ? `(${obj.NamespacePrefix}) ` : '';
        console.log(`  - ${ns}${obj.DeveloperName}__c`);
      });
    } else {
      console.log('  No unmanaged custom objects found.');
    }
  } catch (err) {
    console.log(`  Could not fetch custom objects: ${err.message}`);
  }
  console.log();

  // Step 5: Apex Classes
  console.log('--- Apex Classes (unmanaged) ---');
  try {
    const classes = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT Name, NamespacePrefix, Status, ApiVersion
       FROM ApexClass
       WHERE NamespacePrefix = null
       ORDER BY Name`);
    if (classes.records && classes.records.length > 0) {
      console.log(`  Found ${classes.records.length} unmanaged Apex class(es):\n`);
      classes.records.forEach(cls => {
        console.log(`  - ${cls.Name} (API v${cls.ApiVersion}, ${cls.Status})`);
      });
    } else {
      console.log('  No unmanaged Apex classes found.');
    }
  } catch (err) {
    console.log(`  Could not fetch Apex classes: ${err.message}`);
  }
  console.log();

  // Step 6: Apex Triggers
  console.log('--- Apex Triggers (unmanaged) ---');
  try {
    const triggers = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT Name, TableEnumOrId, Status, ApiVersion
       FROM ApexTrigger
       WHERE NamespacePrefix = null
       ORDER BY Name`);
    if (triggers.records && triggers.records.length > 0) {
      console.log(`  Found ${triggers.records.length} unmanaged trigger(s):\n`);
      triggers.records.forEach(trg => {
        console.log(`  - ${trg.Name} on ${trg.TableEnumOrId} (API v${trg.ApiVersion}, ${trg.Status})`);
      });
    } else {
      console.log('  No unmanaged triggers found.');
    }
  } catch (err) {
    console.log(`  Could not fetch triggers: ${err.message}`);
  }
  console.log();

  // Step 7: Flows
  console.log('--- Active Flows ---');
  try {
    const flows = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT Definition.DeveloperName, Definition.NamespacePrefix, VersionNumber, ProcessType, Status
       FROM FlowVersion
       WHERE Status = 'Active'
       ORDER BY Definition.DeveloperName`);
    if (flows.records && flows.records.length > 0) {
      console.log(`  Found ${flows.records.length} active flow(s):\n`);
      flows.records.forEach(f => {
        const ns = f.Definition.NamespacePrefix ? `(${f.Definition.NamespacePrefix}) ` : '';
        console.log(`  - ${ns}${f.Definition.DeveloperName} v${f.VersionNumber} [${f.ProcessType}]`);
      });
    } else {
      console.log('  No active flows found.');
    }
  } catch (err) {
    console.log(`  Could not fetch flows: ${err.message}`);
  }
  console.log();

  // Step 8: Connected Apps
  console.log('--- Connected Apps ---');
  try {
    const apps = await sfToolingQuery(instanceUrl, accessToken,
      `SELECT Name, NamespacePrefix FROM ConnectedApplication ORDER BY Name`);
    if (apps.records && apps.records.length > 0) {
      console.log(`  Found ${apps.records.length} connected app(s):\n`);
      apps.records.forEach(app => {
        const ns = app.NamespacePrefix ? `(${app.NamespacePrefix}) ` : '';
        console.log(`  - ${ns}${app.Name}`);
      });
    } else {
      console.log('  No connected apps found.');
    }
  } catch (err) {
    console.log(`  Could not fetch connected apps: ${err.message}`);
  }
  console.log();

  console.log('=== Audit Complete ===');
}

main().catch(err => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
