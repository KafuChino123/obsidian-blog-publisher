import { ItemView, WorkspaceLeaf } from "obsidian";
import type BlogPublisherPlugin from "./main";
import type { PublishedPost } from "./types";

export const VIEW_TYPE_PUBLISHED = "blog-publisher-list";

export class PublishedListView extends ItemView {
  plugin: BlogPublisherPlugin;

  constructor(leaf: WorkspaceLeaf, plugin: BlogPublisherPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_PUBLISHED;
  }

  getDisplayText(): string {
    return "Published Posts";
  }

  getIcon(): string {
    return "globe";
  }

  async onOpen(): Promise<void> {
    this.render();
  }

  render(): void {
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();

    container.createEl("div", { cls: "nav-header" }).createEl("h3", {
      text: "Published Posts",
      cls: "nav-header-title",
    });

    const posts = this.plugin.publishedData.posts;
    if (posts.length === 0) {
      container.createEl("p", {
        text: "No published posts yet.",
        cls: "pane-empty",
      });
      return;
    }

    const list = container.createEl("div", { cls: "nav-files-container" });

    // Group by slug to show translations together
    const grouped = new Map<string, PublishedPost[]>();
    for (const post of posts) {
      const key = post.slug;
      const group = grouped.get(key) || [];
      group.push(post);
      grouped.set(key, group);
    }

    for (const [, group] of grouped) {
      const item = list.createEl("div", { cls: "nav-file" });
      const titleRow = item.createEl("div", {
        cls: "nav-file-title",
        attr: { style: "display:flex;align-items:center;gap:4px;" },
      });

      const zhPost = group.find((p) => p.language === "zh");
      const enPost = group.find((p) => p.language === "en");
      const displayPost = zhPost || group[0];

      // Clickable title
      const titleLink = titleRow.createEl("span", {
        text: displayPost.slug,
        cls: "nav-file-title-content",
        attr: { style: "cursor:pointer;flex:1;" },
      });
      titleLink.addEventListener("click", () => {
        const file = this.app.vault.getAbstractFileByPath(
          displayPost.localPath,
        );
        if (file) {
          this.app.workspace.openLinkText(file.path, "", false);
        }
      });

      // Language badges
      if (zhPost) {
        titleRow.createEl("span", {
          text: "中",
          attr: {
            style:
              "font-size:10px;padding:1px 4px;border-radius:3px;background:var(--background-modifier-hover);",
          },
        });
      }
      if (enPost) {
        titleRow.createEl("span", {
          text: "EN",
          attr: {
            style:
              "font-size:10px;padding:1px 4px;border-radius:3px;background:var(--background-modifier-hover);",
          },
        });
      }

      // Date info
      item.createEl("div", {
        text: `Created: ${displayPost.createdAt} · Updated: ${displayPost.updatedAt}`,
        attr: {
          style:
            "font-size:11px;color:var(--text-muted);padding:2px 0 4px 24px;",
        },
      });
    }
  }
}
