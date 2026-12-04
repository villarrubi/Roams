import { randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { HttpError } from './http.js';
import { hashText } from './staff-store.js';

const durationMs = 2 * 60_000;
const denied = () =>
  new HttpError(403, 'passkey', 'No se pudo verificar la llave de acceso. Vuelve a intentarlo.');

export function adminPasskeys(store, origin, pending) {
  const rpID = new URL(origin).hostname;
  async function begin(account, { enrollmentCode, actor, digest } = {}) {
    const factor = store.passkeys.get(account.login);
    const register = !factor?.credentialId;
    if (
      register &&
      (actor ||
        typeof enrollmentCode !== 'string' ||
        !/^[\w-]{43}$/.test(enrollmentCode) ||
        !factor?.invitationHash ||
        factor.expiresAtMs <= Date.now() ||
        factor.invitationHash !== hashText(enrollmentCode))
    )
      throw new HttpError(
        403,
        'enrollmentCode',
        'Solicita al operador del servidor un código de vinculación e introdúcelo para registrar tu llave.',
      );
    const options = register
      ? await generateRegistrationOptions({
          rpName: 'Roams',
          rpID,
          userID: Buffer.from(account.handle),
          userName: account.email,
          timeout: durationMs,
          authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
        })
      : await generateAuthenticationOptions({
          rpID,
          timeout: durationMs,
          allowCredentials: [{ id: factor.credentialId }],
          userVerification: 'required',
        });
    const flow = randomBytes(32).toString('base64url');
    pending.put(
      flow,
      {
        login: account.login,
        generation: account.generation,
        challenge: options.challenge,
        invitationHash: factor.invitationHash,
        credentialId: factor.credentialId,
        bearer: actor?.token,
        digest,
        expiresAtMs: Date.now() + durationMs,
      },
      durationMs,
    );
    return { flow, action: register ? 'register' : 'authenticate', options };
  }
  async function finish({ flow, response }, actor, complete) {
    const step = pending.get(flow, true);
    if (!step || step.bearer !== actor?.token || !response || typeof response !== 'object')
      throw denied();
    function current() {
      const account = store.staff.get(step.login);
      const factor = store.passkeys.get(step.login);
      if (
        !account?.enabled ||
        account.passwordChangeRequired ||
        !account.roles.includes('admin') ||
        account.generation !== step.generation ||
        step.expiresAtMs <= Date.now() ||
        !factor ||
        factor.invitationHash !== step.invitationHash ||
        factor.credentialId !== step.credentialId ||
        (step.invitationHash && factor.expiresAtMs <= Date.now())
      )
        throw denied();
      return { account, factor };
    }
    const { account, factor } = current();
    const expected = {
      response,
      expectedChallenge: step.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    };
    let credential;
    let counter;
    try {
      if (step.invitationHash) {
        const result = await verifyRegistrationResponse(expected);
        if (!result.verified) throw denied();
        credential = result.registrationInfo.credential;
      } else {
        if (
          response.id !== factor.credentialId ||
          (response.response?.userHandle &&
            response.response.userHandle !== Buffer.from(account.handle).toString('base64url'))
        )
          throw denied();
        const result = await verifyAuthenticationResponse({
          ...expected,
          credential: {
            id: factor.credentialId,
            publicKey: Buffer.from(factor.publicKey, 'base64url'),
            counter: factor.counter,
          },
        });
        if (!result.verified) throw denied();
        counter = result.authenticationInfo.newCounter;
      }
    } catch {
      throw denied();
    }
    return store.write(() => {
      const latest = current();
      const accepted = credential
        ? store.passkeys.enroll(account.login, step.invitationHash, credential)
        : store.passkeys.advance(account.login, factor, counter);
      if (!accepted) throw denied();
      return complete(latest.account, step.digest, Boolean(credential));
    });
  }
  return { begin, finish };
}
