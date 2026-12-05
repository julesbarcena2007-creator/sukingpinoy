import { useState } from "react";
import sukingPinoyLogo from "./assets/suking-pinoy-logo.png";
import { apiRequest } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";

function Login({ onSignIn }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (isCreatingAccount && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { account } = await apiRequest(
        isCreatingAccount ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: { email, password },
        },
      );
      onSignIn(account);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function toggleMode() {
    setIsCreatingAccount((current) => !current);
    setConfirmPassword("");
    setError("");
  }

  return (
    <main className="login-page">
      <div className="login-frame">
        <section className="login-brand-panel">
          <div className="login-brand">
            <img className="login-brand-mark" src={sukingPinoyLogo} alt="" />
            <span>Suking Pinoy</span>
          </div>

          <div className="login-pitch">
            <p className="login-kicker">Your store, in focus</p>
            <h1>Know your business.<br />At a glance.</h1>
            <p>Keep track of your inventory, sales, and store performance in one simple workspace.</p>
          </div>

          <div className="login-preview" aria-hidden="true">
            <div className="login-preview-heading">
              <span>Monthly sales</span>
              <strong>₱24,860</strong>
            </div>
            <div className="login-preview-chart">
              <span style={{ height: "36%" }} />
              <span style={{ height: "53%" }} />
              <span style={{ height: "44%" }} />
              <span style={{ height: "75%" }} />
              <span style={{ height: "61%" }} />
              <span style={{ height: "92%" }} />
            </div>
            <div className="login-preview-labels"><span>Jun</span><span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span><span>Nov</span></div>
          </div>

          <p className="login-panel-footer">A clearer view of your day-to-day.</p>
        </section>

        <section className="login-form-panel">
          <div className="login-mobile-brand">
            <img className="login-brand-mark" src={sukingPinoyLogo} alt="" />
            <span>Suking Pinoy</span>
          </div>

          <div className="login-form-content">
            <p className="eyebrow">{isCreatingAccount ? "Get started" : "Welcome back"}</p>
            <h2>{isCreatingAccount ? "Create your store account" : "Sign in to your account"}</h2>
            <p className="login-subtitle">
              {isCreatingAccount
                ? "Use your email and create a password for your store."
                : "Enter your account details to open your workspace."}
            </p>

            <form className="login-form" onSubmit={handleSubmit}>
              <label className="form-field">
                <span>Email address</span>
                <GenericInput
                  type="email"
                  name="email"
                  autoComplete="username"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              <label className="form-field">
                <span>Password</span>
                <GenericInput
                  type="password"
                  name="password"
                  autoComplete={isCreatingAccount ? "new-password" : "current-password"}
                  placeholder={isCreatingAccount ? "At least 8 characters" : "Enter your password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={isCreatingAccount ? 8 : undefined}
                  required
                />
              </label>
              {isCreatingAccount && (
                <label className="form-field">
                  <span>Confirm password</span>
                  <GenericInput
                    type="password"
                    name="confirm-password"
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                </label>
              )}
              <Banner message={error} />
              <GenericButton className="login-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? "Please wait..."
                  : isCreatingAccount
                    ? "Create account"
                    : "Sign in"}
              </GenericButton>
            </form>

            <button
              className="text-button login-mode-toggle"
              type="button"
              onClick={toggleMode}
              disabled={isSubmitting}
            >
              {isCreatingAccount
                ? "Already have an account? Sign in"
                : "New to Suking Pinoy? Create an account"}
            </button>
          </div>
          <footer className="login-footer">Suking Pinoy <span>·</span> Store workspace</footer>
        </section>
      </div>
    </main>
  );
}

export default Login;
