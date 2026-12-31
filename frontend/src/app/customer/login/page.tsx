import AuthScreen from "@/components/auth-screen";

export const instant = false;

export default async function CustomerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const params = await searchParams;
  const sessionExpired = params.reason === "session-expired";
  return <AuthScreen audience="customer" mode="login" sessionExpired={sessionExpired} />;
}
