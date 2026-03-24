export interface ParsedNote {
  title: string;
  tags: string[];
  content: string;
  rawContent: string;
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
  const cleanedContent = cleanedLines.join("\n");

  return {
    title: title || "Untitled",
    tags,
    content: cleanedContent,
    rawContent: content,
  };
}

export function toSlug(filename: string): string {
  return filename.replace(/\.md$/, "").normalize("NFKC");
}
