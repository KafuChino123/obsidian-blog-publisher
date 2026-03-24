import { requestUrl } from "obsidian";
import type { PluginSettings, PublishedPost } from "./types";

function apiHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "Content-Type": "application/json",
  };
}

function apiUrl(settings: PluginSettings, filePath: string): string {
  return `https://api.github.com/repos/${settings.githubRepo}/contents/${filePath}`;
}

async function getFileSha(
  settings: PluginSettings,
  filePath: string,
): Promise<string | null> {
  try {
    const response = await requestUrl({
      url: apiUrl(settings, filePath) + `?ref=${settings.branch}`,
      headers: apiHeaders(settings.githubToken),
      method: "GET",
    });
    return response.json.sha;
  } catch {
    return null;
  }
}

function encodeTextContent(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeBinaryContent(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function uploadTextFile(
  settings: PluginSettings,
  filePath: string,
  content: string,
  message: string,
  sha?: string | null,
): Promise<string> {
  const body: Record<string, string> = {
    message,
    content: encodeTextContent(content),
    branch: settings.branch,
  };
  if (sha) {
    body.sha = sha;
  }

  const response = await requestUrl({
    url: apiUrl(settings, filePath),
    headers: apiHeaders(settings.githubToken),
    method: "PUT",
    body: JSON.stringify(body),
  });

  return response.json.content.sha;
}

async function uploadBinaryFile(
  settings: PluginSettings,
  filePath: string,
  buffer: ArrayBuffer,
  message: string,
  sha?: string | null,
): Promise<string> {
  const body: Record<string, string> = {
    message,
    content: encodeBinaryContent(buffer),
    branch: settings.branch,
  };
  if (sha) {
    body.sha = sha;
  }

  const response = await requestUrl({
    url: apiUrl(settings, filePath),
    headers: apiHeaders(settings.githubToken),
    method: "PUT",
    body: JSON.stringify(body),
  });

  return response.json.content.sha;
}

export interface ImageUpload {
  filename: string;
  buffer: ArrayBuffer;
}

export async function publishPost(
  settings: PluginSettings,
  slug: string,
  content: string,
  meta: { tags: string[]; createdAt: string; updatedAt: string },
  language: "zh" | "en" = "zh",
  existingPost?: PublishedPost,
  images?: ImageUpload[],
): Promise<{ sha: string; metaSha: string }> {
  // Folder-based paths: content/posts/{slug}/index.mdx
  const suffix = language === "en" ? "index.en.mdx" : "index.mdx";
  const mdxPath = `${settings.contentPath}/${slug}/${suffix}`;
  const metaPath = `${settings.contentPath}/${slug}/meta.json`;

  const mdxSha = existingPost?.sha || (await getFileSha(settings, mdxPath));
  const metaSha =
    existingPost?.metaSha || (await getFileSha(settings, metaPath));

  const isUpdate = !!mdxSha;
  const commitMessage = isUpdate
    ? `update: ${slug}/${suffix}`
    : `publish: ${slug}/${suffix}`;

  // Upload MDX
  const newMdxSha = await uploadTextFile(
    settings,
    mdxPath,
    content,
    commitMessage,
    mdxSha,
  );

  // Upload images to public/images/{slug}/
  if (images && images.length > 0) {
    for (const img of images) {
      const imgPath = `public/images/${slug}/${img.filename}`;
      const imgSha = await getFileSha(settings, imgPath);
      await uploadBinaryFile(
        settings,
        imgPath,
        img.buffer,
        `upload image: ${slug}/${img.filename}`,
        imgSha,
      );
    }
  }

  // Read existing meta to merge (translations share one meta.json)
  let existingMeta: Record<string, unknown> = {};
  if (metaSha) {
    try {
      const response = await requestUrl({
        url: apiUrl(settings, metaPath) + `?ref=${settings.branch}`,
        headers: apiHeaders(settings.githubToken),
        method: "GET",
      });
      const raw = response.json.content.replace(/\n/g, "");
      const bytes = atob(raw);
      const decoded = new TextDecoder().decode(
        Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
      );
      existingMeta = JSON.parse(decoded);
    } catch {
      // start fresh
    }
  }

  const newMeta = {
    ...existingMeta,
    tags: meta.tags,
    createdAt: (existingMeta.createdAt as string) || meta.createdAt,
    updatedAt: meta.updatedAt,
  };

  const metaCommitMessage = isUpdate
    ? `update meta: ${slug}`
    : `publish meta: ${slug}`;

  const newMetaSha = await uploadTextFile(
    settings,
    metaPath,
    JSON.stringify(newMeta, null, 2) + "\n",
    metaCommitMessage,
    metaSha,
  );

  return { sha: newMdxSha, metaSha: newMetaSha };
}
