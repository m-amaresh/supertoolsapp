import { ML_KEM_PARAMETER_SETS } from "./ml-kem";
import { SIGNATURE_ALGORITHMS } from "./pq-signature";
import { X_WING } from "./x-wing";

/**
 * The rows of the Post-Quantum hub's comparison tables, built from the
 * parameter sets the tools themselves use, so the published sizes can never
 * drift from what the tools check.
 */

export interface KemComparisonRow {
  name: string;
  standard: string;
  /** NIST security category, 1 to 5. */
  securityCategory: number;
  publicKeyBytes: number;
  secretKeyBytes: number;
  ciphertextBytes: number;
  sharedSecretBytes: number;
}

export interface SignatureComparisonRow {
  name: string;
  standard: string;
  securityCategory: number;
  publicKeyBytes: number;
  secretKeyBytes: number;
  signatureBytes: number;
}

/** ML-KEM's three sets (FIPS 203), then X-Wing (an IETF draft). */
export function kemComparison(): KemComparisonRow[] {
  return [
    ...ML_KEM_PARAMETER_SETS.map((set) => ({
      name: set.name,
      standard: "FIPS 203",
      securityCategory: set.securityCategory,
      publicKeyBytes: set.publicKeyBytes,
      secretKeyBytes: set.secretKeyBytes,
      ciphertextBytes: set.ciphertextBytes,
      sharedSecretBytes: set.sharedSecretBytes,
    })),
    {
      name: X_WING.name,
      standard: "IETF draft",
      // X-Wing combines ML-KEM-768 with X25519: ML-KEM-768's category.
      securityCategory: 3,
      publicKeyBytes: X_WING.publicKeyBytes,
      secretKeyBytes: X_WING.secretKeyBytes,
      ciphertextBytes: X_WING.ciphertextBytes,
      sharedSecretBytes: X_WING.sharedSecretBytes,
    },
  ];
}

/** ML-DSA (FIPS 204), then SLH-DSA (FIPS 205), in the tools' order. */
export function signatureComparison(): SignatureComparisonRow[] {
  return SIGNATURE_ALGORITHMS.map((algorithm) => ({
    name: algorithm.name,
    standard: algorithm.family === "ML-DSA" ? "FIPS 204" : "FIPS 205",
    securityCategory: algorithm.securityCategory,
    publicKeyBytes: algorithm.publicKeyBytes,
    secretKeyBytes: algorithm.secretKeyBytes,
    signatureBytes: algorithm.signatureBytes,
  }));
}
