import { generateKeyPairSync } from 'node:crypto';

// Prints a new ES256 (P-256) key pair as .env lines. Nothing is written to disk.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const oneLine = (pem: string) => pem.trim().replaceAll('\n', '\\n');

console.log(
  `JWT_PRIVATE_KEY="${oneLine(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString())}"`,
);
console.log(
  `JWT_PUBLIC_KEY="${oneLine(publicKey.export({ type: 'spki', format: 'pem' }).toString())}"`,
);
