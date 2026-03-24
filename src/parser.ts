export interface ImageRef {
  /** Original syntax in the note, e.g. ![[photo.png]] or ![alt](photo.png) */
  original: string;
  /** Filename only, e.g. photo.png */
  filename: string;
}

export interface ParsedNote {
  title: string;
  tags: string[];
  /** Content with tag line removed and image links rewritten to relative paths */
  content: string;
  rawContent: string;
  /** Local image references found in the note */
  images: ImageRef[];
}

/**
 * Parse an Obsidian note.
 * Expected format:
 * # Title
 * #tag1 #tag2 #tag3
 *
 * Content...
 */
export function parseNote(content: string): ParsedNote {
  const lines = content.split("\n");
  let title = "";
  let tagLineIndex = -1;
  let tags: string[] = [];

  // Find title (first # heading)
  const titleIndex = lines.findIndex((line) => /^#\s+/.test(line));
  if (titleIndex !== -1) {
    title = lines[titleIndex].replace(/^#\s+/, "").trim();
  }

  // Find tag line: first non-empty line after title that contains #tag patterns
  if (titleIndex !== -1) {
    for (let i = titleIndex + 1; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed === "") continue;
      if (/^#\S/.test(trimmed) && !/^##/.test(trimmed)) {
        const tagMatches = trimmed.match(/#(\S+)/g);
        if (tagMatches) {
          tags = tagMatches.map((t) => t.slice(1));
          tagLineIndex = i;
        }
      }
      break;
    }
  }

  // Remove tag line from content
  const cleanedLines = lines.filter((_, index) => index !== tagLineIndex);
  let cleanedContent = cleanedLines.join("\n");

  // Extract image references
  const images: ImageRef[] = [];
  const seen = new Set<string>();

  // Obsidian wiki-style: ![[image.png]]
  const wikiImageRegex = /!\[\[([^\]]+\.(png|jpg|jpeg|gif|svg|webp|bmp))\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = wikiImageRegex.exec(cleanedContent)) !== null) {
    const filename = match[1].split("|")[0].trim(); // handle ![[img.png|400]]
    if (!seen.has(filename)) {
      images.push({ original: match[0], filename });
      seen.add(filename);
    }
  }

  // Standard markdown: ![alt](image.png) — only local, not http
  const mdImageRegex = /!\[([^\]]*)\]\((?!https?:\/\/)([^)]+\.(png|jpg|jpeg|gif|svg|webp|bmp))\)/gi;
  while ((match = mdImageRegex.exec(cleanedContent)) !== null) {
    const filename = match[2].replace(/^\.\//, "").trim();
    if (!seen.has(filename)) {
      images.push({ original: match[0], filename });
      seen.add(filename);
    }
  }

  // Rewrite image references to relative markdown paths
  for (const img of images) {
    // Replace wiki links: ![[file.png]] or ![[file.png|size]] → ![](./file.png)
    const wikiPattern = new RegExp(
      `!\\[\\[${escapeRegex(img.filename)}(\\|[^\\]]*)?\\]\\]`,
      "g",
    );
    cleanedContent = cleanedContent.replace(
      wikiPattern,
      `![](${img.filename})`,
    );
  }

  return {
    title: title || "Untitled",
    tags,
    content: cleanedContent,
    rawContent: content,
    images,
  };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function toSlug(filename: string): string {
  return filename.replace(/\.md$/, "").normalize("NFKC");
}
