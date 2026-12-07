import { Suspense } from "react";
import { CustomersExplorer } from "@/components/customers-explorer";
import { getCategories, getCustomers } from "@/lib/data";

// Customers page (spec 006 §2).
export default async function CustomersPage() {
  const [customers, categories] = await Promise.all([getCustomers(), getCategories()]);
  const categoryNames = categories.map((c) => c.name).sort((a, b) => a.localeCompare(b));
  const categoryBySlug = Object.fromEntries(categories.map((c) => [c.slug, c.name]));

  return (
    <>
      {/* Filters come from the URL, which is only known at request time. */}
      <Suspense fallback={<div className="h-96" />}>
        <CustomersExplorer customers={customers} categories={categoryNames} categoryBySlug={categoryBySlug} />
      </Suspense>
    </>
  );
}
