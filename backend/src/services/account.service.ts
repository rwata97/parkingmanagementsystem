import { deleteResidentAccount, upsertResidentVehicle } from "../models/account.model.js";

export class AccountServiceError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = "AccountServiceError";
  }
}

export function createAccountService() {
  return {
    async deleteResident(userId: string) {
      const result = await deleteResidentAccount(userId);
      if (result === "not-found") throw new AccountServiceError("Account not found.", 404);
      if (result === "forbidden") throw new AccountServiceError("Only an active resident account can be deleted.", 403);
    },
    saveVehicle(userId: string, vehicle: { type: "car" | "motorcycle" | "bicycle"; plate: string }) {
      return upsertResidentVehicle(userId, vehicle);
    },
  };
}
