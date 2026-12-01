export function isAdminAccount(
  account: { providerId: string; accountId: string },
  adminId: string | undefined,
) {
  return (
    !!adminId &&
    /^[1-9]\d{0,19}$/.test(adminId) &&
    account.providerId === "github" &&
    account.accountId === adminId
  );
}

export function isAdminProfile(
  providerId: string | undefined,
  profile: unknown,
  adminId: string | undefined,
) {
  const id =
    typeof profile === "object" && profile !== null && "id" in profile
      ? profile.id
      : undefined;
  return (
    (typeof id === "string" || typeof id === "number") &&
    isAdminAccount(
      { providerId: providerId ?? "", accountId: String(id) },
      adminId,
    )
  );
}
