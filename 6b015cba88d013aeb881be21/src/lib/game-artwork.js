const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };


import { compressImage } from "@/lib/image-compress";

const uniqueName = (extension) => `${crypto.randomUUID()}-${Date.now()}.${extension}`;

// Every upload gets a brand-new file name, so the returned URL is unique to that
// upload and a browser can never serve a previously cached artwork for it.
export async function uploadGameArtwork(file, onStatus) {
  onStatus?.("Optimising");
  const compressed = await compressImage(file);
  onStatus?.("Uploading");
  const extension = compressed.type === "image/webp" ? "webp" : (file.name?.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const namedFile = new File([compressed], uniqueName(extension), { type: compressed.type || "image/jpeg" });
  const { file_url } = await db.integrations.Core.UploadPublicFile({ file: namedFile });
  onStatus?.("Done");
  return file_url;
}

export async function uploadGameScreenshots(files, onStatus) {
  const list = [...files];
  let done = 0;
  // Uploads run in parallel so a gallery of shots doesn't queue up.
  const urls = await Promise.all(
    list.map(async (file) => {
      const url = await uploadGameArtwork(file);
      done += 1;
      onStatus?.(`${done}/${list.length}`);
      return url;
    })
  );
  return urls;
}

// Trailers are uploaded untouched: re-encoding a video in the browser would take
// far longer than the upload itself.
export async function uploadGameVideo(file, onStatus) {
  onStatus?.("Uploading");
  const extension = (file.name?.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const namedFile = new File([file], uniqueName(extension), { type: file.type || "video/mp4" });
  const { file_url } = await db.integrations.Core.UploadPublicFile({ file: namedFile });
  onStatus?.("Done");
  return file_url;
}

export async function uploadGameBuild(file, onStatus) {
  onStatus?.("Uploading");
  const extension = (file.name?.split(".").pop() || "zip").toLowerCase().replace(/[^a-z0-9]/g, "") || "zip";
  const namedFile = new File([file], uniqueName(extension), { type: file.type || "application/zip" });
  const { file_url } = await db.integrations.Core.UploadPublicFile({ file: namedFile });
  onStatus?.("Done");
  return {
    download_url: file_url,
    file_name: file.name,
    size_label: `${(file.size / (1024 * 1024)).toFixed(0)} MB`,
  };
}

// The OBB keeps its conventional name (main.<version>.<package>.obb) because the
// headset installer reads the package folder out of it.
export async function uploadGameObb(file) {
  const namedFile = new File([file], uniqueName("obb"), { type: "application/octet-stream" });
  const { file_url } = await db.integrations.Core.UploadPublicFile({ file: namedFile });
  return { obb_url: file_url, obb_file_name: file.name };
}