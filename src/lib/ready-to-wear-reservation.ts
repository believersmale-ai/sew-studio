// No automatic job and no expiry of a possible transferred payment.
// Activate only following operational policy approval.
export const ONLINE_RESERVATION_MINUTES = 30;
export function reservationExpiryEnabled() {return process.env.RTW_RESERVATION_EXPIRY_ENABLED === "true";}
export const unstartedExpiryCondition = `o.status='Pending payment'
 and o.payment_status='Unpaid' and o.payment_method='paystack'
 and o.payment_reference is null and o.payment_init_started_at is null
 and o.reservation_released_at is null and o.reservation_expires_at<=now()`;
export function validCheckoutUrl(value: unknown): value is string {
 if(typeof value!=="string")return false;
 try {const url=new URL(value);return url.protocol==="https:"&&url.hostname==="checkout.paystack.com"&&!url.port&&!url.username&&!url.password&&url.pathname!=="/";} catch{return false;}
}
