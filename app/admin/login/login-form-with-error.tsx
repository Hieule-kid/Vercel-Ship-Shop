"use client";

import { useSearchParams } from "next/navigation";
import { LoginForm } from "./login-form";

export function LoginFormWithError() {
  const params = useSearchParams();
  return <LoginForm hasError={params.has("error")} />;
}
