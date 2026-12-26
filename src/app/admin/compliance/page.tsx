import type {Metadata} from "next";
import {ComplianceCentre} from "./ComplianceCentre";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Data protection & compliance",robots:{index:false,follow:false}};
export default function Page(){return <ComplianceCentre/>}
