import type { ReactNode } from "react";

function inline(text: string, key: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={`${key}-${index}`} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={`${key}-${index}`} className="rounded bg-stone-100 px-1 py-0.5 text-[0.92em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${key}-${index}`}>{part}</span>;
  });
}

function isTableRow(line: string): boolean {
  return line.trim().startsWith("|") && line.trim().endsWith("|");
}

function isSeparator(line: string): boolean {
  return /^\|\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|$/.test(line.trim());
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function Block({ text, index }: { text: string; index: number }) {
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length === 0) return null;
  if (lines.every((line) => isTableRow(line))) {
    const body = lines.filter((line) => !isSeparator(line));
    const header = body[0] ? cells(body[0]) : [];
    const rows = body.slice(1).map(cells);
    return (
      <div className="my-3 -mx-1 overflow-x-auto px-1">
        <table className="w-full border-collapse text-left text-[11px] tabular sm:text-sm">
          <thead>
            <tr className="border-b border-line text-[10px] uppercase tracking-wide text-slate sm:text-xs">
              {header.map((cell, cellIndex) => (
                <th key={`${cell}-${cellIndex}`} className={`py-1 pr-1 font-medium sm:pr-3 ${cellIndex === 0 ? "text-left" : "text-right"}`}>
                  {inline(cell, `h-${index}-${cellIndex}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={`${row.join("-")}-${rowIndex}`} className="border-b border-line/80">
                {header.map((_, cellIndex) => (
                  <td key={cellIndex} className={`py-1 pr-1 align-top sm:whitespace-nowrap sm:pr-3 ${cellIndex === 0 ? "text-left font-medium" : "text-right"}`}>
                    {inline(row[cellIndex] ?? "", `c-${index}-${rowIndex}-${cellIndex}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
    return (
      <ul className="my-2 list-disc space-y-1 pl-5 text-sm leading-6 text-ink">
        {lines.map((line, lineIndex) => (
          <li key={lineIndex}>{inline(line.replace(/^\s*[-*]\s+/, ""), `li-${index}-${lineIndex}`)}</li>
        ))}
      </ul>
    );
  }
  if (lines.every((line) => /^\s*\d+\.\s+/.test(line))) {
    return (
      <ol className="my-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-ink">
        {lines.map((line, lineIndex) => (
          <li key={lineIndex}>{inline(line.replace(/^\s*\d+\.\s+/, ""), `ol-${index}-${lineIndex}`)}</li>
        ))}
      </ol>
    );
  }
  return (
    <p className="my-2 text-sm leading-6 text-ink">
      {lines.map((line, lineIndex) => (
        <span key={lineIndex}>
          {lineIndex > 0 ? <br /> : null}
          {inline(line, `p-${index}-${lineIndex}`)}
        </span>
      ))}
    </p>
  );
}

export function AnswerMarkdown({ text }: { text: string }) {
  const blocks = text
    .trim()
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return (
    <div className="tabular text-ink">
      {blocks.map((block, index) => (
        <Block key={index} text={block} index={index} />
      ))}
    </div>
  );
}
