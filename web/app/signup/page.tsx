import { AuthForm } from "@/components/AuthForm";
export const metadata = { title: "Create an account" };
export default function Page() {
  return (
    <div style={{ paddingTop: 48 }}>
      <AuthForm mode="signup" />
    </div>
  );
}
