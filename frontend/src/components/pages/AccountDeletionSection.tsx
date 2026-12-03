import { useState } from "react";
import { Button, Heading, Text } from "@/components/atoms";
import { TextField } from "@/components/molecules";

type Props = { onDelete: (currentPassword: string) => Promise<void> };

export function AccountDeletionSection({ onDelete }: Props) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const [deleting, setDeleting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setDeleteError(undefined);
    setDeleting(true);
    try {
      await onDelete(currentPassword);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Account deletion failed.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-red-200 bg-white p-5">
      <Heading level={3}>Delete account</Heading>
      <Text className="mt-1 text-gray-600">
        This removes your login and vehicle details while preserving raffle history. Enter your password to confirm.
      </Text>
      <form className="mt-4 flex max-w-lg flex-col gap-3" onSubmit={submit}>
        <TextField
          id="deleteAccountPassword"
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        {deleteError && <p role="alert" className="text-sm text-red-600">{deleteError}</p>}
        <Button type="submit" isLoading={deleting} disabled={deleting || !currentPassword}>
          Delete my account
        </Button>
      </form>
    </section>
  );
}
