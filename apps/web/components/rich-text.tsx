import { Fragment, type ReactNode } from "react";

/**
 * Minimal, safe renderer for the small Markdown subset produced by the
 * ZarX assistant (headings, lists, quotes, bold, inline code). It never uses
 * dangerouslySetInnerHTML, so untrusted model output cannot inject HTML.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}-text-${index++}`}>
          {text.slice(lastIndex, match.index)}
        </Fragment>,
      );
    }

    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyPrefix}-bold-${index++}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<code key={`${keyPrefix}-code-${index++}`}>{token.slice(1, -1)}</code>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-tail-${index++}`}>
        {text.slice(lastIndex)}
      </Fragment>,
    );
  }

  return nodes;
}

export function RichText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length === 0) {
      return;
    }
    blocks.push(
      <ul key={`list-${blocks.length}`} className="rich-list">
        {listItems.map((item, index) => (
          <li key={`item-${index}`}>
            {renderInline(item, `list-${blocks.length}-${index}`)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, lineIndex) => {
    const line = rawLine.trim();

    if (!line) {
      flushList();
      return;
    }

    if (line.startsWith("### ")) {
      flushList();
      blocks.push(
        <h4 key={`h-${lineIndex}`}>
          {renderInline(line.slice(4), `h-${lineIndex}`)}
        </h4>,
      );
      return;
    }

    if (line.startsWith("## ") || line.startsWith("# ")) {
      flushList();
      const heading = line.replace(/^#{1,2}\s+/, "");
      blocks.push(
        <h4 key={`h-${lineIndex}`}>
          {renderInline(heading, `h-${lineIndex}`)}
        </h4>,
      );
      return;
    }

    if (line.startsWith("> ")) {
      flushList();
      blocks.push(
        <blockquote key={`quote-${lineIndex}`}>
          {renderInline(line.slice(2), `quote-${lineIndex}`)}
        </blockquote>,
      );
      return;
    }

    if (line.startsWith("- ") || line.startsWith("• ")) {
      listItems.push(line.slice(2));
      return;
    }

    flushList();
    blocks.push(
      <p key={`p-${lineIndex}`}>
        {renderInline(line, `p-${lineIndex}`)}
      </p>,
    );
  });

  flushList();

  return <div className="rich-text">{blocks}</div>;
}
