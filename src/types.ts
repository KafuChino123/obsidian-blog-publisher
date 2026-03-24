export interface PluginSettings {
  githubToken: string;
  githubRepo: string;
  branch: string;
  contentPath: string;
}

export interface PublishedPost {
  slug: string;
  localPath: string;
  publishedAt: string;
  updatedAt: string;
  createdAt: string;
  sha: string;
  metaSha: string;
  language: "zh" | "en";
  linkedSlug?: string;
}

export interface PublishedData {
  posts: PublishedPost[];
}
