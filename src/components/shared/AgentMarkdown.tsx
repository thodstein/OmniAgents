import React, { useMemo, useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { parseInlineTokens, parseMarkdownBlocks } from '../../engine/agent_markdown';

interface AgentMarkdownProps {
  content: string;
  mono?: boolean;
  onOpenFileRef?: (filePath: string, line?: number) => void;
}

const CodeBlock: React.FC<{ lang: string; content: string }> = ({ lang, content }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(content).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="my-1.5 rounded-lg overflow-hidden border border-slate-700/80 bg-[#05080F]">
      <div className="px-2.5 py-1 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
        <span className="uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Скопировано' : 'Копировать'}</span>
        </button>
      </div>
      <pre className="p-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre">
        {content}
      </pre>
    </div>
  );
};

export const AgentMarkdown: React.FC<AgentMarkdownProps> = ({
  content,
  mono = false,
  onOpenFileRef,
}) => {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  const renderInline = (text: string) =>
    parseInlineTokens(text).map((tok, i) => {
      if (tok.type === 'code') {
        return (
          <code
            key={i}
            className="px-1 py-0.5 rounded bg-slate-800/80 dark:bg-slate-800 text-cyan-200 dark:text-cyan-300 font-mono text-[0.92em]"
          >
            {tok.text}
          </code>
        );
      }
      if (tok.type === 'bold') {
        return (
          <strong key={i} className="font-semibold text-inherit">
            {tok.text}
          </strong>
        );
      }
      if (tok.type === 'file_ref') {
        if (!onOpenFileRef) {
          return (
            <span key={i} className="font-mono text-cyan-400 break-all">
              {tok.raw}
            </span>
          );
        }
        return (
          <button
            key={i}
            type="button"
            onClick={() => onOpenFileRef(tok.path, tok.line)}
            className="inline-flex items-center gap-0.5 px-1 py-px mx-0.5 rounded bg-blue-950/50 border border-blue-800/70 font-mono text-[10.5px] text-cyan-300 hover:border-cyan-400 hover:text-white align-baseline break-all text-left"
          >
            <FileCode2 className="w-2.5 h-2.5 shrink-0" />
            <span>{tok.raw}</span>
          </button>
        );
      }
      return <React.Fragment key={i}>{tok.text}</React.Fragment>;
    });

  return (
    <div className={`space-y-1.5 break-words ${mono ? 'font-mono text-[11px]' : 'font-sans text-xs'} leading-relaxed`}>
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return <CodeBlock key={idx} lang={block.lang} content={block.content} />;
        }
        if (block.type === 'heading') {
          const cls =
            block.level === 1
              ? 'text-sm font-bold text-white'
              : block.level === 2
                ? 'text-[13px] font-semibold text-white'
                : 'text-xs font-semibold text-cyan-300';
          return (
            <div key={idx} className={`${cls} pt-1`}>
              {renderInline(block.text)}
            </div>
          );
        }
        if (block.type === 'list') {
          return block.ordered ? (
            <ol key={idx} className="list-decimal list-inside space-y-1 pl-0.5">
              {block.items.map((item, j) => (
                <li key={j} className="leading-relaxed">
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          ) : (
            <ul key={idx} className="space-y-1 pl-1">
              {block.items.map((item, j) => (
                <li key={j} className="flex items-start gap-1.5 leading-relaxed">
                  <span className="text-cyan-400 shrink-0 leading-relaxed">•</span>
                  <span className="min-w-0 flex-1">{renderInline(item)}</span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <div key={idx} className="whitespace-pre-wrap">
            {renderInline(block.text)}
          </div>
        );
      })}
    </div>
  );
};
