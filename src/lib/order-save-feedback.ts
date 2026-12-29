import { ApiHttpError, apiErrorMessage } from "./api";

export function orderSaveFeedback(error: unknown) {
  if (error instanceof ApiHttpError &&
      error.status >= 400 && error.status < 500 &&
      error.message.includes('"code":"ORDER_SAVE_REJECTED"')) {
    return {
      confirmedRejected: true,
      message: apiErrorMessage(error, "The order wasn’t saved. Check the details and try again."),
    };
  }
  return {
    confirmedRejected: false,
    message: "The save hasn’t been confirmed. Reconnect and retry here. We’ll check the same save automatically without creating a duplicate.",
  };
}

export function shouldRetryOrderSave(failureCount: number, error: unknown): boolean {
  return failureCount === 0 && (!(error instanceof ApiHttpError) || error.status >= 500 || error.status === 408);
}
