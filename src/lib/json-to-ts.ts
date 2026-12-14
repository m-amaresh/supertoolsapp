/**
 * Infer TypeScript types from a JSON sample.
 *
 * The types describe the sample, not every value the source could ever send:
 * a key seen in only some array items becomes optional, a key seen with
 * several value types becomes a union, and an empty array is `unknown[]`
 * because there is nothing to infer from. Object shapes with the same keys
 * and types, in any order, share one declaration. An empty object is
 * `{ [key: string]: unknown }`, written inline.
 */

export interface JsonToTsOptions {
  rootName: string;
  /** `interface Foo {}` or `type Foo = {};` */
  declaration: "interface" | "type";
  exported: boolean;
}

/** Deeper nesting than this is refused rather than recursed into. */
export const MAX_JSON_DEPTH = 64;

type Primitive = "string" | "number" | "boolean" | "null";

/** A set of alternatives for one value position (a union). */
interface Union {
  primitives: Set<Primitive>;
  /** All arrays seen here, merged into one: their elements form a union. */
  array: Union | null;
  /** All objects seen here, merged into one shape. */
  object: ObjectShape | null;
}

interface ObjectShape {
  /** Field name -> the union of its values and how many objects had it. */
  fields: Map<string, { union: Union; count: number }>;
  /** How many objects were merged into this shape. */
  count: number;
  /** Name hint: the key it was found under. */
  hint: string;
}

function emptyUnion(): Union {
  return { primitives: new Set(), array: null, object: null };
}

function addValue(union: Union, value: unknown, hint: string, depth: number) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error(`JSON nested deeper than ${MAX_JSON_DEPTH} levels`);
  }
  if (value === null) union.primitives.add("null");
  else if (typeof value === "string") union.primitives.add("string");
  else if (typeof value === "number") union.primitives.add("number");
  else if (typeof value === "boolean") union.primitives.add("boolean");
  else if (Array.isArray(value)) {
    union.array ??= emptyUnion();
    // Items are named after the singular key ("users" -> User); when that
    // changes nothing ("data", the root) they become DataItem, RootItem.
    const itemHint = singular(hint) === hint ? `${hint}Item` : singular(hint);
    for (const item of value) {
      addValue(union.array, item, itemHint, depth + 1);
    }
  } else if (typeof value === "object") {
    union.object ??= { fields: new Map(), count: 0, hint };
    const shape = union.object;
    shape.count += 1;
    for (const [key, field] of Object.entries(
      value as Record<string, unknown>,
    )) {
      let entry = shape.fields.get(key);
      if (!entry) {
        entry = { union: emptyUnion(), count: 0 };
        shape.fields.set(key, entry);
      }
      entry.count += 1;
      addValue(entry.union, field, key, depth + 1);
    }
  }
}

/** "users" -> "user", "categories" -> "category"; others unchanged. */
export function singular(word: string): string {
  if (/ies$/i.test(word) && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ss|us|is)$/i.test(word)) return word;
  if (/s$/i.test(word) && word.length > 2) return word.slice(0, -1);
  return word;
}

