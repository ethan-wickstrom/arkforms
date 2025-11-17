import { type } from "arktype";
import type {
  ArkError,
  ArkType,
  ArrayNode,
  CheckboxFieldOptions,
  DeepDiff,
  DomainElementOf,
  DomainOfNode,
  ElementOfDomain,
  ElementOfForm,
  EmailFieldOptions,
  FormFieldMeta,
  FormLeaf,
  FormNode,
  FormOfNode,
  FormSchema,
  NumberFieldOptions,
  ObjectNode,
  TextFieldOptions,
} from "./types";

// -----------------------------------------------------------------------------
// Node constructors
// -----------------------------------------------------------------------------

export function group<Shape extends Record<string, FormNode>>(
  shape: Shape
): ObjectNode<Shape> {
  return { kind: "object", shape };
}

export function arrayOf<Item extends FormNode>(item: Item): ArrayNode<Item> {
  return { kind: "array", item };
}

// -----------------------------------------------------------------------------
// Leaf constructors (HTML-like semantics)
// -----------------------------------------------------------------------------

// Helper that attaches form metadata to an ArkType validator.
// Invariant: `base.infer` is the DomainValue; `meta` is consistent with it.
function makeFormLeaf<DomainValue, FormValue>(
  base: ArkType<DomainValue>,
  meta: FormFieldMeta<DomainValue, FormValue>
): FormLeaf<DomainValue, FormValue> {
  const configured = base.configure({
    form: meta as FormFieldMeta<unknown, unknown>,
  }) as ArkType<DomainValue>;
  const leaf = configured as FormLeaf<DomainValue, FormValue>;

  // Attach a non-enumerable, read-only view of the metadata.
  if (!Object.hasOwn(leaf, "formMeta")) {
    Object.defineProperty(leaf, "formMeta", {
      value: meta,
      writable: false,
      enumerable: false,
      configurable: false,
    });
  }

  return leaf;
}

// ----- textNonEmpty: string, rejects empty string -----

export function textNonEmpty(
  options?: TextFieldOptions
): FormLeaf<string, string> {
  const base = type("string > 0"); // non-empty string

  const meta: FormFieldMeta<string, string> = {
    inputType: "text",
    label: options?.label,
    description: options?.description,
    placeholder: options?.placeholder,
    empty: "",
    toForm: (value) => (value === undefined ? "" : value),
  };

  return makeFormLeaf(base as ArkType<string>, meta);
}

// ----- emailField: string | undefined, "" -> undefined -----

export function emailField(
  options?: EmailFieldOptions
): FormLeaf<string | undefined, string> {
  const base = type("string")
    .pipe((text) => text.trim())
    .pipe.try((trimmed) => {
      if (trimmed === "") {
        return;
      }
      return trimmed;
    })
    .to("string.email | undefined");

  type Domain = typeof base.infer; // string | undefined

  const meta: FormFieldMeta<Domain, string> = {
    inputType: "email",
    label: options?.label,
    description: options?.description,
    placeholder: options?.placeholder,
    empty: "",
    toForm: (value) => (value === undefined ? "" : value),
  };

  return makeFormLeaf(base as ArkType<Domain>, meta);
}

// ----- numberField: number | undefined, "" -> undefined -----

export function numberField(
  options?: NumberFieldOptions
): FormLeaf<number | undefined, string> {
  const base = type("string")
    .pipe((text) => text.trim())
    .pipe.try((trimmed) => {
      if (trimmed === "") {
        return;
      }
      const numeric = Number(trimmed);
      if (Number.isNaN(numeric)) {
        throw new Error("Not a number");
      }
      return numeric;
    })
    .to("number | undefined");

  type Domain = typeof base.infer; // number | undefined

  const meta: FormFieldMeta<Domain, string> = {
    inputType: "number",
    label: options?.label,
    description: options?.description,
    placeholder: options?.placeholder,
    empty: "",
    toForm: (value) => (value === undefined ? "" : String(value)),
  };

  return makeFormLeaf(base as ArkType<Domain>, meta);
}

// ----- checkboxField: boolean -----

export function checkboxField(
  options?: CheckboxFieldOptions
): FormLeaf<boolean, boolean> {
  const base = type("boolean");

  const meta: FormFieldMeta<boolean, boolean> = {
    inputType: "checkbox",
    label: options?.label,
    description: options?.description,
    empty: false,
    toForm: (value) => (value === undefined ? false : value),
  };

  return makeFormLeaf(base as ArkType<boolean>, meta);
}

