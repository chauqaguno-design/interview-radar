import React, { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({
  gfm: true,
  breaks: true,
});

function stripYamlFrontmatter(markdown: string): string {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
}

function wrapTables(html: string): string {
  return html
    .replace(/<table(\s|>)/gi, '<div class="table-wrap"><table$1')
    .replace(/<\/table>/gi, '</table></div>');
}

interface MarkdownViewerProps {
  markdown: string;
  showRaw?: boolean;
  onOpenExternalUrl?: (url: string) => void;
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  markdown,
  showRaw = false,
  onOpenExternalUrl,
}) => {
  const safeHtml = useMemo(() => {
    if (showRaw) return '';
    const body = stripYamlFrontmatter(markdown);
    const rendered = marked.parse(body, { async: false }) as string;
    const sanitized = DOMPurify.sanitize(rendered, {
      ADD_TAGS: ['details', 'summary'],
      ADD_ATTR: ['open', 'target', 'rel'],
    });
    return wrapTables(sanitized);
  }, [markdown, showRaw]);

  if (showRaw) {
    return <pre className="md-raw-pre">{markdown}</pre>;
  }

  return (
    <div
      className="md-prose"
      onClick={(e) => {
        const anchor = (e.target as HTMLElement).closest('a');
        if (anchor && anchor.href && /^https?:\/\//i.test(anchor.href)) {
          e.preventDefault();
          onOpenExternalUrl?.(anchor.href);
        }
      }}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
};
