export const metadata = { title: "Dashboard" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="wrap" style={{ paddingTop: 36 }}>{children}</div>;
}
