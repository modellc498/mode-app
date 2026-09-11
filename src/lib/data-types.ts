export type Constraint =
  | { type: "where"; field: string; op: "==" | "in" | "!=" | "array-contains"; value: unknown }
  | { type: "orderBy"; field: string; dir?: "asc" | "desc" }
  | { type: "limit"; n: number };

export type Doc = Record<string, unknown> & { id: string };
export type Unsub = () => void;

export type DataLayer = {
  mode: "firebase" | "demo";
  subscribeCollection: (
    collectionPath: string,
    cb: (docs: Doc[]) => void,
    constraints?: Constraint[],
  ) => Unsub;
  subscribeDoc: (docPath: string, cb: (doc: Doc | null) => void) => Unsub;
  setDoc: (docPath: string, data: Record<string, unknown>, merge?: boolean) => Promise<void>;
  addDoc: (collectionPath: string, data: Record<string, unknown>) => Promise<string>;
  updateDoc: (docPath: string, data: Record<string, unknown>) => Promise<void>;
  deleteDoc: (docPath: string) => Promise<void>;
};
