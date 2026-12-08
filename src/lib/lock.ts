// App lock: a PIN (stored only as a salted hash on this device) plus optional
// fingerprint / face unlock through the device's own authenticator (WebAuthn).
// This guards the app on a shared or lost device; the data itself is protected
// on the server by the account sign-in.

const K = { pin: 'lock.pin', salt: 'lock.salt', cred: 'lock.cred', timeout: 'lock.timeoutMin' }

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function hash(pin: string, salt: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))
  return b64(buf)
}

export const lockEnabled = () => !!localStorage.getItem(K.pin)
export const biometricEnabled = () => !!localStorage.getItem(K.cred)
export const lockTimeoutMin = () => Number(localStorage.getItem(K.timeout) ?? 5)
export const setLockTimeoutMin = (m: number) => localStorage.setItem(K.timeout, String(m))

export async function setPin(pin: string) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)).buffer)
  localStorage.setItem(K.salt, salt)
  localStorage.setItem(K.pin, await hash(pin, salt))
}
export async function checkPin(pin: string) {
  const salt = localStorage.getItem(K.salt) ?? ''
  return (await hash(pin, salt)) === localStorage.getItem(K.pin)
}
export function disableLock() {
  Object.values(K).forEach((k) => localStorage.removeItem(k))
}

export async function biometricAvailable() {
  return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
}

export async function enableBiometric() {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'תקציב אישי', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'local', displayName: 'תקציב אישי' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('cancelled')
  localStorage.setItem(K.cred, b64(cred.rawId))
}
export const disableBiometric = () => localStorage.removeItem(K.cred)

export async function unlockBiometric() {
  const id = localStorage.getItem(K.cred)
  if (!id) return false
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(id) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return !!res
  } catch {
    return false
  }
}
