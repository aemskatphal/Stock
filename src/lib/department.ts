// Department (multi-tenant) metadata used across the app.
// Three fixed departments — each has its own isolated data via RLS + org column.
import { createContext, useContext } from "react";

export type Org = "sanstha" | "pharmacy" | "school";

// Display order: School → College → Sanstha
export const ORG_LIST: Org[] = ["school", "pharmacy", "sanstha"];

export const ORG_META: Record<
  Org,
  { name: string; short: string; tagline: string; accent: string; emoji: string }
> = {
  school: {
    name: "Ajitdada English Medium School & Jr. College",
    short: "School",
    tagline: "School stationery management",
    accent: "#2563eb",
    emoji: "🏫",
  },
  pharmacy: {
    name: "Chandrabhaga College of Pharmacy",
    short: "College",
    tagline: "College lab & consumables",
    accent: "#059669",
    emoji: "🎓",
  },
  sanstha: {
    name: "Sadgruru Shri Wamanrao Pai Shikshan Sanstha",
    short: "Sanstha",
    tagline: "Trust office · stationery & supplies",
    accent: "#7c3aed",
    emoji: "🏢",
  },
};

export type DeptCtx = {
  current: Org;
  setCurrent: (o: Org) => void;
  assigned: Org | null;
  assignedList: Org[];
  isAdmin: boolean;
  canSwitch: boolean;
  meta: (typeof ORG_META)[Org];
};

export const DepartmentContext = createContext<DeptCtx | null>(null);

export function useOrg(): DeptCtx {
  const v = useContext(DepartmentContext);
  if (!v) throw new Error("useOrg() must be used inside DepartmentProvider");
  return v;
}
