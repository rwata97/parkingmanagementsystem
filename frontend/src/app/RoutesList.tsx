import { lazy, Suspense } from "react";
import {
  createBrowserRouter,
  type RouteObject,
} from "react-router-dom";
import { Routes } from "../Routes";
import RouteError from "@/components/pages/RouteError";
import { RequireAuth } from "@/components/auth/RequireAuth";

const Login = lazy(() => import("@/components/pages/LoginPage"));
const Resident = lazy(() => import("@/components/pages/ResidentPage"));
const Admin = lazy(() => import("@/components/pages/AdminPage"));
const NotFound = lazy(() => import("@/components/pages/NotFound"));
const Register = lazy(() => import("@/components/pages/Register"));

const routes: RouteObject[] = [
  {
    path: Routes.Login,
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={null}>
        <Login />
      </Suspense>
    ),
  },
  {
    path: Routes.Register,
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={null}>
        <Register />
      </Suspense>
    ),
  },
  {
    path: Routes.Home,
    errorElement: <RouteError />,
    element: (
      <RequireAuth>
        <Suspense fallback={null}>
          <Resident />
        </Suspense>
      </RequireAuth>
    ),
  },
  {
    path: Routes.Admin,
    errorElement: <RouteError />,
    element: (
      <RequireAuth role="ADMIN">
        <Suspense fallback={null}>
          <Admin />
        </Suspense>
      </RequireAuth>
    ),
  },

  {
    path: "*",
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={null}>
        <NotFound />
      </Suspense>
    ),
  },
];

export const router: ReturnType<typeof createBrowserRouter> =
  createBrowserRouter(routes);
