import EmailVerificationScreen from "@/components/email-verification-screen";

export const instant = false;

export default async function CustomerEmailVerificationPage({
  params,
}: {
  params: Promise<{ uid: string; token: string }>;
}) {
  const { uid, token } = await params;
  return <EmailVerificationScreen mode="confirm" uid={uid} token={token} />;
}
