import type {Metadata} from "next";
import Link from "next/link";
import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {Providers} from "@/components/Providers";
import {AdminQuickLinks} from "../AdminQuickLinks";
import PrivacyRightsReview from "@/components/admin/PrivacyRightsReview";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Privacy rights and retention review",robots:{index:false,follow:false}};
export default async function PrivacyRightsReviewPage(){const a=await getSystemAdminSession();return <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8"><Link href="/admin" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#800020]">Back to System Admin</Link><h1 className="text-2xl font-bold text-[#301522]">Privacy rights and retention</h1>{a&&adminHasArea(a,"compliance")?<><Providers key={a.adminId}><PrivacyRightsReview/></Providers><AdminQuickLinks/></>:<p>Sign in as an authorized privacy reviewer.</p>}</main>;}
