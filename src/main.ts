import { Notice, Plugin, TFile, moment } from "obsidian";
import { BlogPublisherSettingTab, DEFAULT_SETTINGS } from "./settings";
import { PublishedListView, VIEW_TYPE_PUBLISHED } from "./views";
import { parseNote, toSlug } from "./parser";
import { publishPost } from "./publisher";
import type { PluginSettings, PublishedData, PublishedPost } from "./types";

export default class BlogPublisherPlugin extends Plugin {
  settings: PluginSettings = DEFAULT_SETTINGS;
  publishedData: PublishedData = { posts: [] };

  async onload(): Promise<void> {
    await this.loadSettings();
    await this.loadPublishedData();

    this.addSettingTab(new BlogPublisherSettingTab(this.app, this));

    this.registerView(
      VIEW_TYPE_PUBLISHED,
      (leaf) => new PublishedListView(leaf, this),
    );

    this.addCommand({
      id: "publish-post",
      name: "Publish to Blog",
      editorCallback: async () => {
        await this.publishCurrentNote("zh");
      },
    });

    this.addCommand({
      id: "publish-translation",
      name: "Publish as English Translation",
      editorCallback: async () => {
        await this.publishCurrentNote("en");
      },
    });

    this.addCommand({
      id: "publish-bilingual",
      name: "Publish Bilingual (Chinese + English)",
      editorCallback: async () => {
        await this.publishBilingual();
      },
    });

    this.addCommand({
      id: "open-published-list",
      name: "Open Published Posts List",
      callback: async () => {
        await this.activateView();
      },
    });

    this.addRibbonIcon("globe", "Published Posts", async () => {
      await this.activateView();
    });
  }

