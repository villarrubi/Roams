import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import forge from 'node-forge';

function issueCertificate(name, serial, issuer) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.serialNumber = serial;
  cert.publicKey = keys.publicKey;
  cert.validity.notAfter = new Date(Date.now() + 24 * 60 * 60 * 1000);
  cert.setSubject([{ name: 'commonName', value: name }]);
  cert.setIssuer((issuer?.cert ?? cert).subject.attributes);
  cert.setExtensions(
    issuer
      ? [{ name: 'extKeyUsage', clientAuth: true }]
      : [
          { name: 'basicConstraints', cA: true },
          { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }] },
        ],
  );
  cert.sign(issuer?.key ?? keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

export function createCensusCertificates(directory) {
  const server = issueCertificate('localhost', '01');
  const client = issueCertificate('Titular de prueba', '02', server);
  const passphrase = randomBytes(24).toString('hex');
  const bundle = forge.pkcs12.toPkcs12Asn1(client.key, [client.cert, server.cert], passphrase);
  const path = join(directory, 'cliente.p12');
  writeFileSync(path, forge.asn1.toDer(bundle).getBytes(), { encoding: 'latin1', mode: 0o600 });
  const ca = forge.pki.certificateToPem(server.cert);
  return {
    env: { ROAMS_AEAT_PFX_PATH: path, ROAMS_AEAT_PFX_PASSWORD: passphrase },
    serverOptions: {
      key: forge.pki.privateKeyToPem(server.key),
      cert: ca,
      ca,
      requestCert: true,
      rejectUnauthorized: true,
    },
  };
}
