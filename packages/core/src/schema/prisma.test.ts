import { describe, expect, it } from "vitest";
import { parsePrismaSchema } from "./prisma.js";

describe("parsePrismaSchema", () => {
  it("extracts a model block into a kind: model node with its fields", () => {
    const source = `
model User {
  id           String  @id @default(cuid())
  email        String  @unique
  passwordHash String
  posts        Post[]
}
`;
    const nodes = parsePrismaSchema("prisma/schema.prisma", source);

    expect(nodes).toHaveLength(1);
    const [user] = nodes;
    expect(user.id).toBe("prisma/schema.prisma#User");
    expect(user.kind).toBe("model");
    expect(user.name).toBe("User");
    expect(user.filePath).toBe("prisma/schema.prisma");
    expect(user.calls).toEqual([]);
    expect(user.calledBy).toEqual([]);
    expect(user.fields).toEqual([
      { name: "id", type: "String" },
      { name: "email", type: "String" },
      { name: "passwordHash", type: "String" },
      { name: "posts", type: "Post" },
    ]);
  });

  it("extracts multiple model blocks", () => {
    const source = `
model User {
  id String @id
}

model Post {
  id String @id
  author User @relation(fields: [authorId], references: [id])
}
`;
    const nodes = parsePrismaSchema("prisma/schema.prisma", source);
    expect(nodes.map((n) => n.name)).toEqual(["User", "Post"]);
  });

  it("reads tableName from @@map when present, omits it otherwise", () => {
    const source = `
model User {
  id String @id

  @@map("users")
}

model Post {
  id String @id
}
`;
    const [user, post] = parsePrismaSchema("prisma/schema.prisma", source);
    expect(user.tableName).toBe("users");
    expect(post.tableName).toBeUndefined();
  });

  it("produces a stable sourceHash for identical model text", () => {
    const source = `model User {\n  id String @id\n}\n`;
    const [a] = parsePrismaSchema("a.prisma", source);
    const [b] = parsePrismaSchema("b.prisma", source);
    expect(a.sourceHash).toBe(b.sourceHash);
  });

  it("ignores comment lines and @@ block attributes when parsing fields", () => {
    const source = `
model User {
  // a comment
  id String @id
  @@index([id])
}
`;
    const [user] = parsePrismaSchema("prisma/schema.prisma", source);
    expect(user.fields).toEqual([{ name: "id", type: "String" }]);
  });
});
