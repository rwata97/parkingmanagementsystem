import { createContext } from "react";
import type { AuthResponse, User, VehicleDetails } from "@/hooks/useAuthQuery";

export type RegisterVars = {
  name: string;
  email: string;
  password: string;
  vehicle?: VehicleDetails;
};

export type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (vars: { email: string; password: string }) => Promise<AuthResponse>;
  register: (vars: RegisterVars) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  deleteAccount: (currentPassword: string) => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
