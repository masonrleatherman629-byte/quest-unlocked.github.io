// Talks to a Meta Quest headset straight from the browser over a USB-C cable,
// speaking the Android Debug Bridge protocol on top of WebUSB. Nothing has to be
// installed on the computer: the browser downloads the build and installs it.

const A_CNXN = 0x4e584e43;
const A_AUTH = 0x48545541;
const A_OPEN = 0x4e45504f;
const A_OKAY = 0x59414b4f;
const A_CLSE = 0x434c5345;
const A_WRTE = 0x45545257;

const A_VERSION = 0x01000001;
const AUTH_TOKEN = 1;
const AUTH_SIGNATURE = 2;
const AUTH_RSAPUBLICKEY = 3;

const HEADER_SIZE = 24;
const MAX_DATA = 256 * 1024;
const WRITE_CHUNK = 16 * 1024;
const READ_CHUNK = 32 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const concat = (left, right) => {
  if (!left.length) return right;
  const merged = new Uint8Array(left.length + right.length);
  merged.set(left);
  merged.set(right, left.length);
  return merged;
};

const frame = (command, arg0, arg1, length) => {
  const bytes = new Uint8Array(HEADER_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, command, true);
  view.setUint32(4, arg0, true);
  view.setUint32(8, arg1, true);
  view.setUint32(12, length, true);
  view.setUint32(16, 0, true);
  view.setUint32(20, (command ^ 0xffffffff) >>> 0, true);
  return bytes;
};

/* Identity */

const MOD = 1n << 32n;

const base64UrlBytes = (value) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

const bytesToBase64 = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

// A headset remembers a host by its RSA key: once the user taps Allow, the same
// key is recognised on the next cable plug-in.
let identity = null;

const loadIdentity = () => {
  identity ||= (async () => {
    const pair = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
        hash: "SHA-1",
      },
      true,
      ["sign"]
    );
    const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const modulus = base64UrlBytes(jwk.n).reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);

    const limbs = (value) => {
      const words = new Uint32Array(64);
      let rest = value;
      for (let index = 0; index < 64; index += 1) {
        words[index] = Number(rest & 0xffffffffn);
        rest >>= 32n;
      }
      return words;
    };

    const n = limbs(modulus);
    const rr = limbs((1n << 4096n) % modulus);

    // n0inv is the negated modular inverse of the lowest limb.
    const low = BigInt(n[0]);
    let inverse = 1n;
    for (let step = 0; step < 5; step += 1) {
      inverse = ((inverse * (2n - low * inverse)) % MOD + MOD) % MOD;
    }

    const key = new Uint8Array(524);
    const view = new DataView(key.buffer);
    view.setUint32(0, 64, true);
    view.setUint32(4, Number((MOD - inverse) % MOD), true);
    n.forEach((word, index) => view.setUint32(8 + index * 4, word, true));
    rr.forEach((word, index) => view.setUint32(264 + index * 4, word, true));
    view.setUint32(520, 65537, true);

    return { privateKey: pair.privateKey, publicKey: `${bytesToBase64(key)} questunlocked@web` };
  })();
  return identity;
};

/* Connection */

class QuestConnection {
  constructor(device, interfaceNumber, endpointIn, endpointOut) {
    this.device = device;
    this.interfaceNumber = interfaceNumber;
    this.endpointIn = endpointIn;
    this.endpointOut = endpointOut;
    this.buffer = new Uint8Array(0);
    this.streams = new Map();
    this.nextLocalId = 1;
    this.maxData = MAX_DATA;
    this.listening = false;
  }

  async send(command, arg0, arg1, payload) {
    const body = payload || new Uint8Array(0);
    const message = new Uint8Array(HEADER_SIZE + body.length);
    message.set(frame(command, arg0, arg1, body.length));
    message.set(body, HEADER_SIZE);
    await this.device.transferOut(this.endpointOut, message);
  }

