import { App, Modal, MarkdownRenderer } from "obsidian";

export interface PreviewData {
  slug: string;
  zhContent: string;
  enContent: string | null;
  zhTitle: string;
  enTitle: string | null;
  tags: string[];
}

export class PublishPreviewModal extends Modal {
  private data: PreviewData;
  private currentLang: "zh" | "en" = "zh";
  private onPublish: (mode: "zh" | "en" | "both") => void;
  private contentEl_: HTMLElement | null = null;

  constructor(
    app: App,
    data: PreviewData,
    onPublish: (mode: "zh" | "en" | "both") => void,
  ) {
    super(app);
    this.data = data;
    this.onPublish = onPublish;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("blog-publisher-preview");

    // Header bar
    const header = contentEl.createEl("div", {
      attr: {
        style:
          "display:flex;align-items:center;justify-content:space-between;padding:8px 0 12px;border-bottom:1px solid var(--background-modifier-border);margin-bottom:12px;",
      },
    });

    // Title
    header.createEl("span", {
      text: `Preview: ${this.data.slug}`,
      attr: {
        style: "font-weight:600;font-size:14px;",
      },
    });

    // Language picker
    const picker = header.createEl("div", {
      attr: {
        style: "display:flex;gap:4px;",
      },
    });

    const zhBtn = picker.createEl("button", {
      text: "中文",
      attr: {
        style: this.langBtnStyle(true),
      },
    });
    const enBtn = picker.createEl("button", {
      text: "EN",
      attr: {
        style: this.langBtnStyle(false),
      },
    });

    zhBtn.addEventListener("click", () => {
      this.currentLang = "zh";
      zhBtn.setAttribute("style", this.langBtnStyle(true));
      enBtn.setAttribute("style", this.langBtnStyle(false));
      this.renderContent();
    });

    enBtn.addEventListener("click", () => {
      if (!this.data.enContent) return;
      this.currentLang = "en";
      enBtn.setAttribute("style", this.langBtnStyle(true));
      zhBtn.setAttribute("style", this.langBtnStyle(false));
      this.renderContent();
    });

    if (!this.data.enContent) {
      enBtn.setAttribute("style", this.langBtnStyle(false) + "opacity:0.4;cursor:not-allowed;");
    }

    // Tags display
    if (this.data.tags.length > 0) {
      const tagsEl = contentEl.createEl("div", {
        attr: {
          style:
            "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;",
        },
      });
      for (const tag of this.data.tags) {
        tagsEl.createEl("span", {
          text: `#${tag}`,
          attr: {
            style:
              "font-size:12px;padding:2px 8px;border-radius:4px;background:var(--background-modifier-hover);color:var(--text-muted);",
          },
        });
      }
    }

    // Content area
    this.contentEl_ = contentEl.createEl("div", {
      attr: {
        style:
          "max-height:60vh;overflow-y:auto;padding:12px;border:1px solid var(--background-modifier-border);border-radius:6px;margin-bottom:16px;",
      },
    });

    this.renderContent();

    // Action buttons
    const actions = contentEl.createEl("div", {
      attr: {
        style: "display:flex;gap:8px;justify-content:flex-end;",
      },
    });

    const publishZhBtn = actions.createEl("button", {
      text: "发布中文版",
      cls: "mod-cta",
    });
    publishZhBtn.addEventListener("click", () => {
      this.close();
      this.onPublish("zh");
    });

    if (this.data.enContent) {
      const publishEnBtn = actions.createEl("button", {
        text: "Publish English",
        cls: "mod-cta",
      });
      publishEnBtn.addEventListener("click", () => {
        this.close();
        this.onPublish("en");
      });

      const publishBothBtn = actions.createEl("button", {
        text: "发布中英双版 / Publish Both",
        cls: "mod-cta",
        attr: {
          style: "background:var(--interactive-accent);color:var(--text-on-accent);",
        },
      });
      publishBothBtn.addEventListener("click", () => {
        this.close();
        this.onPublish("both");
      });
    }

    const cancelBtn = actions.createEl("button", { text: "Cancel" });
    cancelBtn.addEventListener("click", () => this.close());
  }

  private renderContent(): void {
    if (!this.contentEl_) return;
    this.contentEl_.empty();

    const markdown =
      this.currentLang === "en" && this.data.enContent
        ? this.data.enContent
        : this.data.zhContent;

    MarkdownRenderer.render(
      this.app,
      markdown,
      this.contentEl_,
      "",
      this,
    );
  }

  private langBtnStyle(active: boolean): string {
    if (active) {
      return "padding:4px 12px;border-radius:4px;font-size:12px;cursor:pointer;background:var(--interactive-accent);color:var(--text-on-accent);border:none;";
    }
    return "padding:4px 12px;border-radius:4px;font-size:12px;cursor:pointer;background:var(--background-modifier-hover);color:var(--text-normal);border:none;";
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
