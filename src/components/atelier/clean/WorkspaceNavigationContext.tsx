"use client";
import { createContext, useContext, type ComponentType } from "react";
import type { NavigationItem, NavigationSection } from "@/lib/workspace-navigation";

export type NavItem = NavigationItem & { icon: ComponentType<{ className?: string; strokeWidth?: number }> };
export type NavSection = NavigationSection<NavItem>;

/** The same authorized catalog powers the sidebar, mobile menu and studio search. */
export const WorkspaceNavigationContext = createContext<readonly NavSection[]>([]);
export const useWorkspaceNavigation = () => useContext(WorkspaceNavigationContext);
