"use client";
import { CleanLoading, CleanError, CleanScreen } from "./WorkspaceUI";
export function RouteLoading(){return <CleanScreen><CleanLoading label="Loading page…"/></CleanScreen>}
export function RouteError({reset}:{error:Error & {digest?:string};reset:()=>void}){return <CleanScreen><CleanError title="Could not open this page" retry={reset}/></CleanScreen>}
