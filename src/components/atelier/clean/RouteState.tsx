"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { CleanLoading, CleanScreen } from "./WorkspaceUI";
import { RecoveryScreen, recoveryPrimary, recoverySecondary } from "./RecoveryScreen";

export function RouteLoading() {
  return <CleanScreen><CleanLoading label="Loading page…"/></CleanScreen>;
}

export function RouteError({ retry }: { retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <RecoveryScreen
      headingRef={heading}
      title="Could not open this page"
      description="Try opening the page again. If it still won’t load, return to the homepage."
      actions={<>
        <button type="button" onClick={retry} className={recoveryPrimary}>Try again</button>
        <Link href="/" prefetch={false} className={recoverySecondary}>Go to homepage</Link>
      </>}
    />
  );
}
