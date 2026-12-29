import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {BusinessPortal} from "./BusinessPortal";
import "./business.css";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sewsiness | Business management",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){if(process.env.SEW_BUSINESS_PORTAL_ENABLED!=="1")notFound();return <BusinessPortal/>;}
