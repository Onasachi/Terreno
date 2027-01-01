import { AuthForm } from "@/components/AuthForm";
export const metadata = { title: "Sign in" };
export default function Page() {
  return (
    <div style={{ paddingTop: 48 }}>
      <AuthForm mode="login" />
    </div>
  );
}
