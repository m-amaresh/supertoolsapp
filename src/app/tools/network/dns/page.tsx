"use client";

import { faGlobe } from "@fortawesome/free-solid-svg-icons/faGlobe";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Fragment, useCallback, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolActions,
  ToolEmptyState,
  ToolFieldHeader,
  ToolOutdatedNote,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { useWorkerRun } from "@/hooks/useWorkerRun";
import {
  buildQuery,
  DNS_RECORD_TYPES,
  type DnsRecord,
  type DnsRecordType,
  type DohResult,
  dohFailureMessage,
  formatRecords,
  formatTtl,
  formatTtlExact,
  normalizeDomain,
  parseResponse,
  type RecordView,
  rcodeMessage,
  resolverUrl,
} from "@/lib/dns";
import { DNS_RESOLVERS, type DnsResolverId } from "@/lib/dns-resolvers";
import { toolName } from "@/lib/tools";

const ALL = "all";

const typeOptions = [
  { value: ALL, label: "All common types" },
  ...DNS_RECORD_TYPES.map(({ type }) => ({ value: type, label: type })),
];

const resolverOptions = DNS_RESOLVERS.map((r) => ({
  value: r.id,
  label: r.label,
}));

type DohResponse =
  { ok: true; answers: DohResult[] } | { ok: false; code: string };

interface TypeResult {
  type: DnsRecordType;
  records: DnsRecord[];
  /** Why this type has no records, when the answer was not a plain "none". */
  problem: string | null;
}

interface Lookup {
  domain: string;
  resolverLabel: string;
  /** What the run was asked with, to flag it once the inputs change. */
  key: string;
  results: TypeResult[];
  /** Every answer carried the resolver's DNSSEC-validated (AD) flag. */
  authenticated: boolean;
  /** NXDOMAIN and the like apply to the name, so they show once. */
  nameProblem: string | null;
}

