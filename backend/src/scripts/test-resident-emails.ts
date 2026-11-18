export function testResidentEmails(baseEmail: string, count: number): string[] {
  const normalized = baseEmail.trim().toLowerCase();
  const [localPart, domain] = normalized.split("@");
  return Array.from({ length: count }, (_, index) => index === 0
    ? normalized
    : `${localPart}+${String(index + 1).padStart(2, "0")}@${domain}`);
}
