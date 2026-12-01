// -----------------------------------------------------------------------------
// MyHarvia cloud client (the API of the MyHarvia mobile app, unofficial).
//
//   - the endpoints (AppSync GraphQL URLs, Cognito pool and client ids) are
//     published by the cloud itself at https://prod.myharvia-cloud.net/<name>/endpoint;
//   - the login is a Cognito SRP flow (see srp.js), the ID token authorizes
//     every GraphQL call;
//   - a command is a `requestStateChange` mutation carrying the wanted state.
//
// `fetch` is injected: the tests run against a fake cloud, never the network.
// Never log the token or the password.
// -----------------------------------------------------------------------------

import { cognitoTimestamp, createSrpClient, padHex, signChallenge } from './srp.js';

export const MYHARVIA_BASE_URL = 'https://prod.myharvia-cloud.net';
export const COGNITO_REGION = 'eu-west-1';
const ENDPOINTS = ['users', 'device', 'data'];
const REQUEST_TIMEOUT_MS = 12_000;
// Renew the token a little before it expires, so a call never leaves with a stale one.
const TOKEN_MARGIN_MS = 120_000;

/** The cloud refused the account (wrong login or password). */
export class HarviaAuthError extends Error {}

export class HarviaClient {
  /**
   * @param {{ username: string, password: string, fetch?: typeof fetch, now?: () => number }} options
   */
  constructor({ username, password, fetch: fetchFn = globalThis.fetch, now = Date.now }) {
    this.username = username;
    this.password = password;
    this.fetch = fetchFn;
    this.now = now;
    this.endpoints = null;
    this.tokens = null;
  }