// -----------------------------------------------------------------------------
// Internal helpers: type guards
// -----------------------------------------------------------------------------

function isObjectNode(
  node: FormNode
): node is ObjectNode<Record<string, FormNode>> {
  return (node as ObjectNode<Record<string, FormNode>>).kind === "object";
}

function isArrayNode(node: FormNode): node is ArrayNode<FormNode> {
  return (node as ArrayNode<FormNode>).kind === "array";
}

function isLeafNode(node: FormNode): node is FormLeaf<unknown, unknown> {
  return !("kind" in node);
}

// -----------------------------------------------------------------------------
// Schema construction & operations
// -----------------------------------------------------------------------------

function buildEmpty<N extends FormNode>(node: N): FormOfNode<N> {
  if (isLeafNode(node)) {
    return node.formMeta.empty as FormOfNode<N>;
  }

  if (isArrayNode(node)) {
    // For arrays, the empty form is an empty array.
    return [] as FormOfNode<N>;
  }

  // Object node
  const shape = node.shape;
  type Shape = typeof shape;
  type ShapeKey = Extract<keyof Shape, string | number>;
  const result = {} as { [K in keyof Shape]: FormOfNode<Shape[K]> };

  for (const key of Object.keys(shape) as ShapeKey[]) {
    const child = shape[key];
    if (child === undefined) {
      continue;
    }
    result[key] = buildEmpty(child) as FormOfNode<Shape[typeof key]>;
  }

  return result as FormOfNode<N>;
}

function initFromDomain<N extends FormNode>(
  node: N,
  domain: DomainOfNode<N> | undefined
): FormOfNode<N> {
  if (isLeafNode(node)) {
    return node.formMeta.toForm(domain) as FormOfNode<N>;
  }

  if (isArrayNode(node)) {
    const sourceArray = (domain ??
      ([] as DomainOfNode<N>)) as ElementOfDomain<N>[];
    const resultArray: ElementOfForm<N>[] = [];

    for (const itemDomain of sourceArray) {
      const itemForm = initFromDomain(
        node.item,
        itemDomain as DomainOfNode<typeof node.item>
      );
      resultArray.push(itemForm as ElementOfForm<N>);
    }

    return resultArray as FormOfNode<N>;
  }

  // Object node
  const shape = node.shape;
  type Shape = typeof shape;
  type ShapeKey = Extract<keyof Shape, string | number>;
  const source = (domain ?? ({} as DomainOfNode<N>)) as {
    [K in keyof Shape]?: DomainOfNode<Shape[K]>;
  };

  const result = {} as { [K in keyof Shape]: FormOfNode<Shape[K]> };

  for (const key of Object.keys(shape) as ShapeKey[]) {
    const child = shape[key];
    if (child === undefined) {
      continue;
    }
    const childDomain = source[key] as DomainOfNode<typeof child> | undefined;
    const childForm = initFromDomain(child, childDomain);
    result[key] = childForm as FormOfNode<typeof child>;
  }

  return result as FormOfNode<N>;
}

function parseArrayNode<Item extends FormNode>(
  node: ArrayNode<Item>,
  value: FormOfNode<ArrayNode<Item>>
): DomainOfNode<ArrayNode<Item>> | ArkError {
  const src = value as ElementOfForm<ArrayNode<Item>>[];
  const out: DomainElementOf<ArrayNode<Item>>[] = [];

  for (const elementForm of src) {
    const parsed = parseNode(
      node.item,
      elementForm as FormOfNode<typeof node.item>
    );
    if (parsed instanceof type.errors) {
      return parsed;
    }
    out.push(parsed as DomainElementOf<ArrayNode<Item>>);
  }

  return out as DomainOfNode<ArrayNode<Item>>;
}

function parseObjectNode<Shape extends Record<string, FormNode>>(
  node: ObjectNode<Shape>,
  value: FormOfNode<ObjectNode<Shape>>
): DomainOfNode<ObjectNode<Shape>> | ArkError {
  const inObject = value as { [K in keyof Shape]: FormOfNode<Shape[K]> };
  const result = {} as { [K in keyof Shape]: DomainOfNode<Shape[K]> };
  type ShapeKey = Extract<keyof Shape, string | number>;

  for (const key of Object.keys(node.shape) as ShapeKey[]) {
    const childNode = node.shape[key];
    if (childNode === undefined) {
      continue;
    }
    const childForm = inObject[key] as FormOfNode<typeof childNode>;
    const parsedChild = parseNode(childNode, childForm);
    if (parsedChild instanceof type.errors) {
      return parsedChild;
    }
    result[key] = parsedChild as DomainOfNode<typeof childNode>;
  }

  return result as DomainOfNode<ObjectNode<Shape>>;
}

