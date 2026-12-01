// -----------------------------------------------------------------------------
// AWS Cognito "USER_SRP_AUTH" (Secure Remote Password), written with
// node:crypto only: the integration has no dependency but the SDK.
//
// MyHarvia logs users in through a Cognito user pool, and that pool answers the
// SRP flow only: the password never travels, the client proves it knows it.
// The maths follow amazon-cognito-identity-js (RFC 5054, 3072-bit group).
// -----------------------------------------------------------------------------

import { createHash, createHmac, randomBytes } from 'node:crypto';

const N_HEX = [
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74',
  '020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F1437',
  '4FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED',
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF05',
  '98DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB',
  '9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B',
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF695581718',
  '3995497CEA956AE515D2261898FA051015728E5A8AAAC42DAD33170D04507A33',
  'A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7',
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864',
  'D87602733EC86A64521F2B18177B200CBBE117577A615D6C770988C0BAD946E2',
  '08E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF',
].join('');

export const N = BigInt(`0x${N_HEX}`);
export const G = 2n;

const sha256 = (...buffers) => {
  const hash = createHash('sha256');
  for (const buffer of buffers) {
    hash.update(buffer);
  }
  return hash.digest();
};

const bigFromBuffer = (buffer) => BigInt(`0x${buffer.toString('hex') || '0'}`);

/**
 * Hex of a big integer the way Cognito pads it: an even number of digits, and
 * a leading 00 when the top bit is set (the value stays positive).
 */
export function padHex(value) {
  let hex = value.toString(16);
  if (hex.length % 2 === 1) {
    hex = `0${hex}`;
  } else if (/^[89a-f]/i.test(hex)) {
    hex = `00${hex}`;
  }
  return hex;
}

const padBuffer = (value) => Buffer.from(padHex(value), 'hex');

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) {
      result = (result * b) % modulus;
    }
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

export const K = bigFromBuffer(sha256(padBuffer(N), padBuffer(G)));

/** Cognito wants "Tue Dec 1 21:07:22 UTC 2026" (day of month without padding). */
export function cognitoTimestamp(date = new Date()) {
  const text = date.toUTCString(); // "Tue, 01 Dec 2026 21:07:22 GMT"
  const [, weekday, day, month, year, time] = text.match(/^(\w+), (\d+) (\w+) (\d+) ([\d:]+)/);
  return `${weekday} ${month} ${Number(day)} ${time} UTC ${year}`;
}

/**
 * First step: the client's ephemeral key pair. `privateKey` is injectable so
 * the tests are deterministic; in production it is 256 random bits.
 */
export function createSrpClient(privateKey = bigFromBuffer(randomBytes(32))) {
  return { a: privateKey, A: modPow(G, privateKey, N) };
}

/** HKDF-SHA256 (one block): extract with u as salt, expand with a fixed info. */
export function deriveKey(S, u) {
  const prk = createHmac('sha256', padBuffer(u)).update(padBuffer(S)).digest();
  return createHmac('sha256', prk)
    .update(Buffer.concat([Buffer.from('Caldera Derived Key', 'utf8'), Buffer.from([1])]))
    .digest()
    .subarray(0, 16);
}

/**
 * Second step: answer the PASSWORD_VERIFIER challenge.
 * @param {{ a: bigint, A: bigint }} client from createSrpClient
 * @param {object} challenge the Cognito challenge parameters
 * @param {{ poolId: string, password: string, timestamp: string }} options
 * @returns {{ signature: string, hkdfKey: Buffer }}
 */
export function signChallenge(client, challenge, { poolId, password, timestamp }) {
  const poolName = poolId.split('_')[1];
  const {
    USER_ID_FOR_SRP: userId,
    SALT: saltHex,
    SRP_B: bHex,
    SECRET_BLOCK: secretBlock,
  } = challenge;
  const B = BigInt(`0x${bHex}`);
  if (B % N === 0n) {
    throw new Error('Invalid SRP server value');
  }
  const u = bigFromBuffer(sha256(padBuffer(client.A), padBuffer(B)));
  const identityHash = sha256(Buffer.from(`${poolName}${userId}:${password}`, 'utf8'));
  const x = bigFromBuffer(sha256(padBuffer(BigInt(`0x${saltHex}`)), identityHash));
  const gx = modPow(G, x, N);
  const base = (((B - K * gx) % N) + N) % N;
  const S = modPow(base, client.a + u * x, N);

  const hkdfKey = deriveKey(S, u);

  const signature = createHmac('sha256', hkdfKey)
    .update(
      Buffer.concat([
        Buffer.from(poolName, 'utf8'),
        Buffer.from(userId, 'utf8'),
        Buffer.from(secretBlock, 'base64'),
        Buffer.from(timestamp, 'utf8'),
      ]),
    )
    .digest('base64');
  return { signature, hkdfKey };
}