export default function DnsLookup() {
  const [input, setInput] = useState("");
  const [recordType, setRecordType] = useState<string>(ALL);
  const [resolver, setResolver] = useState<DnsResolverId>("cloudflare");
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [announcement, announce] = useAnnouncer();
  const [resultRef, focusResult] = useFocusResult<HTMLDivElement>();
  const { start, cancel } = useWorkerRun();

  const currentKey = `${input.trim()}|${recordType}|${resolver}`;

  const stop = useCallback(() => {
    cancel();
    setBusy(false);
  }, [cancel]);

  const run = useCallback(() => {
    if (busy) return;
    setError(null);
    announce("");
    let domain: string;
    try {
      domain = normalizeDomain(input);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "That domain cannot be looked up.",
      );
      return;
    }
    const types = (
      recordType === ALL ? DNS_RECORD_TYPES.map((t) => t.type) : [recordType]
    ) as DnsRecordType[];
    const queries = types.map(
      (type) => buildQuery(domain, type).buffer as ArrayBuffer,
    );
    const label =
      DNS_RESOLVERS.find((r) => r.id === resolver)?.label ?? resolver;
    const key = currentKey;
    setBusy(true);
    start<{ resolver: string; queries: ArrayBuffer[] }, DohResponse>(
      () => new Worker("/dns/doh-worker.js"),
      { resolver: resolverUrl(resolver), queries },
      queries,
      {
        onMessage: (response) => {
          setBusy(false);
          if (!response.ok) {
            setError(
              "The lookup could not be sent. Reload the page and try again.",
            );
            return undefined;
          }
          let nameProblem: string | null = null;
          let authenticated = true;
          const answered: DnsRecord[] = [];
          const results = types.map((type, i): TypeResult => {
            const result = response.answers[i];
            if (!result?.ok) {
              authenticated = false;
              return {
                type,
                records: [],
                problem: result
                  ? dohFailureMessage(result, label)
                  : "No answer.",
              };
            }
            try {
              const answer = parseResponse(new Uint8Array(result.message));
              authenticated &&= answer.authenticated;
              if (answer.rcodeName === "NXDOMAIN")
                nameProblem = rcodeMessage(answer, domain);
              answered.push(...answer.records);
              return {
                type,
                records: answer.records,
                problem:
                  answer.rcodeName === "NXDOMAIN"
                    ? null
                    : rcodeMessage(answer, domain),
              };
            } catch (e) {
              authenticated = false;
              return {
                type,
                records: [],
                problem:
                  e instanceof Error
                    ? e.message
                    : "The answer could not be read.",
              };
            }
          });
          // Asked for every type, each record shows once, under its own type
          // (a CNAME the resolver followed for A appears under CNAME only).
          // Asked for one type, its answer shows whole, CNAMEs included.
          if (recordType === ALL) {
            const seen = new Set<string>();
            const unique = answered.filter((r) => {
              const id = `${r.name}|${r.type}|${r.data}`;
              if (seen.has(id)) return false;
              seen.add(id);
              return true;
            });
            for (const result of results) {
              result.records = unique.filter((r) => r.type === result.type);
            }
          }
          const total = results.reduce((n, r) => n + r.records.length, 0);
          setLookup({
            domain,
            resolverLabel: label,
            key,
            results,
            authenticated: authenticated && total > 0,
            nameProblem,
          });
          focusResult();
          announce(
            nameProblem
              ? nameProblem
              : `Found ${total} record${total === 1 ? "" : "s"} for ${domain}.`,
          );
          return undefined;
        },
        onFailure: () => {
          setBusy(false);
          setError("The DNS worker failed to start in this browser.");
        },
      },
    );
  }, [
    announce,
    busy,
    currentKey,
    focusResult,
    input,
    recordType,
    resolver,
    start,
  ]);

  useRunShortcut(run, !busy);

  const edit = useCallback(
    (text: string) => {
      stop();
      setInput(text);
      setError(null);
    },
    [stop],
  );
  const {
    paste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, edit, stop);

  const clear = useCallback(() => {
    cancelPaste();
    stop();
    setInput("");
    setError(null);
    setLookup(null);
    announce("");
  }, [announce, cancelPaste, stop]);

  const allRecords = useMemo(
    () => lookup?.results.flatMap((r) => r.records) ?? [],
    [lookup],
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/network/dns")}
        description="Look up A, AAAA, MX, TXT and other DNS records through a public DNS-over-HTTPS resolver"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Resolver" htmlFor="dns-resolver">
                <ToolbarSelect
                  id="dns-resolver"
                  value={resolver}
                  onChange={(value) => {
                    stop();
                    setResolver(value as DnsResolverId);
                  }}
                  options={resolverOptions}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Record type" htmlFor="dns-type">
                <ToolbarSelect
                  id="dns-type"
                  value={recordType}
                  onChange={(value) => {
                    stop();
                    setRecordType(value);
                  }}
                  options={typeOptions}
                />
              </ToolbarGroup>
            </>
          }
        />

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Domain to Look Up" htmlFor="dns-domain">
              <InputActions
                onPaste={paste}
                onClear={input || lookup ? clear : undefined}
              />
            </ToolFieldHeader>
            <Input
              id="dns-domain"
              value={input}
              onChange={(e) => edit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") run();
              }}
              className="font-mono"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              inputMode="url"
              placeholder="example.com"
            />
          </section>
          <ToolActions>
            <Button
              type="button"
              onClick={run}
              aria-disabled={busy}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              {busy ? "Looking up…" : "Look up"}
              <RunShortcutHint />
            </Button>
          </ToolActions>
        </ToolBody>

        {lookup ? (
          <div
            ref={resultRef}
            tabIndex={-1}
            className="border-t border-border outline-none"
          >
            <ToolFieldHeader
              label={`DNS Records for ${lookup.domain}`}
              className="mb-0 px-4 py-3"
            >
              <ToolMeta>via {lookup.resolverLabel}</ToolMeta>
              {allRecords.length > 0 && (
                <CopyButton text={formatRecords(allRecords)} />
              )}
            </ToolFieldHeader>
            <div className="space-y-3 px-4 pb-4">
              {lookup.key !== currentKey && (
                <ToolOutdatedNote>
                  The domain or settings changed after this lookup. Look up
                  again to update it.
                </ToolOutdatedNote>
              )}
              {lookup.nameProblem ? (
                <AlertBox variant="warn" role="presentation">
                  <span>{lookup.nameProblem}</span>
                </AlertBox>
              ) : (
                <>
                  <RecordSummary lookup={lookup} />
                  {lookup.results
                    .filter(
                      (r) =>
                        r.records.length > 0 ||
                        r.problem ||
                        lookup.results.length === 1,
                    )
                    .map((result) => (
                      <RecordSection key={result.type} result={result} />
                    ))}
                  <EmptyTypes lookup={lookup} />
                </>
              )}
            </div>
          </div>
        ) : (
          <ToolEmptyState icon={faGlobe} className="mx-4 mb-4">
            Enter a domain and click Look up
          </ToolEmptyState>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Lookups go from your browser straight to the resolver you pick, over
        HTTPS (DNS-over-HTTPS). That resolver sees the domain and your IP
        address; the SuperTools server sees neither. &ldquo;DNSSEC
        validated&rdquo; is the resolver&apos;s claim (the AD flag); this page
        does not check DNSSEC signatures itself.
      </ToolFootnote>
    </ToolPage>
  );
}

