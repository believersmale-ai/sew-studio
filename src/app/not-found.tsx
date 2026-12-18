import Link from "next/link";
import { RecoveryScreen, recoveryPrimary, recoverySecondary } from "@/components/atelier/clean/RecoveryScreen";

export default function NotFound() {
  return (
    <RecoveryScreen
      title="Page not found"
      description="This page may have moved, or the link may be out of date."
      actions={<>
        <Link href="/" className={recoveryPrimary}>Go to homepage</Link>
        <Link href="/academy" className={recoverySecondary}>Browse Academy</Link>
      </>}
    />
  );
}