  async #json(url, init) {
    const response = await this.fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 403) {
      throw new HarviaAuthError(`The cloud answered HTTP ${response.status}`);
    }
    if (!response.ok && response.status !== 400) {
      throw new Error(`The cloud answered HTTP ${response.status}`);
    }
    const body = await response.json();
    if (response.status === 400) {
      const type = String(body.__type ?? '')
        .split('#')
        .pop();
      if (
        ['NotAuthorizedException', 'UserNotFoundException', 'UserNotConfirmedException'].includes(
          type,
        )
      ) {
        throw new HarviaAuthError('Wrong MyHarvia login or password');
      }
      throw new Error(`The cloud refused the request (${type || 'HTTP 400'})`);
    }
    return body;
  }

  async #loadEndpoints() {
    if (this.endpoints) {
      return this.endpoints;
    }
    const entries = await Promise.all(
      ENDPOINTS.map(async (name) => [
        name,
        await this.#json(`${MYHARVIA_BASE_URL}/${name}/endpoint`),
      ]),
    );
    this.endpoints = Object.fromEntries(entries);
    return this.endpoints;
  }

  #cognito(target, payload) {
    return this.#json(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(payload),
    });
  }

  #keepTokens(result, previousRefresh) {
    this.tokens = {
      idToken: result.IdToken,
      refreshToken: result.RefreshToken ?? previousRefresh,
      expiresAt: this.now() + (result.ExpiresIn ?? 3600) * 1000,
    };
  }

  /** Full SRP login. */
  async login() {
    const { users } = await this.#loadEndpoints();
    const srp = createSrpClient();
    const challenge = await this.#cognito('InitiateAuth', {
      AuthFlow: 'USER_SRP_AUTH',
      ClientId: users.clientId,
      AuthParameters: { USERNAME: this.username, SRP_A: padHex(srp.A) },
    });
    if (challenge.ChallengeName !== 'PASSWORD_VERIFIER') {
      throw new Error(`Unexpected Cognito challenge: ${challenge.ChallengeName}`);
    }
    const parameters = challenge.ChallengeParameters;
    const timestamp = cognitoTimestamp(new Date(this.now()));
    const { signature } = signChallenge(srp, parameters, {
      poolId: users.userPoolId,
      password: this.password,
      timestamp,
    });
    const answer = await this.#cognito('RespondToAuthChallenge', {
      ChallengeName: 'PASSWORD_VERIFIER',
      ClientId: users.clientId,
      ChallengeResponses: {
        USERNAME: parameters.USER_ID_FOR_SRP,
        PASSWORD_CLAIM_SECRET_BLOCK: parameters.SECRET_BLOCK,
        TIMESTAMP: timestamp,
        PASSWORD_CLAIM_SIGNATURE: signature,
      },
    });
    if (!answer.AuthenticationResult) {
      throw new Error(`Unexpected Cognito answer: ${answer.ChallengeName ?? 'no token'}`);
    }
    this.#keepTokens(answer.AuthenticationResult);
  }

  async #idToken() {
    if (this.tokens && this.now() < this.tokens.expiresAt - TOKEN_MARGIN_MS) {
      return this.tokens.idToken;
    }
    if (this.tokens?.refreshToken) {
      try {
        const { users } = await this.#loadEndpoints();
        const refreshed = await this.#cognito('InitiateAuth', {
          AuthFlow: 'REFRESH_TOKEN_AUTH',
          ClientId: users.clientId,
          AuthParameters: { REFRESH_TOKEN: this.tokens.refreshToken },
        });
        this.#keepTokens(refreshed.AuthenticationResult, this.tokens.refreshToken);
        return this.tokens.idToken;
      } catch {
        // A refused refresh token: fall back to a full login below.
      }
    }
    await this.login();
    return this.tokens.idToken;
  }

  async #graphql(endpoint, query, variables = {}, retried = false) {
    const endpoints = await this.#loadEndpoints();
    const token = await this.#idToken();
    let body;
    try {
      body = await this.#json(endpoints[endpoint].endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: token },
        body: JSON.stringify({
          operationName: query.startsWith('mutation') ? 'Mutation' : 'Query',
          variables,
          query,
        }),
      });
    } catch (err) {
      if (err instanceof HarviaAuthError && !retried) {
        // The token may simply have expired between the check and the call.
        this.tokens = null;
        return this.#graphql(endpoint, query, variables, true);
      }
      throw err;
    }
    const failure = body.errors?.[0];
    if (failure) {
      if (/unauthorized/i.test(failure.errorType ?? '')) {
        throw new HarviaAuthError(failure.message);
      }
      throw new Error(`MyHarvia error: ${failure.message}`);
    }
    return body.data;
  }

  /** Ids of the saunas of the account. */
  async listDevices() {
    const data = await this.#graphql('device', 'query Query {\n  getDeviceTree\n}\n');
    const tree = JSON.parse(data.getDeviceTree ?? '[]');
    return (tree[0]?.c ?? [])
      .map((entry) => entry?.i?.name ?? entry?.deviceId)
      .filter((id) => typeof id === 'string' && id !== '')
      .map((id) => ({ id }));
  }

  /** The state the controller last reported (target, active, light, status bits). */
  async getState(deviceId) {
    const data = await this.#graphql(
      'device',
      'query Query($deviceId: ID!) {\n  getDeviceState(deviceId: $deviceId) {\n    reported\n    timestamp\n  }\n}\n',
      { deviceId },
    );
    return JSON.parse(data.getDeviceState.reported);
  }

  /** The latest telemetry (cabin temperature, heating). */
  async getTelemetry(deviceId) {
    const data = await this.#graphql(
      'data',
      'query Query($deviceId: String!) {\n  getLatestData(deviceId: $deviceId) {\n    timestamp\n    data\n  }\n}\n',
      { deviceId },
    );
    return JSON.parse(data.getLatestData.data);
  }

  /** Ask the controller to change its state, e.g. `{ active: 1, targetTemp: 80 }`. */
  async setState(deviceId, payload) {
    await this.#graphql(
      'device',
      'mutation Mutation($deviceId: ID!, $state: AWSJSON!, $getFullState: Boolean) {\n  requestStateChange(deviceId: $deviceId, state: $state, getFullState: $getFullState)\n}\n',
      { deviceId, state: JSON.stringify(payload), getFullState: false },
    );
  }
}
