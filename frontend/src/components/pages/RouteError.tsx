import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { Button, Heading, Text } from "@/components/atoms";

export default function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText || "Page could not be loaded"}`
    : error instanceof Error
      ? error.message
      : "This page could not be displayed.";
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8" role="alert">
      <Heading level={2}>Page unavailable</Heading>
      <Text>{message}</Text>
      <Button onClick={() => window.location.reload()}>Reload page</Button>
    </main>
  );
}
