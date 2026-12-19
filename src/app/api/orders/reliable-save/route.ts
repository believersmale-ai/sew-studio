import { saveStudioOrder } from "@/lib/save-studio-order";

// A distinct URL prevents a rolling deployment from replaying a request against
// an older handler that does not recognize the request identifier.
export async function POST(req: Request) {
  return saveStudioOrder(req, true);
}