  async publishCurrentNote(language: "zh" | "en"): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file || !(file instanceof TFile)) {
      new Notice("No active file to publish.");
      return;
    }

    if (!this.settings.githubToken) {
      new Notice("Please configure your GitHub token in settings.");
      return;
    }

    try {
      new Notice(`Publishing ${file.basename}...`);

      const rawContent = await this.app.vault.read(file);
      const parsed = parseNote(rawContent);
      const slug = toSlug(file.basename);

      const createdAt = moment(file.stat.ctime).format("YYYY-MM-DD");
      const updatedAt = moment(Date.now()).format("YYYY-MM-DD");

      // Check if already published
      const existing = this.publishedData.posts.find(
        (p) => p.slug === slug && p.language === language,
      );

      const meta = {
        tags: parsed.tags,
        createdAt: existing?.createdAt || createdAt,
        updatedAt,
      };

      const result = await publishPost(
        this.settings,
        slug,
        parsed.content,
        meta,
        language,
        existing,
      );

      // Update published data
      if (existing) {
        existing.sha = result.sha;
        existing.metaSha = result.metaSha;
        existing.updatedAt = updatedAt;
        existing.localPath = file.path;
      } else {
        const newPost: PublishedPost = {
          slug,
          localPath: file.path,
          publishedAt: updatedAt,
          updatedAt,
          createdAt: meta.createdAt,
          sha: result.sha,
          metaSha: result.metaSha,
          language,
        };

        // Link translations
        if (language === "en") {
          const zhPost = this.publishedData.posts.find(
            (p) => p.slug === slug && p.language === "zh",
          );
          if (zhPost) {
            newPost.linkedSlug = slug;
            zhPost.linkedSlug = slug;
          }
        }

        this.publishedData.posts.push(newPost);
      }

      await this.savePublishedData();
      this.refreshView();

      const action = existing ? "Updated" : "Published";
      new Notice(`${action}: ${parsed.title} (${language})`);
    } catch (error) {
      console.error("Failed to publish:", error);
      new Notice(
        `Failed to publish: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  async publishBilingual(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file || !(file instanceof TFile)) {
      new Notice("No active file to publish.");
      return;
    }

    if (!this.settings.githubToken) {
      new Notice("Please configure your GitHub token in settings.");
      return;
    }

    // Determine which file is zh, which is en
    // Convention: "note.md" = zh, "note.en.md" = en
    const isEn = file.basename.endsWith(".en");
    const baseSlug = isEn
      ? file.basename.replace(/\.en$/, "")
      : file.basename;
    const enFilename = `${baseSlug}.en.md`;
    const zhFilename = `${baseSlug}.md`;

    const zhFile = this.app.vault.getAbstractFileByPath(
      file.path.replace(file.name, zhFilename),
    );
    const enFile = this.app.vault.getAbstractFileByPath(
      file.path.replace(file.name, enFilename),
    );

    if (!zhFile || !(zhFile instanceof TFile)) {
      new Notice(`Chinese version not found: ${zhFilename}`);
      return;
    }
    if (!enFile || !(enFile instanceof TFile)) {
      new Notice(`English version not found: ${enFilename}`);
      return;
    }

    try {
      const slug = toSlug(baseSlug);
      new Notice(`Publishing bilingual: ${slug}...`);

      // Parse both versions
      const zhContent = await this.app.vault.read(zhFile);
      const enContent = await this.app.vault.read(enFile);
      const zhParsed = parseNote(zhContent);
      const enParsed = parseNote(enContent);

      const createdAt = moment(zhFile.stat.ctime).format("YYYY-MM-DD");
      const updatedAt = moment(Date.now()).format("YYYY-MM-DD");

      const existingZh = this.publishedData.posts.find(
        (p) => p.slug === slug && p.language === "zh",
      );
      const existingEn = this.publishedData.posts.find(
        (p) => p.slug === slug && p.language === "en",
      );

      // Use zh tags for meta
      const meta = {
        tags: zhParsed.tags,
        createdAt: existingZh?.createdAt || createdAt,
        updatedAt,
      };

      // Publish Chinese version
      const zhResult = await publishPost(
        this.settings,
        slug,
        zhParsed.content,
        meta,
        "zh",
        existingZh,
      );

      // Publish English version (meta.json is shared, publisher handles merge)
      const enResult = await publishPost(
        this.settings,
        slug,
        enParsed.content,
        { ...meta, tags: enParsed.tags.length > 0 ? enParsed.tags : zhParsed.tags },
        "en",
        existingEn,
      );

      // Update tracking data
      this.updatePublishedRecord(slug, "zh", zhFile.path, zhResult, meta.createdAt, updatedAt);
      this.updatePublishedRecord(slug, "en", enFile.path, enResult, meta.createdAt, updatedAt);

      await this.savePublishedData();
      this.refreshView();

      new Notice(`Published bilingual: ${zhParsed.title}`);
    } catch (error) {
      console.error("Failed to publish bilingual:", error);
      new Notice(
        `Failed to publish: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  private updatePublishedRecord(
    slug: string,
    language: "zh" | "en",
    localPath: string,
    result: { sha: string; metaSha: string },
    createdAt: string,
    updatedAt: string,
  ): void {
    const existing = this.publishedData.posts.find(
      (p) => p.slug === slug && p.language === language,
    );
    if (existing) {
      existing.sha = result.sha;
      existing.metaSha = result.metaSha;
      existing.updatedAt = updatedAt;
      existing.localPath = localPath;
    } else {
      this.publishedData.posts.push({
        slug,
        localPath,
        publishedAt: updatedAt,
        updatedAt,
        createdAt,
        sha: result.sha,
        metaSha: result.metaSha,
        language,
        linkedSlug: slug,
      });
    }
  }

  async activateView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_PUBLISHED);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }

    const leaf = this.app.workspace.getRightLeaf(false);
    if (leaf) {
      await leaf.setViewState({ type: VIEW_TYPE_PUBLISHED, active: true });
      this.app.workspace.revealLeaf(leaf);
    }
  }

  refreshView(): void {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_PUBLISHED);
    for (const leaf of leaves) {
      if (leaf.view instanceof PublishedListView) {
        leaf.view.render();
      }
    }
  }

  async loadSettings(): Promise<void> {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
  }

  async saveSettings(): Promise<void> {
    await this.saveData({ ...this.settings, _published: this.publishedData });
  }

  async loadPublishedData(): Promise<void> {
    const data = await this.loadData();
    this.publishedData = data?._published || { posts: [] };
  }

  async savePublishedData(): Promise<void> {
    await this.saveData({ ...this.settings, _published: this.publishedData });
  }
}