function parseNode<N extends FormNode>(
  node: N,
  value: FormOfNode<N>
): DomainOfNode<N> | ArkError {
  if (isLeafNode(node)) {
    const result = node(value);
    if (result instanceof type.errors) {
      return result;
    }
    return result as DomainOfNode<N>;
  }

  if (isArrayNode(node)) {
    return parseArrayNode(
      node,
      value as FormOfNode<ArrayNode<FormNode>>
    ) as DomainOfNode<N>;
  }

  return parseObjectNode(
    node as ObjectNode<Record<string, FormNode>>,
    value as FormOfNode<ObjectNode<Record<string, FormNode>>>
  ) as DomainOfNode<N>;
}

function diffValues<T>(prev: T, next: T): DeepDiff<T> {
  if (Object.is(prev, next)) {
    return undefined as DeepDiff<T>;
  }

  // Array: treat any change as "replace".
  if (Array.isArray(prev) && Array.isArray(next)) {
    return next as DeepDiff<T>;
  }

  // Object (non-null)
  if (
    prev !== null &&
    next !== null &&
    typeof prev === "object" &&
    typeof next === "object"
  ) {
    const result: Record<string, unknown> = {};
    const prevRecord = prev as Record<string, unknown>;
    const nextRecord = next as Record<string, unknown>;
    const keys = new Set([
      ...Object.keys(prevRecord),
      ...Object.keys(nextRecord),
    ]);

    for (const key of keys) {
      const prevValue = prevRecord[key];
      const nextValue = nextRecord[key];
      const childDiff = diffValues(prevValue, nextValue);
      if (childDiff !== undefined) {
        result[key] = childDiff;
      }
    }

    if (Object.keys(result).length === 0) {
      return undefined as DeepDiff<T>;
    }

    return result as DeepDiff<T>;
  }

  // Primitive or structural change: take next as the diff.
  return next as DeepDiff<T>;
}

function getNodeByPath(root: FormNode, path: string): FormNode | undefined {
  if (path === "") {
    return root;
  }

  const segments = path.split(".");
  let node: FormNode | undefined = root;

  for (const segment of segments) {
    if (!node) {
      return;
    }

    if (isArrayNode(node)) {
      const index = Number(segment);
      if (!Number.isInteger(index)) {
        return;
      }
      node = node.item;
      continue;
    }

    if (isObjectNode(node)) {
      const shape: Record<string, FormNode> = node.shape;
      if (!(segment in shape)) {
        return;
      }
      node = shape[segment];
      continue;
    }

    // Leaf node: cannot traverse further.
    return;
  }

  return node;
}

// Public factory
export function createFormSchema<N extends FormNode>(root: N): FormSchema<N> {
  const empty = buildEmpty(root);

  return {
    node: root,
    emptyForm: empty,
    initFromDomain: (domain) => initFromDomain(root, domain),
    parse: (value) => parseNode(root, value),
    diff: (prev, next) => diffValues(prev, next),
    get: (path) => getNodeByPath(root, path),
  };
}

// -----------------------------------------------------------------------------
// Example (usage sketch)
//
// const locationNode = group({
//   id: textNonEmpty({ label: "Location id" }),
//   address: group({
//     firstLine: textNonEmpty({ label: "Address line 1" }),
//     secondLine: textNonEmpty({ label: "Address line 2" }),
//   }),
//   isPrimary: checkboxField({ label: "Primary location" }),
// })
//
// const userNode = group({
//   id: textNonEmpty({ label: "User id" }),
//   name: textNonEmpty({ label: "Name" }),
//   email: emailField({ label: "Email" }),
//   age: numberField({ label: "Age" }),
//   locations: arrayOf(locationNode),
// })
//
// const userForm = createFormSchema(userNode)
//
// type UserDomain = FormDomain<typeof userForm>
// type UserFormValue = FormValues<typeof userForm>
// type UserPatch = FormPatch<typeof userForm>
//
// const empty = userForm.emptyForm
// const initial = userForm.initFromDomain(undefined)
// const parsed = userForm.parse(empty)
// const node = userForm.get("locations.0.address.firstLine")
// -----------------------------------------------------------------------------
