import { Button } from "./Button";
import { Text } from "./Text";

export function RequestError({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
      <Text>{error.message || "The request could not be completed."}</Text>
      {retry && <Button className="mt-3" variant="secondary" onClick={retry}>Try again</Button>}
    </div>
  );
}
