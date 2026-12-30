import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

const utf8 = new TextEncoder();
const encode = isoBase64URL.fromBuffer;
const decode = isoBase64URL.toBuffer;

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function clientData(type: "webauthn.create" | "webauthn.get", challenge: string, origin: string) {
  return utf8.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
}

async function authenticatorData(rpId: string, flags: number, counter: number) {
  const hash = await crypto.subtle.digest("SHA-256", utf8.encode(rpId));
  const bytes = new Uint8Array(37);
  bytes.set(new Uint8Array(hash));
  bytes[32] = flags;
  new DataView(bytes.buffer).setUint32(33, counter);
  return bytes;
}

function derInteger(bytes: Uint8Array) {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start++;
  const value = bytes.subarray(start);
  const padding = value[0]! >= 0x80 ? [0] : [];
  return concat(Uint8Array.of(0x02, value.length + padding.length, ...padding), value);
}

function derSignature(raw: Uint8Array) {
  const r = derInteger(raw.subarray(0, 32));
  const s = derInteger(raw.subarray(32));
  return concat(Uint8Array.of(0x30, r.length + s.length), r, s);
}

/** テストごとに生成した P-256 鍵で WebAuthn 登録と認証の正常応答を作る。 */
export async function createWebAuthnAuthenticator() {
  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { x, y } = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const credentialId = crypto.getRandomValues(new Uint8Array(32));
  const id = encode(credentialId);
  const publicKey = isoCBOR.encode(new Map<number, number | Uint8Array>([
    [1, 2], // kty: EC2
    [3, -7], // alg: ES256
    [-1, 1], // crv: P-256
    [-2, decode(x!)],
    [-3, decode(y!)],
  ]));
  let counter = 0;

  return {
    id,
    async register(options: PublicKeyCredentialCreationOptionsJSON, origin: string, userVerified = true): Promise<RegistrationResponseJSON> {
      const data = clientData("webauthn.create", options.challenge, origin);
      // UP, BE, BS, AT と任意の UV。続けて AAGUID と credential ID の長さを格納する。
      const header = await authenticatorData(options.rp.id!, 0x59 | (userVerified ? 0x04 : 0), counter);
      const aaguid = new Uint8Array(16);
      const authData = concat(header, aaguid, Uint8Array.of(0, credentialId.length), credentialId, publicKey);
      const attestation = isoCBOR.encode(new Map<string, string | Uint8Array | Map<string, never>>([
        ["fmt", "none"], ["authData", authData], ["attStmt", new Map<string, never>()],
      ]));
      return {
        id, rawId: id, type: "public-key", clientExtensionResults: {},
        response: { clientDataJSON: encode(data), attestationObject: encode(attestation) },
      };
    },
    async authenticate(options: PublicKeyCredentialRequestOptionsJSON, origin: string, userVerified = true): Promise<AuthenticationResponseJSON> {
      const data = clientData("webauthn.get", options.challenge, origin);
      const authData = await authenticatorData(options.rpId!, 0x19 | (userVerified ? 0x04 : 0), ++counter);
      const hash = await crypto.subtle.digest("SHA-256", data);
      const signed = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        keyPair.privateKey,
        concat(authData, new Uint8Array(hash)),
      );
      return {
        id, rawId: id, type: "public-key", clientExtensionResults: {},
        response: {
          clientDataJSON: encode(data),
          authenticatorData: encode(authData),
          signature: encode(derSignature(new Uint8Array(signed))),
        },
      };
    },
  };
}
