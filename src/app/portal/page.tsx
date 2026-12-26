import { Suspense } from "react";
import { PortalClient } from "./PortalClient";

export const dynamic = "force-dynamic";
export const metadata = {robots:{index:false,follow:false}};

export default function PortalPage() {
  return (
    <Suspense fallback={null}>
      <PortalClient />
    </Suspense>
  );
}