  async read() {
    for (;;) {
      if (this.buffer.length >= HEADER_SIZE) {
        const view = new DataView(this.buffer.buffer, this.buffer.byteOffset, HEADER_SIZE);
        const length = view.getUint32(12, true);
        if (this.buffer.length >= HEADER_SIZE + length) {
          const message = {
            command: view.getUint32(0, true),
            arg0: view.getUint32(4, true),
            arg1: view.getUint32(8, true),
            data: this.buffer.slice(HEADER_SIZE, HEADER_SIZE + length),
          };
          this.buffer = this.buffer.slice(HEADER_SIZE + length);
          return message;
        }
      }
      const { data, status } = await this.device.transferIn(this.endpointIn, READ_CHUNK);
      if (status !== "ok" || !data || !data.byteLength) {
        throw new Error("The headset stopped responding.");
      }
      this.buffer = concat(this.buffer, new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
    }
  }

  // CNXN opens the link; the headset answers with an AUTH token until it knows
  // this browser's key, so the signature and then the key itself are offered.
  async handshake() {
    const { privateKey, publicKey } = await loadIdentity();
    await this.send(A_CNXN, A_VERSION, MAX_DATA, encoder.encode("host::\0"));
    let signatureTried = false;
    let keySent = false;
    for (;;) {
      const message = await this.read();
      if (message.command === A_CNXN) {
        this.maxData = Math.min(message.arg1 || MAX_DATA, MAX_DATA);
        return;
      }
      if (message.command !== A_AUTH || message.arg0 !== AUTH_TOKEN) continue;
      if (!signatureTried) {
        signatureTried = true;
        const signature = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, privateKey, message.data);
        await this.send(A_AUTH, AUTH_SIGNATURE, 0, new Uint8Array(signature));
        continue;
      }
      if (!keySent) {
        keySent = true;
        await this.send(A_AUTH, AUTH_RSAPUBLICKEY, 0, encoder.encode(`${publicKey}\0`));
      }
      // The headset is showing its Allow prompt; CNXN arrives once it is tapped.
    }
  }

  listen() {
    this.listening = true;
    (async () => {
      while (this.listening) {
        let message;
        try {
          message = await this.read();
        } catch {
          this.release();
          return;
        }
        this.dispatch(message);
      }
    })();
  }

  dispatch({ command, arg0, arg1, data }) {
    const stream = this.streams.get(arg1);
    if (!stream) return;
    if (command === A_OKAY) {
      stream.remoteId = arg0;
      stream.opened = true;
      stream.resolveOpen?.();
    } else if (command === A_WRTE) {
      stream.chunks.push(data);
      this.send(A_OKAY, stream.remoteId, stream.localId).catch(() => {});
    } else if (command === A_CLSE) {
      if (!stream.opened) stream.rejectOpen?.(new Error("The headset refused the request."));
      stream.resolveClose?.();
    }
  }

  // Opens one service (a shell command or an exec) and feeds it data, returning
  // everything it printed.
  async run(service, { source, total, onProgress } = {}) {
    const localId = this.nextLocalId++;
    const stream = { localId, remoteId: 0, opened: false, chunks: [] };
    const opened = new Promise((resolve, reject) => {
      stream.resolveOpen = resolve;
      stream.rejectOpen = reject;
    });
    const closed = new Promise((resolve) => {
      stream.resolveClose = resolve;
    });
    this.streams.set(localId, stream);
    await this.send(A_OPEN, localId, 0, encoder.encode(`${service}\0`));
    await opened;
    if (source) {
      await this.pump(stream, source, total, onProgress);
      // Closing the write side is what tells the headset the file has ended.
      await this.send(A_CLSE, localId, stream.remoteId);
    }
    await closed;
    this.streams.delete(localId);
    const output = stream.chunks.reduce((bytes, chunk) => concat(bytes, chunk), new Uint8Array(0));
    return decoder.decode(output);
  }

  // Every USB transfer has a fixed cost, so the build is packed into the largest
  // packet the headset agreed to take (256 KB) instead of 16 KB ones: a 600 MB
  // build then moves in ~2400 transfers instead of ~38000.
  async pump(stream, source, total, onProgress) {
    const reader = source.getReader();
    const chunkSize = Math.max(WRITE_CHUNK, Math.min(this.maxData, MAX_DATA));
    let pending = new Uint8Array(0);
    let sent = 0;
    const send = async (bytes) => {
      await this.send(A_WRTE, stream.localId, stream.remoteId, bytes);
      sent += bytes.length;
      onProgress?.(sent, total || sent);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending = pending.length ? concat(pending, value) : value;
      while (pending.length >= chunkSize) {
        await send(pending.subarray(0, chunkSize));
        pending = pending.subarray(chunkSize);
      }
    }
    if (pending.length) await send(pending);
  }

  release() {
    this.listening = false;
    for (const stream of this.streams.values()) {
      if (!stream.opened) stream.rejectOpen?.(new Error("The headset disconnected."));
      stream.resolveClose?.();
    }
    this.streams.clear();
  }

  async close() {
    this.release();
    try {
      await this.device.releaseInterface(this.interfaceNumber);
    } catch {
      /* the headset may already be gone */
    }
    try {
      await this.device.close();
    } catch {
      /* the headset may already be gone */
    }
  }
}

