import { redirect } from "next/navigation";

// The phone now lives on the main page, next to the herd.
export default function Page() {
  redirect("/");
}
