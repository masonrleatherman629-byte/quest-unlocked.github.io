const nameFromUrl = (url) => {
  const last = (url || "").split("/").pop()?.split("?")[0] || "";
  try {
    return decodeURIComponent(last) || "build";
  } catch {
    return last || "build";
  }
};

// Only a top-level page in a browser that supports the File System Access API
// can hand us a file to stream into. Everything else uses the browser's own
// downloader, which handles a multi-hundred-megabyte build natively.
const saveFileHandle = async (name) => {
  if (typeof window === "undefined" || typeof window.showSaveFilePicker !== "function") return null;
  try {
    return await window.showSaveFilePicker({ suggestedName: name });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw Object.assign(new Error("Download cancelled"), { cancelled: true });
    }
    // Embedded frames and locked-down browsers refuse the picker: fall through
    // to the browser's own download instead of failing the download.
    return null;
  }
};

// Counts the bytes as they pass, so the page can show how far along it is.
const countingStream = (source, onProgress, total) => {
  let received = 0;
  return source.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        received += chunk.byteLength;
        onProgress?.(received, total);
        controller.enqueue(chunk);
      },
    })
  );
};

// The build is written straight to the file the user picked as it arrives, so
// progress and speed are real and nothing is held in memory. Without a picker
// the browser downloads the file itself, which never buffers it either.
export const downloadFile = async (url, fileName, onProgress) => {
  const name = fileName || nameFromUrl(url);
  const handle = await saveFileHandle(name);

  if (handle) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("This build could not be downloaded.");
    const total = Number(response.headers.get("content-length") || 0);
    await countingStream(response.body, onProgress, total).pipeTo(await handle.createWritable());
    if (total) onProgress?.(total, total);
    return total;
  }

  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  return 0;
};