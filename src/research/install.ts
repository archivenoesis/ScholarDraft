import {decodeStandard,type Model} from './offline.mjs';
import manifest from '../../engine.json' with {type:'json'};

export const {name:MODEL_FILE,bytes:MODEL_BYTES,sha256:MODEL_HASH}=manifest.standard;

// Each desktop build carries exactly one verified model. Old browser storage
// never supplies the running version, and no network fallback is permitted.
export async function verifyModel(bytes: ArrayBuffer): Promise<Model> {
  const invalid = 'The bundled English model does not match this desktop release.';
  if (bytes.byteLength !== MODEL_BYTES) throw Error(invalid);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') !== MODEL_HASH) throw Error(invalid);
  return decodeStandard(new Uint8Array(bytes));
}