const ADB_INTERFACE = { interfaceClass: 0xff, interfaceSubclass: 0x42, interfaceProtocol: 0x01 };

// The browser picker only offers headsets that are in developer mode, and the
// user has to approve this page on the headset itself.
export const connectQuest = async () => {
  if (typeof navigator === "undefined" || !navigator.usb) {
    throw new Error("This browser cannot talk to a headset over USB. Open the page in Chrome or Edge on the device the cable is plugged into.");
  }

  let device;
  try {
    device = await navigator.usb.requestDevice({ filters: [ADB_INTERFACE] });
  } catch (error) {
    if (error?.name === "NotFoundError") {
      throw new Error(
        "No headset was picked. Turn on developer mode, plug the USB-C cable into the headset and this device, then choose your Quest in the browser prompt."
      );
    }
    throw new Error("The browser blocked USB access. Open the published site in Chrome or Edge and try again.");
  }

  try {
    await device.open();
  } catch {
    throw new Error("The headset could not be opened. Unplug the cable, plug it back in and try again.");
  }

  try {
    if (!device.configuration) await device.selectConfiguration(1);
    const iface = (device.configuration?.interfaces || []).find((item) =>
      (item.alternates || [item.alternate]).some(
        (alternate) =>
          alternate.interfaceClass === ADB_INTERFACE.interfaceClass &&
          alternate.interfaceSubclass === ADB_INTERFACE.interfaceSubclass &&
          alternate.interfaceProtocol === ADB_INTERFACE.interfaceProtocol
      )
    );
    if (!iface) throw new Error("This device is not a Quest headset in developer mode.");

    const alternate = (iface.alternates || [iface.alternate]).find(
      (item) =>
        item.interfaceClass === ADB_INTERFACE.interfaceClass &&
        item.interfaceSubclass === ADB_INTERFACE.interfaceSubclass &&
        item.interfaceProtocol === ADB_INTERFACE.interfaceProtocol
    );
    await device.claimInterface(iface.interfaceNumber);
    if (alternate.alternateSetting) {
      await device.selectAlternateInterface(iface.interfaceNumber, alternate.alternateSetting);
    }

    const endpointIn = alternate.endpoints.find((endpoint) => endpoint.direction === "in")?.endpointNumber;
    const endpointOut = alternate.endpoints.find((endpoint) => endpoint.direction === "out")?.endpointNumber;
    if (endpointIn === undefined || endpointOut === undefined) {
      throw new Error("This device does not expose a debugging channel.");
    }

    const connection = new QuestConnection(device, iface.interfaceNumber, endpointIn, endpointOut);
    await connection.handshake();
    connection.listen();
    return connection;
  } catch (error) {
    try {
      await device.close();
    } catch {
      /* already closed */
    }
    if (error?.message) throw error;
    throw new Error("The headset was not connected. Unplug the cable and plug it back in, then try again.");
  }
};

/* Builds */

const fetchResponse = async (url) => {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error("The build could not be downloaded. Use the plain Download button instead.");
  }
  if (!response.ok) {
    throw new Error("The build could not be downloaded. Use the plain Download button instead.");
  }
  return response;
};

// The file is handed to the headset while it is still downloading, so the
// network and the cable work at the same time instead of one after the other.
const restSource = (reader, head) =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(head);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
  });

// A download whose size the server states is streamed straight through; the
// headset needs the exact byte count before it accepts the first packet.
const openDownload = async (url) => {
  const response = await fetchResponse(url);
  const size = Number(response.headers.get("content-length") || 0);
  const reader = response.body.getReader();
  const first = await reader.read();
  if (first.done) throw new Error("This build is empty.");
  if (size) {
    return { size, source: restSource(reader, first.value), head: first.value };
  }
  const parts = [first.value];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const blob = new Blob(parts);
  return { size: blob.size, source: blob.stream(), head: first.value };
};

