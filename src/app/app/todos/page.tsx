"use client";

import { AppGate } from "@/components/app-gate";
import { TodoBoard } from "@/components/todo-board";

export default function TodosPage() {
  return <AppGate>{({ user }) => <TodoBoard uid={user.uid} />}</AppGate>;
}
