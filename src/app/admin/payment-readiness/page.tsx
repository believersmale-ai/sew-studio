import type {Metadata} from "next";
import {PaymentReadinessAdmin} from "./PaymentReadinessAdmin";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sewsiness | Payment readiness",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <PaymentReadinessAdmin/>}
