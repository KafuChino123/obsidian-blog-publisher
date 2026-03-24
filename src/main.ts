import { Notice, Plugin, TFile, TFolder, moment } from "obsidian";
import { BlogPublisherSettingTab, DEFAULT_SETTINGS } from "./settings";
import { PublishedListView, VIEW_TYPE_PUBLISHED } from "./views";
import { parseNote, toSlug } from "./parser";
import type { ImageRef } from "./parser";
import { publishPost } from "./publisher";
import type { ImageUpload } from "./publisher";
import { PublishPreviewModal } from "./preview-modal";
import type { PreviewData } from "./preview-modal";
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

    // Publish Chinese only
    this.addCommand({
      id: "publish-post",
      name: "Publish to Blog (Chinese)",
      editorCallback: async () => {
        await this.publishCurrentNote("zh");
      },
    });

    // Publish English only
    this.addCommand({
      id: "publish-translation",
      name: "Publish to Blog (English)",
      editorCallback: async () => {
        await this.publishCurrentNote("en");
      },
    });

    // Preview & Publish with modal
    this.addCommand({
      id: "publish-preview",
      name: "Preview & Publish",
      editorCallback: async () => {
        await this.openPreviewModal();
      },
    });

    // Open published list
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

  // ─── Preview Modal ─────────────────────────────────────

  private async openPreviewModal(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file || !(file instanceof TFile)) {
      new Notice("No active file.");
      return;
    }
    if (!this.settings.githubToken) {
      new Notice("Please configure your GitHub token in settings.");
      return;
    }

    const isEn = file.basename.endsWith(".en");
    const baseSlug = isEn ? file.basename.replace(/\.en$/, "") : file.basename;
    const slug = toSlug(baseSlug);

    // Read Chinese version
    const zhFilename = `${baseSlug}.md`;
    const zhFilePath = file.path.replace(file.name, zhFilename);
    const zhFile = this.app.vault.getAbstractFileByPath(zhFilePath);
    let zhContent = "";
    let zhTitle = slug;
    let tags: string[] = [];

    if (zhFile && zhFile instanceof TFile) {
      const raw = await this.app.vault.read(zhFile);
      const parsed = parseNote(raw);
      zhContent = parsed.content;
      zhTitle = parsed.title;
      tags = parsed.tags;
    } else if (!isEn) {
      // Current file IS the Chinese version
      const raw = await this.app.vault.read(file);
      const parsed = parseNote(raw);
      zhContent = parsed.content;
      zhTitle = parsed.title;
      tags = parsed.tags;
    }

    // Read English version
    const enFilename = `${baseSlug}.en.md`;
    const enFilePath = file.path.replace(file.name, enFilename);
    const enFile = this.app.vault.getAbstractFileByPath(enFilePath);
    let enContent: string | null = null;
    let enTitle: string | null = null;

    if (enFile && enFile instanceof TFile) {
      const raw = await this.app.vault.read(enFile);
      const parsed = parseNote(raw);
      enContent = parsed.content;
      enTitle = parsed.title;
    } else if (isEn) {
      const raw = await this.app.vault.read(file);
      const parsed = parseNote(raw);
      enContent = parsed.content;
      enTitle = parsed.title;
    }

    const data: PreviewData = {
      slug,
      zhContent,
      enContent,
      zhTitle,
      enTitle,
      tags,
    };

    new PublishPreviewModal(this.app, data, async (mode) => {
      if (mode === "zh") {
        await this.doPublish(slug, zhFile instanceof TFile ? zhFile : file, "zh");
      } else if (mode === "en") {
        const ef = enFile instanceof TFile ? enFile : file;
        await this.doPublish(slug, ef, "en");
      } else {
        // both
        const zf = zhFile instanceof TFile ? zhFile : file;
        await this.doPublish(slug, zf, "zh");
        if (enFile && enFile instanceof TFile) {
          await this.doPublish(slug, enFile, "en");
        } else if (isEn) {
          await this.doPublish(slug, file, "en");
        }
      }
    });
  }

  // ─── Publish Logic ─────────────────────────────────────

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

    const isEn = file.basename.endsWith(".en");
    const baseSlug = isEn ? file.basename.replace(/\.en$/, "") : file.basename;
    const slug = toSlug(baseSlug);

    await this.doPublish(slug, file, language);
  }

  private async doPublish(
    slug: string,
    file: TFile,
    language: "zh" | "en",
  ): Promise<void> {
    try {
      new Notice(`Publishing ${slug} (${language})...`);

      const rawContent = await this.app.vault.read(file);
      const parsed = parseNote(rawContent);

      const createdAt = moment(file.stat.ctime).format("YYYY-MM-DD");
      const updatedAt = moment(Date.now()).format("YYYY-MM-DD");

      const existing = this.publishedData.posts.find(
        (p) => p.slug === slug && p.language === language,
      );

      const meta = {
        tags: parsed.tags,
        createdAt: existing?.createdAt || createdAt,
        updatedAt,
      };

      // Resolve images
      const images = await this.resolveImages(file, parsed.images);

      const result = await publishPost(
        this.settings,
        slug,
        parsed.content,
        meta,
        language,
        existing,
        images,
      );

      this.updatePublishedRecord(
        slug,
        language,
        file.path,
        result,
        meta.createdAt,
        updatedAt,
      );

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

  private async resolveImages(
    noteFile: TFile,
    imageRefs: ImageRef[],
  ): Promise<ImageUpload[]> {
    const uploads: ImageUpload[] = [];

    for (const ref of imageRefs) {
      // Search for the image file in the vault
      const imageFile = this.app.metadataCache.getFirstLinkpathDest(
        ref.filename,
        noteFile.path,
      );

      if (imageFile && imageFile instanceof TFile) {
        const buffer = await this.app.vault.readBinary(imageFile);
        uploads.push({ filename: ref.filename, buffer });
      }
    }

    return uploads;
  }

  // ─── Record Management ─────────────────────────────────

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

  // ─── View ──────────────────────────────────────────────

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

  // ─── Data Persistence ──────────────────────────────────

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
