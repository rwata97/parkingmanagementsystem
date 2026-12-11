import type React from "react";
import { Navigate } from "react-router-dom";
import { Routes } from "@/Routes";
import { useAuth } from "./useAuth";

type RequireAuthProps = {
  children: React.ReactNode;
  role?: "ADMIN" | "RESIDENT";
};

export function RequireAuth({ role, children }: RequireAuthProps) {
  const { user, loading } = useAuth();

  if (loading) return <div />;
  if (!user) return <Navigate to={Routes.Login} replace />;
  if (role && user.role !== role) return <Navigate to={Routes.Home} replace />;

  return children;
}
