// biome-ignore lint/style/useImportType: type.errors value is referenced in types
import { type } from "arktype";

export type HtmlInputType =
  | "text"
  | "email"
  | "password"
  | "number"
  | "checkbox"
  | "textarea"
  | "date"
  | "datetime-local"
  | "hidden"
  | "select-one"
  | "select-multiple";

export type ArkError = InstanceType<typeof type.errors>;

export type FormFieldMeta<DomainValue, FormValue> = {
  readonly inputType: HtmlInputType;
  readonly label?: string;
  readonly description?: string;
  readonly placeholder?: string;
  readonly empty: FormValue;
  readonly toForm: (value: DomainValue | undefined) => FormValue;
};

// Wire into ArkType's meta system so `Type.meta` and `configure` see this.
declare global {
  // biome-ignore lint/style/useConsistentTypeDefinitions: global augmentation requires interface merging
  interface ArkEnv {
    meta(): {
      // The generic parameters are widened here. Concrete Types get
      // precise FormFieldMeta<Domain, Form> via makeFormLeaf.
      form?: FormFieldMeta<unknown, unknown>;
    };
  }
}

export type ArkType<Domain> = {
  (value: unknown): Domain | ArkError;
  readonly infer: Domain;
  configure(options: unknown): ArkType<Domain>;
};

// A leaf is an ArkType validator plus strongly typed form metadata.
export type FormLeaf<DomainValue, FormValue> = ArkType<DomainValue> & {
  readonly formMeta: FormFieldMeta<DomainValue, FormValue>;
};

// biome-ignore lint/style/useConsistentTypeDefinitions: prefer interface for structural node declarations
export interface ObjectNode<Shape extends Record<string, FormNode>> {
  readonly kind: "object";
  readonly shape: Shape;
}

// biome-ignore lint/style/useConsistentTypeDefinitions: prefer interface for structural node declarations
export interface ArrayNode<Item extends FormNode> {
  readonly kind: "array";
  readonly item: Item;
}

export type FormNode =
  | FormLeaf<unknown, unknown>
  | ObjectNode<Record<string, FormNode>>
  | ArrayNode<FormNode>;

// Type-level projections with a small, finite recursion budget to avoid
// TypeScript's "excessively deep" instantiation errors.
type DepthLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

type PrevDepth<D extends DepthLevel> = {
  0: 0;
  1: 0;
  2: 1;
  3: 2;
  4: 3;
  5: 4;
  6: 5;
}[D];

type MaxDepth = 6;

export type DomainOfNode<
  N extends FormNode,
  Depth extends DepthLevel = MaxDepth,
> = Depth extends 0
  ? unknown
  : N extends { formMeta: FormFieldMeta<infer DomainValue, unknown> }
    ? DomainValue
    : N extends ObjectNode<infer Shape>
      ? { [K in keyof Shape]: DomainOfNode<Shape[K], PrevDepth<Depth>> }
      : N extends ArrayNode<infer Item>
        ? DomainOfNode<Item, PrevDepth<Depth>>[]
        : unknown;

export type FormOfNode<
  N extends FormNode,
  Depth extends DepthLevel = MaxDepth,
> = Depth extends 0
  ? unknown
  : N extends { formMeta: FormFieldMeta<unknown, infer FormValue> }
    ? FormValue
    : N extends ObjectNode<infer Shape>
      ? { [K in keyof Shape]: FormOfNode<Shape[K], PrevDepth<Depth>> }
      : N extends ArrayNode<infer Item>
        ? FormOfNode<Item, PrevDepth<Depth>>[]
        : unknown;

export type ElementOfDomain<N extends FormNode> =
  DomainOfNode<N> extends readonly (infer Element)[] ? Element : never;

export type ElementOfForm<N extends FormNode> =
  FormOfNode<N> extends readonly (infer Element)[] ? Element : never;

// Deep diff type. Arrays are treated as "replace or unchanged" by default.
export type DeepDiff<T> = T extends readonly (infer _Item)[]
  ? T | undefined
  : T extends object
    ? { [K in keyof T]?: DeepDiff<T[K]> } | undefined
    : T | undefined;

export type FormSchema<N extends FormNode> = {
  readonly node: N;
  readonly emptyForm: FormOfNode<N>;
  initFromDomain(domain: DomainOfNode<N> | undefined): FormOfNode<N>;
  parse(formValue: FormOfNode<N>): DomainOfNode<N> | ArkError;
  diff(prev: DomainOfNode<N>, next: DomainOfNode<N>): DeepDiff<DomainOfNode<N>>;
  get(path: string): FormNode | undefined;
};

// Convenience aliases from a schema
export type FormDomain<S extends FormSchema<FormNode>> = S extends FormSchema<
  infer N
>
  ? DomainOfNode<N>
  : never;

export type FormValues<S extends FormSchema<FormNode>> = S extends FormSchema<
  infer N
>
  ? FormOfNode<N>
  : never;

export type FormPatch<S extends FormSchema<FormNode>> = DeepDiff<FormDomain<S>>;

export type DomainElementOf<N extends FormNode> =
  DomainOfNode<N> extends readonly (infer Element)[] ? Element : never;

export type TextFieldOptions = {
  readonly label?: string;
  readonly description?: string;
  readonly placeholder?: string;
};

export type EmailFieldOptions = {
  readonly label?: string;
  readonly description?: string;
  readonly placeholder?: string;
};

export type NumberFieldOptions = {
  readonly label?: string;
  readonly description?: string;
  readonly placeholder?: string;
};

export type CheckboxFieldOptions = {
  readonly label?: string;
  readonly description?: string;
};
