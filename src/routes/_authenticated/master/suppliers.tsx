import { createFileRoute } from "@tanstack/react-router";
import { MasterNameManager } from "@/components/MasterNameManager";

export const Route = createFileRoute("/_authenticated/master/suppliers")({
  component: () => (
    <MasterNameManager
      table="suppliers"
      title="Supplier Names"
      singular="Supplier"
      actionPrefix="supplier"
      usedIn="Stock items, Purchases, Orders"
      description="Supplier names available in stock, purchase and order forms."
    />
  ),
});