/** Record types found, each a link to its section, and the DNSSEC claim. */
function RecordSummary({ lookup }: { lookup: Lookup }) {
  const found = lookup.results.filter((r) => r.records.length > 0);
  if (found.length === 0 && !lookup.authenticated) return null;
  return (
    <nav
      aria-label="Record types found"
      className="flex flex-wrap items-center gap-1.5"
    >
      {found.map((result) => (
        // The link carries the 24px hit area; the badge keeps the look.
        <a
          key={result.type}
          href={`#dns-${result.type}`}
          className="inline-flex min-h-6 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Badge variant="outline" className="font-mono">
            {result.type}
            <span className="text-muted-foreground">
              {result.records.length}
            </span>
          </Badge>
        </a>
      ))}
      {lookup.authenticated && (
        <span className="inline-flex min-h-6 items-center gap-1 rounded-full bg-success-muted px-2 text-xs font-medium text-success-foreground">
          <FontAwesomeIcon
            icon={faShieldHalved}
            className="h-3 w-3"
            aria-hidden="true"
          />
          DNSSEC validated by resolver
        </span>
      )}
    </nav>
  );
}

/** One record type's answers, each in its parts, with a readable TTL. */
function RecordSection({ result }: { result: TypeResult }) {
  const records =
    result.type === "MX"
      ? result.records.toSorted(
          (a, b) =>
            (a.view.kind === "mx" ? a.view.priority : 0) -
            (b.view.kind === "mx" ? b.view.priority : 0),
        )
      : result.records;
  return (
    <section
      id={`dns-${result.type}`}
      className="scroll-mt-20 rounded-lg border border-border bg-muted/15 px-3 pt-3"
    >
      <ToolFieldHeader label={`${result.type} records`}>
        {records.length > 0 && (
          <>
            <ToolMeta>{records.length}</ToolMeta>
            <CopyButton text={formatRecords(records)} />
          </>
        )}
      </ToolFieldHeader>
      {records.length > 0 ? (
        <ul className="divide-y divide-border text-sm">
          {records.map((record) => (
            <li
              key={`${record.name}|${record.type}|${record.data}`}
              className="flex items-baseline gap-3 py-2"
            >
              <div className="min-w-0 flex-1 font-mono wrap-anywhere">
                {record.type !== result.type && (
                  <Badge variant="outline" className="mr-2 font-mono">
                    {record.type}
                  </Badge>
                )}
                <RecordValue view={record.view} ttl={record.ttl} />
              </div>
              {record.view.kind !== "soa" && (
                <span
                  className="shrink-0 font-mono text-xs text-muted-foreground"
                  title={`TTL ${record.ttl.toLocaleString("en-US")} seconds`}
                >
                  {formatTtl(record.ttl)}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="pb-3 text-sm text-muted-foreground">
          {result.problem ?? `No ${result.type} records.`}
        </p>
      )}
    </section>
  );
}

function RecordValue({ view, ttl }: { view: RecordView; ttl: number }) {
  // Badges sit inline, so the value wraps after them rather than below.
  const tag = "mr-2 align-baseline font-mono";
  switch (view.kind) {
    case "mx":
      return (
        <>
          <Badge variant="secondary" className={tag} title="Priority">
            {view.priority}
          </Badge>
          {view.host}
        </>
      );
    case "caa":
      return (
        <>
          <Badge variant="secondary" className={tag}>
            {view.tag}
          </Badge>
          {view.value}
          {view.critical && (
            <Badge variant="outline" className="ml-2">
              critical
            </Badge>
          )}
        </>
      );
    case "txt":
      return (
        <>
          {view.label && (
            <Badge variant="secondary" className="mr-2 align-baseline">
              {view.label}
            </Badge>
          )}
          <span className="whitespace-pre-wrap">{view.value}</span>
        </>
      );
    case "soa":
      return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-sans">
          {[
            ...view.fields,
            {
              label: "TTL",
              value: formatTtlExact(ttl),
            },
          ].map((field) => (
            <Fragment key={field.label}>
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="min-w-0 font-mono wrap-anywhere">{field.value}</dd>
            </Fragment>
          ))}
        </dl>
      );
    default:
      return <>{view.value}</>;
  }
}

/** Types asked about that came back empty, in one line instead of a box each. */
function EmptyTypes({ lookup }: { lookup: Lookup }) {
  if (lookup.results.length === 1) return null;
  const empty = lookup.results
    .filter((r) => r.records.length === 0 && !r.problem)
    .map((r) => r.type);
  if (empty.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      No records of type {empty.join(", ")}.
    </p>
  );
}
