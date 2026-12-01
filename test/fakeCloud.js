// A fake MyHarvia cloud: the endpoints, a Cognito user pool speaking the SRP
// flow (server side, written independently of the client) and the GraphQL
// API. Tests never touch the network.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { G, K, N, deriveKey, padHex } from '../src/harvia/srp.js';

const POOL_ID = 'eu-west-1_TestPool';
const sha = (...parts) => {
  const hash = createHash('sha256');
  parts.forEach((part) => hash.update(part));
  return hash.digest();
};
const pad = (value) => Buffer.from(padHex(value), 'hex');
const big = (buffer) => BigInt(`0x${buffer.toString('hex')}`);
function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = base % modulus;
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
  }
  return result;
}

export function createFakeCloud({ email = 'me@example.com', password = 'p4ss' } = {}) {
  const saltHex = randomBytes(16).toString('hex');
  const secretBlock = randomBytes(24).toString('base64');
  const poolName = POOL_ID.split('_')[1];
  const x = big(
    sha(pad(BigInt(`0x${saltHex}`)), sha(Buffer.from(`${poolName}${email}:${password}`))),
  );
  const verifier = modPow(G, x, N);
  const state = { b: 0n, A: 0n, B: 0n };

  const cloud = {
    calls: [],
    logins: 0,
    refreshes: 0,
    reported: { 'SAUNA-1': { active: 0, light: 0, targetTemp: 70, statusCodes: '0' } },
    telemetry: { 'SAUNA-1': { temperature: 21 } },
    commands: [],
  };

  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const failure = (type) => json({ __type: type }, 400);

  cloud.fetch = async (url, init = {}) => {
    cloud.calls.push(url);
    const body = init.body ? JSON.parse(init.body) : {};
    const target = init.headers?.['x-amz-target'];
    const endpoint = url.match(/myharvia-cloud\.net\/(\w+)\/endpoint/)?.[1];
    if (endpoint) {
      return json({
        endpoint: `https://${endpoint}.appsync-api.eu-west-1.amazonaws.com/graphql`,
        userPoolId: POOL_ID,
        clientId: 'client-id',
      });
    }
    if (target?.endsWith('InitiateAuth') && body.AuthFlow === 'USER_SRP_AUTH') {
      if (body.AuthParameters.USERNAME !== email) return failure('UserNotFoundException');
      state.A = BigInt(`0x${body.AuthParameters.SRP_A}`);
      state.b = big(randomBytes(32));
      state.B = (K * verifier + modPow(G, state.b, N)) % N;
      return json({
        ChallengeName: 'PASSWORD_VERIFIER',
        ChallengeParameters: {
          USER_ID_FOR_SRP: email,
          SALT: saltHex,
          SRP_B: state.B.toString(16),
          SECRET_BLOCK: secretBlock,
        },
      });
    }
    if (target?.endsWith('InitiateAuth') && body.AuthFlow === 'REFRESH_TOKEN_AUTH') {
      cloud.refreshes += 1;
      return json({
        AuthenticationResult: {
          IdToken: `id-${cloud.logins}-r${cloud.refreshes}`,
          ExpiresIn: 3600,
        },
      });
    }
    if (target?.endsWith('RespondToAuthChallenge')) {
      const answers = body.ChallengeResponses;
      const u = big(sha(pad(state.A), pad(state.B)));
      const S = modPow((state.A * modPow(verifier, u, N)) % N, state.b, N);
      const expected = createHmac('sha256', deriveKey(S, u))
        .update(
          Buffer.concat([
            Buffer.from(poolName),
            Buffer.from(email),
            Buffer.from(secretBlock, 'base64'),
            Buffer.from(answers.TIMESTAMP),
          ]),
        )
        .digest('base64');
      if (answers.PASSWORD_CLAIM_SIGNATURE !== expected) return failure('NotAuthorizedException');
      cloud.logins += 1;
      return json({
        AuthenticationResult: {
          IdToken: `id-${cloud.logins}`,
          RefreshToken: 'refresh',
          ExpiresIn: 3600,
        },
      });
    }
    // GraphQL (AppSync): the ID token goes straight in the authorization header.
    if (!String(init.headers?.authorization ?? '').startsWith('id-')) return json({}, 401);
    const { query, variables } = body;
    if (query.includes('getDeviceTree')) {
      const children = Object.keys(cloud.reported).map((name) => ({ i: { name } }));
      return json({ data: { getDeviceTree: JSON.stringify([{ c: children }]) } });
    }
    if (query.includes('getDeviceState')) {
      const reported = cloud.reported[variables.deviceId];
      return json({ data: { getDeviceState: { reported: JSON.stringify(reported) } } });
    }
    if (query.includes('getLatestData')) {
      return json({
        data: {
          getLatestData: { data: JSON.stringify(cloud.telemetry[variables.deviceId] ?? {}) },
        },
      });
    }
    if (query.includes('requestStateChange')) {
      const change = JSON.parse(variables.state);
      cloud.commands.push({ deviceId: variables.deviceId, change });
      Object.assign(cloud.reported[variables.deviceId], change);
      return json({ data: { requestStateChange: '{}' } });
    }
    return json({ errors: [{ message: 'unknown query' }] });
  };
  return cloud;
}
