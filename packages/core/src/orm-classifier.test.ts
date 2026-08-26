import { describe, expect, it } from "vitest";
import { classifyOrmCalls, classifyOrmMethod, type RawOrmCall } from "./orm-classifier.js";
import type { GraphNode } from "./types.js";

function model(name: string, tableName?: string): GraphNode {
  return {
    id: `prisma/schema.prisma#${name}`,
    kind: "model",
    name,
    filePath: "prisma/schema.prisma",
    calls: [],
    calledBy: [],
    sourceHash: "abc",
    ...(tableName ? { tableName } : {}),
  };
}

describe("classifyOrmMethod", () => {
  it("classifies known Prisma method names", () => {
    expect(classifyOrmMethod("findUnique")).toBe("reads");
    expect(classifyOrmMethod("findMany")).toBe("reads");
    expect(classifyOrmMethod("create")).toBe("writes");
    expect(classifyOrmMethod("update")).toBe("writes");
    expect(classifyOrmMethod("delete")).toBe("deletes");
    expect(classifyOrmMethod("deleteMany")).toBe("deletes");
  });

  it("classifies known TypeORM/Mongoose/Sequelize method names", () => {
    expect(classifyOrmMethod("findOneBy")).toBe("reads");
    expect(classifyOrmMethod("save")).toBe("writes");
    expect(classifyOrmMethod("remove")).toBe("deletes");
    expect(classifyOrmMethod("findByIdAndUpdate")).toBe("writes");
    expect(classifyOrmMethod("findOneAndDelete")).toBe("deletes");
    expect(classifyOrmMethod("findAll")).toBe("reads");
    expect(classifyOrmMethod("destroy")).toBe("deletes");
  });

  it("returns undefined for unrecognized method names", () => {
    expect(classifyOrmMethod("doSomethingCustom")).toBeUndefined();
  });
});

describe("classifyOrmCalls", () => {
  const userModel = model("User");

  it("matches a call whose receiver's last segment equals the model name case-insensitively", () => {
    const calls: RawOrmCall[] = [
      { fromId: "src/db/users.ts#findUserByEmail", receiverChain: ["prisma", "user"], method: "findUnique" },
    ];
    const edges = classifyOrmCalls(calls, [userModel]);
    expect(edges).toEqual([
      { from: "src/db/users.ts#findUserByEmail", to: "prisma/schema.prisma#User", type: "reads" },
    ]);
  });

  it("matches via tableName when the receiver doesn't match the model's code-level name", () => {
    const mapped = model("User", "users");
    const calls: RawOrmCall[] = [{ fromId: "src/db/users.ts#f", receiverChain: ["db", "users"], method: "create" }];
    const edges = classifyOrmCalls(calls, [mapped]);
    expect(edges).toEqual([{ from: "src/db/users.ts#f", to: "prisma/schema.prisma#User", type: "writes" }]);
  });

  it("drops calls whose method isn't a recognized ORM method", () => {
    const calls: RawOrmCall[] = [{ fromId: "f", receiverChain: ["prisma", "user"], method: "customQuery" }];
    expect(classifyOrmCalls(calls, [userModel])).toEqual([]);
  });

  it("drops calls whose receiver doesn't match any known model", () => {
    const calls: RawOrmCall[] = [{ fromId: "f", receiverChain: ["prisma", "post"], method: "findMany" }];
    expect(classifyOrmCalls(calls, [userModel])).toEqual([]);
  });

  it("classifies a delete call", () => {
    const calls: RawOrmCall[] = [{ fromId: "f", receiverChain: ["prisma", "user"], method: "delete" }];
    expect(classifyOrmCalls(calls, [userModel])).toEqual([{ from: "f", to: userModel.id, type: "deletes" }]);
  });
});
