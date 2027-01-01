"use client";

import { faFile } from "@fortawesome/free-solid-svg-icons/faFile";
import { faFlask } from "@fortawesome/free-solid-svg-icons/faFlask";
import { faSitemap } from "@fortawesome/free-solid-svg-icons/faSitemap";
import { useCallback, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
  UploadAction,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useLiveResult } from "@/hooks/useLiveResult";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import {
  ASN1_SAMPLE_PEM,
  type Asn1Input,
  type Asn1Node,
  type Asn1Parse,
  decodeAsn1File,
  decodeAsn1Text,
  formatAsn1,
  isPostQuantumOid,
  MAX_ASN1_BYTES,
  parseDer,
} from "@/lib/asn1";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { byteCount } from "@/lib/pqc-encoding";
import { formatBytes } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";
import { errorMessage } from "@/lib/utils";

const TOOL_PATH = "/tools/encode/asn1";

const FORMAT_LABELS: Record<Asn1Input["format"], string> = {
  pem: "PEM",
  base64: "Base64",
  hex: "Hex",
  binary: "Binary DER",
};

interface Decoded {
  input?: Asn1Input;
  parse?: Asn1Parse;
  error?: string;
}

const decodeFailure = (error: unknown): Decoded => ({
  error: errorMessage(error, "This could not be decoded as DER."),
});

/** One element of the tree; constructed ones fold open and shut. */
function NodeView({ node }: { node: Asn1Node }) {
  const pq =
    node.name === "OBJECT IDENTIFIER" &&
    node.value !== undefined &&
    isPostQuantumOid(node.value.split(" ")[0]);
  const line = (
    <span className="font-mono text-sm break-all">
      <span className="font-medium text-foreground">{node.name}</span>
      {node.value && (
        <span className="text-muted-foreground"> {node.value}</span>
      )}
      {pq && <span className="text-muted-foreground"> · post-quantum</span>}
      <span className="ml-2 text-xs text-muted-foreground">
        @{node.offset} · {byteCount(node.length)}
        {node.encapsulated ? " · contains DER" : ""}
      </span>
    </span>
  );
  if (!node.children) {
    return <li className="py-0.5">{line}</li>;
  }
  return (
    <li className="py-0.5">
      <details open>
        <summary className="min-h-6 cursor-pointer rounded-sm">{line}</summary>
        <ul className="ml-2 border-l border-border pl-4">
          {node.children.map((child) => (
            <NodeView key={child.offset} node={child} />
          ))}
        </ul>
      </details>
    </li>
  );
}

