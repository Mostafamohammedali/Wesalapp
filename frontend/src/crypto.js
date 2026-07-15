const E2EAlgorithm = { name: 'ECDH', namedCurve: 'P-256' };
const AESAlgorithm = { name: 'AES-GCM', length: 256 };

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function generateKeyPair() {
  return await crypto.subtle.generateKey(E2EAlgorithm, true, ['deriveKey', 'deriveBits']);
}

async function deriveSharedKey(privateKey, publicKey) {
  return await crypto.subtle.deriveKey(
    { name: 'ECDH', public: privateKey },
    publicKey,
    AESAlgorithm,
    false,
    ['encrypt', 'decrypt']
  );
}

async function exportPublicKey(key) {
  const exported = await crypto.subtle.exportKey('raw', key);
  return arrayBufferToBase64(exported);
}

async function importPublicKey(base64) {
  const buffer = base64ToArrayBuffer(base64);
  return await crypto.subtle.importKey('raw', buffer, E2EAlgorithm, true, []);
}

async function encryptMessage(plainText, sharedKey) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plainText);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sharedKey, data);
  return {
    iv: arrayBufferToBase64(iv),
    data: arrayBufferToBase64(encrypted),
  };
}

async function decryptMessage(encryptedData, ivBase64, sharedKey) {
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const data = base64ToArrayBuffer(encryptedData);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sharedKey, data);
  const decoder = new TextDecoder();
  return decoder.decode(decrypted);
}

async function encryptFile(file, sharedKey) {
  const arrayBuffer = await file.arrayBuffer();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sharedKey, arrayBuffer);
  return {
    iv: arrayBufferToBase64(iv),
    data: arrayBufferToBase64(encrypted),
    type: file.type,
    name: file.name,
  };
}

async function decryptFile(encryptedBase64, ivBase64, mimeType, sharedKey) {
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const data = base64ToArrayBuffer(encryptedBase64);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sharedKey, data);
  return new Blob([decrypted], { type: mimeType });
}

function generateKeyPairSync() {
  return crypto.subtle.generateKey(E2EAlgorithm, true, ['deriveKey', 'deriveBits']);
}

export {
  generateKeyPair,
  generateKeyPairSync,
  deriveSharedKey,
  exportPublicKey,
  importPublicKey,
  encryptMessage,
  decryptMessage,
  encryptFile,
  decryptFile,
  arrayBufferToBase64,
  base64ToArrayBuffer,
};