// A build can be a plain APK or a ZIP holding the APK and its OBB. The ZIP is
// read through its own index, so nothing is unpacked into memory first.
const readEntries = async (blob) => {
  const tailSize = Math.min(blob.size, 65558);
  const tail = new Uint8Array(await blob.slice(blob.size - tailSize).arrayBuffer());
  const view = new DataView(tail.buffer);
  let end = -1;
  for (let index = tail.length - 22; index >= 0; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      end = index;
      break;
    }
  }
  if (end < 0) throw new Error("This build could not be read.");

  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  if (offset === 0xffffffff || size === 0xffffffff) {
    throw new Error("This ZIP is too large to open in the browser.");
  }

  const directory = new Uint8Array(await blob.slice(offset, offset + size).arrayBuffer());
  const dir = new DataView(directory.buffer);
  const entries = [];
  let cursor = 0;
  for (let index = 0; index < count && cursor + 46 <= directory.length; index += 1) {
    if (dir.getUint32(cursor, true) !== 0x02014b50) break;
    const nameLength = dir.getUint16(cursor + 28, true);
    const extraLength = dir.getUint16(cursor + 30, true);
    const commentLength = dir.getUint16(cursor + 32, true);
    entries.push({
      name: decoder.decode(directory.slice(cursor + 46, cursor + 46 + nameLength)),
      method: dir.getUint16(cursor + 10, true),
      compressedSize: dir.getUint32(cursor + 20, true),
      uncompressedSize: dir.getUint32(cursor + 24, true),
      localOffset: dir.getUint32(cursor + 42, true),
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
};

const entrySource = async (blob, entry) => {
  const header = new Uint8Array(await blob.slice(entry.localOffset, entry.localOffset + 30).arrayBuffer());
  const view = new DataView(header.buffer);
  if (view.getUint32(0, true) !== 0x04034b50) throw new Error("This build could not be read.");
  const start = entry.localOffset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
  const raw = blob.slice(start, start + entry.compressedSize).stream();
  if (entry.method === 0) return raw;
  if (entry.method === 8) return raw.pipeThrough(new DecompressionStream("deflate-raw"));
  throw new Error("This ZIP uses a compression the browser cannot open.");
};

const openBuild = async (url) => {
  const download = await openDownload(url);
  const head = download.head;
  const zip = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b;
  // A plain APK goes out as it arrives; nothing is held in memory first.
  if (!zip) {
    return { apk: { name: "build.apk", source: download.source, size: download.size }, obbs: [] };
  }
  // A ZIP has to be read through its own index, so it is collected first.
  const blob = await new Response(download.source).blob();
  const entries = await readEntries(blob);
  const apks = entries.filter((entry) => /\.apk$/i.test(entry.name));
  if (!apks.length) throw new Error("No APK was found inside this build.");
  const apkEntry = apks.sort((a, b) => b.uncompressedSize - a.uncompressedSize)[0];
  const obbEntries = entries.filter((entry) => /\.obb$/i.test(entry.name));
  return {
    apk: {
      name: apkEntry.name,
      source: await entrySource(blob, apkEntry),
      size: apkEntry.uncompressedSize,
    },
    obbs: await Promise.all(
      obbEntries.map(async (entry) => ({
        name: entry.name.split("/").pop(),
        source: await entrySource(blob, entry),
        size: entry.uncompressedSize,
      }))
    ),
  };
};

const installFailure = (output) => {
  const text = (output || "").trim();
  if (/Success/i.test(text)) return "";
  const reason = text.split("\n").map((line) => line.trim()).filter(Boolean).pop();
  return reason || "The headset refused the install.";
};

// `cmd package install -S` reads the APK from the connection, which is exactly
// what the desktop `adb install` command does.
const installStream = async (connection, file, onProgress) => {
  const output = await connection.run(`exec:cmd\0package\0install\0-r\0-S\0${file.size}`, {
    source: file.source,
    total: file.size,
    onProgress,
  });
  const failure = installFailure(output);
  if (failure) throw new Error(failure);
};

// An OBB belongs in /sdcard/Android/obb/<package>/, and its conventional name
// carries that package name.
const pushObbStream = async (connection, obb, onProgress) => {
  const match = /^main\.\d+\.(.+)\.obb$/i.exec(obb.name || "");
  if (!match) {
    throw new Error("The OBB must be named main.<versionCode>.<package>.obb so it can be placed in the right folder.");
  }
  const folder = `/sdcard/Android/obb/${match[1]}`;
  await connection.run(`shell:mkdir -p ${folder} && cat > ${folder}/${obb.name}`, {
    source: obb.source,
    total: obb.size,
    onProgress,
  });
};

// Installs whatever the library holds: a bare APK, or a ZIP with the APK and its
// OBB inside. An OBB uploaded separately is pushed too.
export const installGame = async (connection, { apkUrl, obbUrl, obbFileName }, onProgress) => {
  const build = await openBuild(apkUrl);
  await installStream(connection, build.apk, onProgress);

  let extras = build.obbs;
  if (!extras.length && obbUrl) {
    const download = await openDownload(obbUrl);
    extras = [
      {
        name: (obbFileName || "").replace(/[^a-zA-Z0-9._-]/g, ""),
        source: download.source,
        size: download.size,
      },
    ];
  }
  for (const obb of extras) {
    await pushObbStream(connection, obb, onProgress);
  }
};