import PasswordResetScreen from "@/components/password-reset-screen";

export const instant = false;

export default async function CustomerResetPasswordPage({
  params,
}: {
  params: Promise<{ uid: string; token: string }>;
}) {
  const { uid, token } = await params;
  return <PasswordResetScreen mode="confirm" uid={uid} token={token} />;
}
