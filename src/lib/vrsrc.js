const STORAGE_KEY = "quest-unlocked:vrsrc-connection";

export function getVrSrcConnection() {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    return value?.baseUri && value?.password ? value : null;
  } catch {
    return null;
  }
}

export function clearVrSrcConnection() {
  sessionStorage.removeItem(STORAGE_KEY);
}

function md5(input) {
  const bytes = new TextEncoder().encode(input);
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 8) >>> 6) + 1) * 64;
  const data = new Uint8Array(paddedLength);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000), true);
  const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const constants = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rotate = (x, n) => (x << n) | (x >>> (32 - n));
  for (let offset = 0; offset < paddedLength; offset += 64) {
    let a = a0, b = b0, c = c0, d = d0;
    const words = Array.from({ length: 16 }, (_, i) => view.getUint32(offset + i * 4, true));
    for (let i = 0; i < 64; i++) {
      let f, g, shift;
      if (i < 16) { f = (b & c) | (~b & d); g = i; shift = shifts[i % 4]; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; shift = shifts[4 + i % 4]; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; shift = shifts[8 + i % 4]; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; shift = shifts[12 + i % 4]; }
      const next = (a + f + constants[i] + words[g]) >>> 0;
      [a, d, c, b] = [d, c, b, (b + rotate(next, shift)) >>> 0];
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0,b0,c0,d0].map(n => [0,8,16,24].map(s => ((n >>> s) & 255).toString(16).padStart(2,"0")).join("")).join("");
}

export function vrSrcReleaseId(releaseName) {
  if (!releaseName) throw new Error("Missing vrSrc release name.");
  return md5(releaseName + "\n");
}

export function vrSrcFileUrl(connection, file) {
  if (!connection?.baseUri || !/^(meta\.7z|[a-f0-9]{32})$/i.test(file)) {
    throw new Error("Invalid vrSrc connection or file identifier.");
  }
  return "/api/vrsrc/proxy?baseUri=" + encodeURIComponent(connection.baseUri) + "&file=" + encodeURIComponent(file);
}

export async function downloadVrSrcRelease(game, onProgress = () => {}) {
  const connection = getVrSrcConnection();
  if (!connection) throw new Error("Connect a vrSrc server in Settings first.");
  const response = await fetch(vrSrcFileUrl(connection, vrSrcReleaseId(game.releaseName)));
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "vrSrc download failed.");
  }
  const total = Number(response.headers.get("content-length") || game.sizeBytes || 0);
  if (!response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress({ loaded, total, percent: total ? Math.min(100, Math.round(loaded / total * 100)) : null });
  }
  return new Blob(chunks, { type: "application/octet-stream" });
}
