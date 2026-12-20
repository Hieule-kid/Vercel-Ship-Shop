import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { LoginFormWithError } from "./login-form-with-error";

export const metadata: Metadata = {
  title: "Sign in",
};

// Static page: the error state is read from the URL on the client (see LoginForm),
// so loading or going back to it never needs a server render.
export default function AdminLoginPage() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-sm flex-col justify-center px-4 py-10">
      <div className="mt-6">
        <Suspense fallback={<LoginForm hasError={false} />}>
          <LoginFormWithError />
        </Suspense>
      </div>
    </div>
  );
}
