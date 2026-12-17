import { createFileRoute } from "@tanstack/react-router";
import { MasterNameManager } from "@/components/MasterNameManager";

export const Route = createFileRoute("/_authenticated/master/departments")({
  component: () => (
    <MasterNameManager
      table="departments"
      title="Departments"
      singular="Department"
      actionPrefix="department"
      usedIn="Issue Material, Bulk issue, Public requests"
      description="Departments / classes available in the Issue Material form and public request form."
    />
  ),
});
