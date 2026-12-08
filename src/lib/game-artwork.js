import { apiFetch } from "@/lib/api";
import { compressImage } from "@/lib/image-compress";

const uniqueName = (extension) => `${crypto.randomUUID()}-${Date.now()}.${extension}`;

async function uploadPublicFile(file, category) {
  const form = new FormData();
  form.append("file", file);
  form.append("category", category);
  const result = await apiFetch("/api/uploads", { method: "POST", body: form });
  return result.url;
}

export async function uploadGameArtwork(file, onStatus) {
  onStatus?.("Optimising");
  const compressed = await compressImage(file);
  onStatus?.("Uploading");
  const extension = compressed.type === "image/webp" ? "webp" : (file.name?.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const namedFile = new File([compressed], uniqueName(extension), { type: compressed.type || "image/jpeg" });
  const fileUrl = await uploadPublicFile(namedFile, "artwork");
  onStatus?.("Done");
  return fileUrl;
}

export async function uploadGameScreenshots(files, onStatus) {
  const list = [...files];
  let done = 0;
  const urls = await Promise.all(list.map(async (file) => {
    const url = await uploadGameArtwork(file);
    done += 1;
    onStatus?.(`${done}/${list.length}`);
    return url;
  }));
  return urls;
}

export async function uploadGameVideo(file, onStatus) {
  onStatus?.("Uploading");
  const extension = (file.name?.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const namedFile = new File([file], uniqueName(extension), { type: file.type || "video/mp4" });
  const fileUrl = await uploadPublicFile(namedFile, "videos");
  onStatus?.("Done");
  return fileUrl;
}

export async function uploadGameBuild(file, onStatus) {
  onStatus?.("Uploading");
  const extension = (file.name?.split(".").pop() || "zip").toLowerCase().replace(/[^a-z0-9]/g, "") || "zip";
  const namedFile = new File([file], uniqueName(extension), { type: file.type || "application/zip" });
  const fileUrl = await uploadPublicFile(namedFile, "builds");
  onStatus?.("Done");
  return {
    download_url: fileUrl,
    file_name: file.name,
    size_label: `${(file.size / (1024 * 1024)).toFixed(0)} MB`,
  };
}

export async function uploadGameObb(file) {
  const namedFile = new File([file], uniqueName("obb"), { type: "application/octet-stream" });
  const fileUrl = await uploadPublicFile(namedFile, "obb");
  return { obb_url: fileUrl, obb_file_name: file.name };
}