/** "user_profile", "user-profile", "userProfile" -> "UserProfile". */
export function pascalCase(word: string): string {
  const parts = word
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const name = parts
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
  if (name === "") return "Item";
  return /^[0-9]/.test(name) ? `T${name}` : name;
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Global names a generated declaration must not take. Declaring one would
 * shadow the built-in in a module (`interface Record` breaks every
 * `Record<…>`) or merge into it in a script (`interface Array`).
 */
const RESERVED_NAMES = new Set([
  "Array",
  "ArrayBuffer",
  "ArrayLike",
  "Awaited",
  "BigInt",
  "Boolean",
  "Capitalize",
  "ConstructorParameters",
  "DataView",
  "Date",
  "Error",
  "Exclude",
  "Extract",
  "Function",
  "InstanceType",
  "Iterable",
  "Iterator",
  "JSON",
  "Lowercase",
  "Map",
  "Math",
  "NoInfer",
  "NonNullable",
  "Number",
  "Object",
  "Omit",
  "Parameters",
  "Partial",
  "Pick",
  "Promise",
  "PromiseLike",
  "Readonly",
  "ReadonlyArray",
  "Record",
  "RegExp",
  "Required",
  "ReturnType",
  "Set",
  "String",
  "Symbol",
  "ThisType",
  "Uncapitalize",
  "Uppercase",
  "WeakMap",
  "WeakSet",
]);

/** An empty object: any keys, nothing known about their values. */
const EMPTY_OBJECT = "{ [key: string]: unknown }";

/** A property key as written in a type: bare when it can be, quoted if not. */
export function propertyKey(key: string): string {
  return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

export type JsonToTsResult =
  | { ok: true; output: string; declarations: number }
  | { ok: false; error: string };

/** Types for a parsed JSON value. */
export function jsonToTypeScript(
  value: unknown,
  options: JsonToTsOptions,
): JsonToTsResult {
  const rootName = pascalCase(options.rootName.trim() || "Root");
  if (RESERVED_NAMES.has(rootName)) {
    return {
      ok: false,
      error: `${rootName} is a built-in TypeScript type; choose another root name.`,
    };
  }
  const root = emptyUnion();
  try {
    addValue(root, value, rootName, 0);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const declarations: { name: string; body: string }[] = [];
  /** Declaration name by shape: its lines sorted, so key order is ignored. */
  const shapeNames = new Map<string, string>();
  // The root's name is taken before anything nested is named.
  const usedNames = new Set<string>([rootName]);
  /** The next suffix worth trying per base name, so collisions stay linear. */
  const nextSuffix = new Map<string, number>();

  function uniqueName(hint: string): string {
    const base = pascalCase(hint);
    let name = base;
    if (usedNames.has(name) || RESERVED_NAMES.has(name)) {
      let n = nextSuffix.get(base) ?? 2;
      while (usedNames.has(`${base}${n}`)) n++;
      nextSuffix.set(base, n + 1);
      name = `${base}${n}`;
    }
    usedNames.add(name);
    return name;
  }

  function objectBody(shape: ObjectShape, indent: string): string {
    if (shape.fields.size === 0) return "";
    const lines = [...shape.fields].map(([key, field]) => {
      const optional = field.count < shape.count ? "?" : "";
      return `${indent}  ${propertyKey(key)}${optional}: ${render(field.union, indent)};`;
    });
    return lines.join("\n");
  }

  function nameObject(shape: ObjectShape, preferred?: string): string {
    if (shape.fields.size === 0) return EMPTY_OBJECT;
    // Render the body first so nested types are declared before this one's
    // name is reused. Shapes match whatever order their keys came in; the
    // declaration keeps the order of the first one seen.
    const body = objectBody(shape, "");
    const signature = body.split("\n").sort().join("\n");
    const existing = shapeNames.get(signature);
    if (existing) return existing;
    const name = preferred ?? uniqueName(shape.hint);
    shapeNames.set(signature, name);
    declarations.push({ name, body });
    return name;
  }

  function render(union: Union, indent: string): string {
    const members: string[] = [];
    if (union.object) members.push(nameObject(union.object));
    if (union.array) {
      const element = render(union.array, indent);
      members.push(
        element === "never"
          ? "unknown[]"
          : /[|&]/.test(element)
            ? `(${element})[]`
            : `${element}[]`,
      );
    }
    for (const primitive of ["string", "number", "boolean"] as const) {
      if (union.primitives.has(primitive)) members.push(primitive);
    }
    if (union.primitives.has("null")) members.push("null");
    return members.length > 0 ? members.join(" | ") : "never";
  }

  const exported = options.exported ? "export " : "";
  let rootType: string;
  if (root.object && !root.array && root.primitives.size === 0) {
    rootType = nameObject(root.object, rootName);
  } else {
    rootType = render(root, "");
  }

  const blocks = declarations.map(({ name, body }) => {
    const content = body ? `{\n${body}\n}` : "{}";
    return options.declaration === "interface"
      ? `${exported}interface ${name} ${content}`
      : `${exported}type ${name} = ${content};`;
  });
  // The root is an alias when it is not itself a named object.
  if (!declarations.some((declaration) => declaration.name === rootType)) {
    blocks.push(`${exported}type ${rootName} = ${rootType};`);
  }
  // Declarations are collected innermost first; list the root first.
  const ordered = [...blocks].reverse();
  return {
    ok: true,
    output: `${ordered.join("\n\n")}\n`,
    declarations: ordered.length,
  };
}
