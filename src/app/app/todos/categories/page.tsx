"use client";

import { AppGate } from "@/components/app-gate";
import { CategoryManager } from "@/components/category-manager";

export default function CategoriesPage() {
  return <AppGate>{({ user }) => <CategoryManager uid={user.uid} />}</AppGate>;
}