export default function Asn1Decoder() {
  const [input, setInput] = useState("");
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(
    null,
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const fileAttempt = useAttempt();

  // The newest bytes, known before React renders them, so that an edit, Clear
  // or leaving zeroes them.
  const fileBytesRef = useRef<Uint8Array | null>(null);
  const decodedBytesRef = useRef<Uint8Array | null>(null);

  const compute = useCallback((): Decoded => {
    const decoded = file ? decodeAsn1File(file.bytes) : decodeAsn1Text(input);
    decodedBytesRef.current = decoded.bytes;
    return { input: decoded, parse: parseDer(decoded.bytes) };
  }, [file, input]);
  const active =
    Boolean(file) || (input.trim() !== "" && input.length <= MAX_INPUT_SIZE);
  const { value, pending } = useLiveResult(active ? compute : null, {
    onError: decodeFailure,
    delayMs: 200,
  });
  const result = active ? value : undefined;
  const parse = result?.parse;

  const announcement = useAnnouncement(
    parse
      ? `Decoded ${parse.count.toLocaleString("en-US")} ASN.1 elements.`
      : "",
    500,
    parse,
  );

  const edit = useCallback(
    (text: string) => {
      fileAttempt.invalidate();
      for (const bytes of [fileBytesRef, decodedBytesRef]) {
        bytes.current?.fill(0);
        bytes.current = null;
      }
      setFile(null);
      setFileError(null);
      setInput(text);
    },
    [fileAttempt],
  );
  const {
    paste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, edit, () => fileAttempt.invalidate());

  const chooseFile = useCallback(
    async (chosen: File) => {
      cancelPaste();
      const attempt = fileAttempt.begin();
      // PEM of a key this size is about a third larger than its DER.
      if (chosen.size > MAX_ASN1_BYTES * 2) {
        setFileError(
          `That file is ${formatBytes(chosen.size)}. The limit is ${formatBytes(MAX_ASN1_BYTES)} of DER.`,
        );
        return;
      }
      try {
        const bytes = new Uint8Array(await chosen.arrayBuffer());
        if (!fileAttempt.isCurrent(attempt)) {
          bytes.fill(0);
          return;
        }
        setFileError(null);
        setInput("");
        fileBytesRef.current = bytes;
        setFile({ name: chosen.name, bytes });
      } catch {
        if (fileAttempt.isCurrent(attempt))
          setFileError("That file could not be read.");
      }
    },
    [cancelPaste, fileAttempt],
  );

  // Back can show this page as it was left. The input may be a private key,
  // in any encoding, so it and the tree decoded from it always go first.
  useWipeOnPageHide(() => {
    cancelPaste();
    edit("");
  });

  const dump = useMemo(() => (parse ? formatAsn1(parse.nodes) : ""), [parse]);

  const inputHint = (() => {
    if (!result?.input) {
      return input.length > MAX_INPUT_SIZE
        ? null
        : "PEM, Base64 or hex (spaces and colons allowed), or Upload a DER or PEM file.";
    }
    const { format, label, blocks, bytes } = result.input;
    const what = label
      ? `${FORMAT_LABELS[format]} ${label}`
      : FORMAT_LABELS[format];
    const more =
      blocks && blocks > 1
        ? ` ${blocks} blocks found; the first is decoded.`
        : "";
    return `${what}, ${byteCount(bytes.length)} of DER.${more}`;
  })();

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Decode ASN.1 DER, PEM or Base64 into a readable tree: certificates, keys and signatures, including post-quantum algorithms"
      />

      <ToolCard>
        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {input.length > MAX_INPUT_SIZE && (
            <AlertBox variant="warn">
              <span>
                Input exceeds 1,000,000 characters, more than any DER this tool
                decodes; decoding paused.
              </span>
            </AlertBox>
          )}
          {fileError && (
            <AlertBox variant="error">
              <span>{fileError}</span>
            </AlertBox>
          )}
          {result?.error && (
            <AlertBox variant="error">
              <span>{result.error}</span>
            </AlertBox>
          )}
          {parse && parse.warnings.length > 0 && (
            <AlertBox variant="warn">
              <span>
                Decoded, but not strict DER: {parse.warnings[0]}
                {parse.warnings.length > 1
                  ? ` (and ${parse.warnings.length - 1} more)`
                  : ""}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader
              label="ASN.1 to Decode"
              htmlFor={file ? undefined : "asn1-input"}
            >
              <InputActions
                onPaste={paste}
                onClear={input || file ? () => edit("") : undefined}
              >
                <UploadAction onChange={chooseFile} />
                <ToolAction
                  icon={faFlask}
                  onClick={() => edit(ASN1_SAMPLE_PEM)}
                >
                  Load sample
                </ToolAction>
              </InputActions>
            </ToolFieldHeader>
            {file ? (
              <ToolEmptyState icon={faFile}>
                {file.name} · {formatBytes(file.bytes.length)}. Clear it to
                paste text instead.
              </ToolEmptyState>
            ) : (
              <Textarea
                id="asn1-input"
                name="asn1-input"
                value={input}
                onChange={(e) => edit(e.target.value)}
                placeholder="-----BEGIN CERTIFICATE-----, Base64 or hex"
                rows={8}
                spellCheck={false}
                aria-describedby="asn1-input-hint"
                className="min-h-40 font-mono break-all md:min-h-56"
              />
            )}
            {inputHint && <ToolHint id="asn1-input-hint">{inputHint}</ToolHint>}
          </section>

          {parse ? (
            <section>
              <ToolFieldHeader label="ASN.1 Structure">
                <ToolMeta>
                  {parse.count.toLocaleString("en-US")} elements · depth{" "}
                  {parse.depth}
                </ToolMeta>
                {/* While an edit waits, this is the previous input's dump. */}
                <CopyButton text={dump} disabled={pending} />
              </ToolFieldHeader>
              <div className="max-h-[40rem] overflow-auto rounded-md border border-border bg-background p-3">
                <ul aria-label="ASN.1 structure">
                  {parse.nodes.map((node) => (
                    <NodeView key={node.offset} node={node} />
                  ))}
                </ul>
              </div>
            </section>
          ) : (
            <ToolEmptyState icon={faSitemap}>
              The decoded structure appears here as you type
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={parse ? announcement : ""} />
      </ToolCard>

      <ToolFootnote>
        Decodes strict DER (no BER indefinite lengths), up to{" "}
        {formatBytes(MAX_ASN1_BYTES)}, 64 levels and 10,000 elements. Values
        inside a BIT STRING or OCTET STRING are shown as DER only when all of
        them decode. Names common X.509, RSA, EC and hash identifiers, and the
        post-quantum ML-KEM, ML-DSA, SLH-DSA and X-Wing ones. Nothing leaves
        your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
