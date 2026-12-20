import {
  type KemComparisonRow,
  kemComparison,
  type SignatureComparisonRow,
  signatureComparison,
} from "@/lib/pqc-comparison";

const bytes = (n: number) => n.toLocaleString("en-US");

interface Column<Row> {
  label: string;
  value: (row: Row) => string;
}

function ComparisonTable<Row extends { name: string }>({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              Algorithm
            </th>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className="px-3 py-2 text-right font-medium whitespace-nowrap"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-t border-border">
              <th
                scope="row"
                className="px-3 py-2 font-mono font-normal whitespace-nowrap"
              >
                {row.name}
              </th>
              {columns.map((column) => (
                <td
                  key={column.label}
                  className="px-3 py-2 text-right font-mono whitespace-nowrap"
                >
                  {column.value(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const KEM_COLUMNS: Column<KemComparisonRow>[] = [
  { label: "Standard", value: (r) => r.standard },
  { label: "Category", value: (r) => String(r.securityCategory) },
  { label: "Public key", value: (r) => bytes(r.publicKeyBytes) },
  { label: "Private key", value: (r) => bytes(r.secretKeyBytes) },
  { label: "Ciphertext", value: (r) => bytes(r.ciphertextBytes) },
  { label: "Shared secret", value: (r) => bytes(r.sharedSecretBytes) },
];

const SIGNATURE_COLUMNS: Column<SignatureComparisonRow>[] = [
  { label: "Standard", value: (r) => r.standard },
  { label: "Category", value: (r) => String(r.securityCategory) },
  { label: "Public key", value: (r) => bytes(r.publicKeyBytes) },
  { label: "Private key", value: (r) => bytes(r.secretKeyBytes) },
  { label: "Signature", value: (r) => bytes(r.signatureBytes) },
];

/**
 * Size and security comparison for the Post-Quantum hub. Every number comes
 * from the parameter sets the tools use (src/lib/pqc-comparison.ts).
 */
export function PqcComparison() {
  return (
    <section aria-labelledby="pqc-comparison" className="mt-8 max-w-3xl">
      <h2
        id="pqc-comparison"
        className="text-lg font-semibold tracking-tight text-foreground"
      >
        Compare the algorithms
      </h2>
      <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
        Sizes are in bytes, from the parameter sets these tools use. NIST
        security categories 1, 3 and 5 are as hard to break as AES-128, AES-192
        and AES-256 key search; 2 matches a SHA-256 collision.
      </p>
      <h3 className="mt-6 mb-2 text-base font-semibold text-foreground">
        Key encapsulation
      </h3>
      <ComparisonTable
        caption="Key encapsulation sizes in bytes"
        columns={KEM_COLUMNS}
        rows={kemComparison()}
      />
      <h3 className="mt-6 mb-2 text-base font-semibold text-foreground">
        Signatures
      </h3>
      <ComparisonTable
        caption="Signature sizes in bytes"
        columns={SIGNATURE_COLUMNS}
        rows={signatureComparison()}
      />
      <p className="mt-3 max-w-prose text-sm text-muted-foreground">
        SLH-DSA&apos;s &ldquo;s&rdquo; sets give smaller signatures, its
        &ldquo;f&rdquo; sets faster signing. X-Wing pairs ML-KEM-768 with X25519
        and is still an IETF draft.
      </p>
    </section>
  );
}
