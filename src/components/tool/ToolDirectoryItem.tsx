"use client";
import Link from "next/link";
import { ToolIcon } from "@/components/tool/ToolIcon";
import { trackTool } from "@/lib/tool-events";
import type { ToolDefinition } from "@/lib/tools";

export function ToolDirectoryItem({
  tool,
  featured = false,
}: {
  tool: ToolDefinition;
  featured?: boolean;
}) {
  return (
    <Link
      href={tool.href}
      onClick={() => trackTool("tool_select", tool.href)}
      prefetch={false}
      className={
        featured
          ? "group flex items-center gap-3 rounded-lg border border-border bg-surface p-3 transition-colors hover:border-primary sm:flex-col sm:items-stretch sm:gap-4 sm:rounded-xl sm:p-5"
          : "group flex min-w-0 items-center gap-3 rounded-md px-3 py-3 transition-colors hover:bg-muted sm:px-4"
      }
    >
      <span
        className={
          featured
            ? "flex shrink-0 items-center justify-between gap-2"
            : "shrink-0"
        }
      >
        <span
          className={
            featured
              ? "grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground"
              : "grid size-9 place-items-center rounded-md border border-border bg-surface text-muted-foreground"
          }
        >
          <ToolIcon
            icon={tool.icon}
            className={featured ? "size-[18px]" : "size-4"}
          />
        </span>
        {featured && (
          <span className="hidden font-mono text-xs text-muted-foreground sm:block">
            {tool.sidebarCategory}
          </span>
        )}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold leading-snug text-foreground underline-offset-4 group-hover:underline">
          {tool.name}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
          {tool.description}
        </span>
      </span>
    </Link>
  );
}
