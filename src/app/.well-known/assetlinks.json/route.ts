export const dynamic = "force-dynamic";

const RELEASE_PACKAGE = "com.sewsiness.replica";
const testingCertificate = "3A:AB:E5:F8:DF:E2:97:B7:D8:50:F6:AE:E5:8B:B0:05:98:9A:83:FE:04:7F:84:EC:CC:EF:8F:C3:7E:81:C6:71";
const fingerprintPattern = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function GET() {
  // This route is disabled until a release maintainer configures the certificate
  // fingerprint of the customer-distributed APK (not the upload or testing key).
  const configured = process.env.SEWSINESS_ANDROID_RELEASE_CERT_SHA256?.trim();
  const fingerprints = configured?.split(",").map((entry) => entry.trim().toUpperCase()) ?? [];
  if (!fingerprints.length || fingerprints.length > 4 || fingerprints.some((entry) => (!fingerprintPattern.test(entry) || entry === testingCertificate))) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json([{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: RELEASE_PACKAGE,
      sha256_cert_fingerprints: [...new Set(fingerprints)],
    },
  }], { headers: { "Cache-Control": "public, max-age=300" } });
}
