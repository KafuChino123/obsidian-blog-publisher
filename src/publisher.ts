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

function encodeContent(content: string): string {
  // Use TextEncoder for proper UTF-8 → base64 encoding
  const bytes = new TextEncoder().encode(content);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function uploadFile(
  settings: PluginSettings,
  filePath: string,
  content: string,
  message: string,
  sha?: string | null,
): Promise<string> {
  const body: Record<string, string> = {
    message,
    content: encodeContent(content),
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

export async function publishPost(
  settings: PluginSettings,
  slug: string,
  content: string,
  meta: { tags: string[]; createdAt: string; updatedAt: string },
  language: "zh" | "en" = "zh",
  existingPost?: PublishedPost,
): Promise<{ sha: string; metaSha: string }> {
  const suffix = language === "en" ? ".en.mdx" : ".mdx";
  const mdxPath = `${settings.contentPath}/${slug}${suffix}`;
  const metaPath = `${settings.contentPath}/${slug}.meta.json`;

  const mdxSha = existingPost?.sha || (await getFileSha(settings, mdxPath));
  const metaSha =
    existingPost?.metaSha || (await getFileSha(settings, metaPath));

  const isUpdate = !!mdxSha;
  const commitMessage = isUpdate
    ? `update: ${slug}${suffix}`
    : `publish: ${slug}${suffix}`;

  // Upload MDX
  const newMdxSha = await uploadFile(
    settings,
    mdxPath,
    content,
    commitMessage,
    mdxSha,
  );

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

  // Need to re-fetch metaSha since the first upload may have changed it
  // Actually, if we just uploaded the mdx, the meta sha hasn't changed
  const newMetaSha = await uploadFile(
    settings,
    metaPath,
    JSON.stringify(newMeta, null, 2) + "\n",
    metaCommitMessage,
    metaSha,
  );

  return { sha: newMdxSha, metaSha: newMetaSha };
}
