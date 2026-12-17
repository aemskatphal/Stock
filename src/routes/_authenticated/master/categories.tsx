import { createFileRoute } from "@tanstack/react-router";
import { MasterNameManager } from "@/components/MasterNameManager";

export const Route = createFileRoute("/_authenticated/master/categories")({
  component: () => (
    <MasterNameManager
      table="categories"
      title="Categories"
      singular="Category"
      actionPrefix="category"
      usedIn="Stock items, Bulk add"
      description="Item categories used when adding or editing stock items."
    />
  ),
});
