import type { EdgeType, GraphNode } from "./types.js";

// SPEC.md §4.2/§4.4 (milestone 9): classifies a recognized ORM query call
// (`prisma.user.create`, `Model.findOneAndDelete`, `userRepository.save`, ...) as
// reads/writes/deletes against a known model node, via a static per-ORM method-name
// lookup table — not general SQL/data-flow analysis. Only direct ORM method calls on a
// recognized model reference are classified (SPEC.md §4.4's stated limitation); no
// cross-model relation/cascade traversal.

const READS = new Set([
  // Prisma
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  // TypeORM
  "find",
  "findOne",
  "findOneBy",
  "findBy",
  "findAndCount",
  // Mongoose
  "findById",
  // Sequelize
  "findAll",
  "findByPk",
]);

const WRITES = new Set([
  // Prisma
  "create",
  "createMany",
  "upsert",
  "update",
  "updateMany",
  // TypeORM
  "save",
  "insert",
  "merge",
  // Mongoose
  "insertMany",
  "findByIdAndUpdate",
  "findOneAndUpdate",
  // Sequelize
  "bulkCreate",
]);

const DELETES = new Set([
  // Prisma
  "delete",
  "deleteMany",
  // TypeORM
  "remove",
  "softRemove",
  // Mongoose
  "findByIdAndDelete",
  "findOneAndDelete",
  "findOneAndRemove",
  // Sequelize
  "destroy",
]);

// A member-chain call site extracted by the language parser, e.g.
// `prisma.user.create(...)` -> { receiverChain: ["prisma", "user"], method: "create" }.
export interface RawOrmCall {
  fromId: string; // the function/method node this call site was found inside
  receiverChain: string[];
  method: string;
}

export function classifyOrmMethod(method: string): Extract<EdgeType, "reads" | "writes" | "deletes"> | undefined {
  if (READS.has(method)) return "reads";
  if (WRITES.has(method)) return "writes";
  if (DELETES.has(method)) return "deletes";
  return undefined;
}

export interface OrmEdge {
  from: string;
  to: string;
  type: Extract<EdgeType, "reads" | "writes" | "deletes">;
}

// Matches a call's receiver chain against known model nodes two ways: the last
// receiver segment equal to the model name case-insensitively (`prisma.user.create` ->
// model "User"), or equal to the model's `tableName` when set (`db.users.find` ->
// `@@map("users")`). Prisma's generated client lowercases the model name for its
// per-model accessor, hence the case-insensitive match rather than an exact one.
export function classifyOrmCalls(rawCalls: RawOrmCall[], modelNodes: GraphNode[]): OrmEdge[] {
  const modelsByLowerName = new Map<string, GraphNode>();
  for (const model of modelNodes) {
    modelsByLowerName.set(model.name.toLowerCase(), model);
    if (model.tableName) modelsByLowerName.set(model.tableName.toLowerCase(), model);
  }

  const edges: OrmEdge[] = [];
  for (const call of rawCalls) {
    const operation = classifyOrmMethod(call.method);
    if (!operation) continue;

    const receiver = call.receiverChain.at(-1);
    if (!receiver) continue;
    const model = modelsByLowerName.get(receiver.toLowerCase());
    if (!model) continue;

    edges.push({ from: call.fromId, to: model.id, type: operation });
  }
  return edges;
}
