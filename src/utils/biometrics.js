// Utility per autenticazione biometrica nativa W3C WebAuthn (Face ID / Touch ID / Windows Hello)

export async function isBiometricsAvailable() {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function isBiometricsEnabled() {
  if (typeof localStorage === 'undefined') return false;
  return Boolean(localStorage.getItem('finance_app_biometric_id'));
}

export async function registerBiometrics(userEmail = 'utente@finance.local') {
  if (!window.PublicKeyCredential) {
    throw new Error('La biometria non è supportata da questo browser o dispositivo.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'FinanceApp PWA' },
      user: {
        id: userId,
        name: userEmail,
        displayName: 'Utente FinanceApp'
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256 (ECDSA)
        { type: 'public-key', alg: -257 }  // RS256 (RSA)
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required'
      },
      timeout: 60000
    }
  });

  if (credential && credential.rawId) {
    const credIdBase64 = btoa(String.fromCharCode(...new Uint8Array(credential.rawId)));
    localStorage.setItem('finance_app_biometric_id', credIdBase64);
    return true;
  }

  return false;
}

export async function authenticateWithBiometrics() {
  if (!isBiometricsEnabled() || !window.PublicKeyCredential) return false;

  const credIdBase64 = localStorage.getItem('finance_app_biometric_id');
  if (!credIdBase64) return false;

  try {
    const rawIdStr = atob(credIdBase64);
    const rawId = new Uint8Array(rawIdStr.length);
    for (let i = 0; i < rawIdStr.length; i++) {
      rawId[i] = rawIdStr.charCodeAt(i);
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{
          type: 'public-key',
          id: rawId,
          transports: ['internal']
        }],
        userVerification: 'required',
        timeout: 60000
      }
    });

    return Boolean(assertion);
  } catch (err) {
    console.warn('Autenticazione biometrica fallita o annullata:', err);
    return false;
  }
}

export function disableBiometrics() {
  localStorage.removeItem('finance_app_biometric_id');
}
