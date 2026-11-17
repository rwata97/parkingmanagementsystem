import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { account, session, user, vehicle, verification } from "./schema.js";

export type DeleteResidentResult = "deleted" | "not-found" | "forbidden";

/** Tombstone a resident atomically while preserving all domain history. */
export async function deleteResidentAccount(userId: string): Promise<DeleteResidentResult> {
  return db.transaction(async (tx) => {
    const [resident] = await tx
      .select({ id: user.id, email: user.email, role: user.role, deletedAt: user.deletedAt })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");

    if (!resident) return "not-found";
    if (resident.role !== "RESIDENT" || resident.deletedAt) return "forbidden";

    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(account).where(eq(account.userId, userId));
    await tx.delete(vehicle).where(eq(vehicle.userId, userId));
    await tx.delete(verification).where(eq(verification.value, userId));
    await tx
      .update(user)
      .set({
        name: "Deleted resident",
        email: `deleted+${randomUUID()}@deleted.invalid`,
        emailVerified: false,
        image: null,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(user.id, userId), eq(user.role, "RESIDENT")));

    return "deleted";
  });
}

export async function upsertResidentVehicle(
  userId: string,
  details: { type: "car" | "motorcycle" | "bicycle"; plate: string },
) {
  const [record] = await db
    .insert(vehicle)
    .values({ userId, type: details.type, plate: details.plate })
    .onConflictDoUpdate({
      target: vehicle.userId,
      set: { type: details.type, plate: details.plate },
    })
    .returning({ type: vehicle.type, plate: vehicle.plate });
  return record;
}

export async function promoteAccountByEmail(email: string): Promise<"promoted" | "already-admin"> {
  const [record] = await db
    .select({ id: user.id, role: user.role, deletedAt: user.deletedAt })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!record) throw new Error("No account exists for that email.");
  if (record.deletedAt) throw new Error("Deleted accounts cannot be promoted.");
  if (record.role === "ADMIN") return "already-admin";

  const updated = await db
    .update(user)
    .set({ role: "ADMIN", updatedAt: new Date() })
    .where(and(eq(user.id, record.id), isNull(user.deletedAt)))
    .returning({ id: user.id });
  if (!updated.length) throw new Error("The account changed while it was being promoted.");
  return "promoted";
}
