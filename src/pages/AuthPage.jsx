import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../context/AuthContext.jsx";
import brandLogo from "../assets/logo.jpeg";
import "./AuthPage.css";

// Password visibility toggle icon
const EyeToggleIcon = ({ visible }) =>
    visible ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
        </svg>
    ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
    );

// Strict email format check (blocks missing TLD, double dots, invalid hyphens, and digits in TLD such as .com12)
const EMAIL_REGEX =
    /^[a-zA-Z0-9._%+-]+@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,15}$/;

const isValidEmailFormat = (email = "") => {
    const trimmed = email.trim();
    if (!trimmed || trimmed.includes("..")) return false;
    const [localPart] = trimmed.split("@");
    if (!localPart || localPart.startsWith(".") || localPart.endsWith(".")) return false;
    return EMAIL_REGEX.test(trimmed);
};

// Full name validation (letters and standard separators, 2-50 chars)
const isValidFullName = (name = "") => {
    const trimmed = name.trim();
    return /^[A-Za-z][A-Za-z\s.'-]{1,49}$/.test(trimmed);
};

// Evaluate password strength and produce a concise single-line suggestion
const evaluatePassword = (pwd = "") => {
    const hasNoSpaces = !/\s/.test(pwd);
    const rules = [
        { id: "length", hint: "8+ chars", passed: pwd.length >= 8 && pwd.length <= 64 && hasNoSpaces },
        { id: "uppercase", hint: "A-Z", passed: /[A-Z]/.test(pwd) },
        { id: "lowercase", hint: "a-z", passed: /[a-z]/.test(pwd) },
        { id: "number", hint: "0-9", passed: /[0-9]/.test(pwd) },
        { id: "special", hint: "symbol", passed: /[^A-Za-z0-9\s]/.test(pwd) },
    ];

    const passedCount = rules.filter((r) => r.passed).length;
    const isStrong = passedCount === rules.length;

    let strengthLabel = "Weak";
    let strengthLevel = "weak";
    if (passedCount >= 5) {
        strengthLabel = "Strong";
        strengthLevel = "strong";
    } else if (passedCount >= 3) {
        strengthLabel = "Medium";
        strengthLevel = "medium";
    }

    // Show spaces first so users fix invalid whitespace immediately
    let suggestion = "Strong password";
    if (!hasNoSpaces) {
        suggestion = "Remove spaces";
    } else if (!isStrong) {
        const missing = rules
            .filter((r) => !r.passed)
            .map((r) => r.hint);
        suggestion = `Add: ${missing.join(", ")}`;
    }

    return { passedCount, isStrong, strengthLabel, strengthLevel, suggestion };
};

// Dynamic single-line password feedback (hidden while input is empty)
const PasswordStrengthHint = ({ passwordValue }) => {
    if (!passwordValue) return null;

    const { passedCount, strengthLabel, strengthLevel, suggestion } = evaluatePassword(passwordValue);

    return (
        <div className="pwd-inline-feedback" aria-live="polite">
            <div className="pwd-inline-meter">
                {[1, 2, 3, 4, 5].map((step) => (
                    <span
                        key={step}
                        className={`pwd-meter-seg pwd-inline-seg ${
                            passedCount >= step ? `pwd-meter-seg--${strengthLevel}` : ""
                        }`}
                    />
                ))}
            </div>
            <div className="pwd-inline-row">
                <strong className={`pwd-level-text pwd-level-text--${strengthLevel}`}>
                    {strengthLabel}
                </strong>
                <span
                    className={`pwd-inline-suggestion ${
                        strengthLevel === "strong" ? "pwd-inline-suggestion--strong" : ""
                    }`}
                >
                    {suggestion}
                </span>
            </div>
        </div>
    );
};

// Inline confirmation match feedback (hidden while input is empty)
const ConfirmPasswordHint = ({ value, isMatch }) => {
    if (!value) return null;

    return (
        <p
            className={`pwd-confirm-hint ${
                isMatch ? "pwd-confirm-hint--match" : "pwd-confirm-hint--mismatch"
            }`}
            aria-live="polite"
        >
            {isMatch ? "✓ Passwords match" : "! Passwords do not match"}
        </p>
    );
};

// Determine whether the authenticated user still needs to complete onboarding
const shouldRedirectToOnboarding = (userObj) => {
    if (!userObj) return true;
    if (userObj.onboardingCompleted === false || userObj.isOnboarded === false) {
        return true;
    }
    const hasExistingWorkspace =
        Boolean(
            userObj.activeWorkspaceId ||
            userObj.workspaceId ||
            userObj.defaultWorkspaceId
        ) ||
        (Array.isArray(userObj.workspaces) && userObj.workspaces.length > 0) ||
        userObj.onboardingCompleted === true ||
        userObj.isOnboarded === true;

    return !hasExistingWorkspace;
};

const isGoogleConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim());

const AuthPage = () => {
    const navigate = useNavigate();
    const { token: urlResetToken } = useParams();
    const googleWrapRef = useRef(null);

    const {
        login,
        register,
        loginWithGoogle,
        forgotPassword,
        resetPassword,
        loading,
        statusBanner,
        setStatusBanner,
    } = useAuth();

    const [mode, setMode] = useState(urlResetToken ? "reset" : "login");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [googleBtnWidth, setGoogleBtnWidth] = useState(340);

    const [formData, setFormData] = useState({
        fullName: "",
        email: "",
        password: "",
        confirmPassword: "",
        newPassword: "",
        token: urlResetToken || "",
    });

    // Keep reset mode and hidden token synced with the URL parameter
    useEffect(() => {
        if (urlResetToken) {
            setMode("reset");
            setFormData((prev) => ({
                ...prev,
                token: urlResetToken,
                newPassword: "",
                confirmPassword: "",
            }));
        }
    }, [urlResetToken]);

    // Keep the official Google button aligned with the form container width
    useEffect(() => {
        const updateWidth = () => {
            const containerWidth = Math.floor(googleWrapRef.current?.offsetWidth || 0);
            if (containerWidth > 0) {
                setGoogleBtnWidth(Math.min(Math.max(containerWidth, 240), 340));
            }
        };

        updateWidth();
        window.addEventListener("resize", updateWidth);
        return () => window.removeEventListener("resize", updateWidth);
    }, [mode]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const switchMode = (newMode) => {
        setStatusBanner(null);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setFormData((prev) => ({
            ...prev,
            password: "",
            confirmPassword: "",
            newPassword: "",
            token: newMode === "reset" ? prev.token : "",
        }));
        setMode(newMode);

        // Clear /reset-password/:token from the URL when leaving reset mode
        if (urlResetToken && newMode !== "reset") {
            navigate("/auth", { replace: true });
        }
    };

    const activePassword = mode === "reset" ? formData.newPassword : formData.password;
    const hasResetToken = Boolean(formData.token.trim());
    const passwordsMatch =
        formData.confirmPassword.length > 0 && activePassword === formData.confirmPassword;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setStatusBanner(null);

        try {
            if (mode === "login") {
                if (!isValidEmailFormat(formData.email)) {
                    throw new Error("Please enter a valid email address (e.g. name@gmail.com).");
                }
                if (!formData.password.trim()) {
                    throw new Error("Please enter your password.");
                }
                const res = await login({
                    email: formData.email.trim().toLowerCase(),
                    password: formData.password,
                });
                navigate(shouldRedirectToOnboarding(res.user) ? "/onboarding" : "/dashboard");
            } else if (mode === "register") {
                if (!isValidFullName(formData.fullName)) {
                    throw new Error("Please enter a valid full name (letters only, at least 2 characters).");
                }
                if (!isValidEmailFormat(formData.email)) {
                    throw new Error("Please enter a valid email address (e.g. name@gmail.com).");
                }
                if (!evaluatePassword(formData.password).isStrong) {
                    throw new Error("Please choose a strong password (8+ chars, A-Z, a-z, 0-9, symbol, no spaces).");
                }
                if (formData.password !== formData.confirmPassword) {
                    throw new Error("Passwords do not match. Please re-enter carefully.");
                }

                await register({
                    fullName: formData.fullName.trim(),
                    email: formData.email.trim().toLowerCase(),
                    password: formData.password,
                    confirmPassword: formData.confirmPassword,
                });

                setFormData((prev) => ({
                    ...prev,
                    fullName: "",
                    password: "",
                    confirmPassword: "",
                }));
                setShowPassword(false);
                setShowConfirmPassword(false);
                setMode("login");
            } else if (mode === "forgot") {
                if (!isValidEmailFormat(formData.email)) {
                    throw new Error("Please enter a valid email address (e.g. name@gmail.com).");
                }
                await forgotPassword({ email: formData.email.trim().toLowerCase() });
                setFormData((prev) => ({ ...prev, email: "" }));
            } else if (mode === "reset") {
                if (!hasResetToken) {
                    throw new Error("Reset link is missing or invalid. Please request a new link.");
                }
                if (!evaluatePassword(formData.newPassword).isStrong) {
                    throw new Error("Please choose a strong password (8+ chars, A-Z, a-z, 0-9, symbol, no spaces).");
                }
                if (formData.newPassword !== formData.confirmPassword) {
                    throw new Error("Passwords do not match. Please re-enter carefully.");
                }

                await resetPassword({
                    token: formData.token.trim(),
                    newPassword: formData.newPassword,
                });

                setFormData({
                    fullName: "",
                    email: "",
                    password: "",
                    confirmPassword: "",
                    newPassword: "",
                    token: "",
                });
                setShowPassword(false);
                setShowConfirmPassword(false);
                setMode("login");
                navigate("/auth", { replace: true });
            }
        } catch (err) {
            setStatusBanner({
                type: "error",
                text: err.message || "Something went wrong. Please try again.",
            });
        }
    };

    // Forward the verified Google ID token to the backend auth endpoint
    const handleGoogleSuccess = async (credentialResponse) => {
        setStatusBanner(null);
        try {
            const googleIdToken = credentialResponse?.credential;
            if (!googleIdToken) {
                throw new Error("Could not verify Google account. Please try again.");
            }
            const res = await loginWithGoogle(googleIdToken);
            navigate(shouldRedirectToOnboarding(res.user) ? "/onboarding" : "/dashboard");
        } catch (err) {
            setStatusBanner({
                type: "error",
                text: err.message || "Google sign-in failed.",
            });
        }
    };

    const handleGoogleError = () => {
        setStatusBanner({
            type: "error",
            text: "Google sign-in was cancelled or failed. Please try again.",
        });
    };

    const isFormValid = () => {
        if (mode === "login") return formData.email.trim() && formData.password.trim();
        if (mode === "register") {
            return (
                formData.fullName.trim() &&
                formData.email.trim() &&
                evaluatePassword(formData.password).isStrong &&
                passwordsMatch
            );
        }
        if (mode === "forgot") return formData.email.trim();
        if (mode === "reset") {
            return (
                hasResetToken &&
                evaluatePassword(formData.newPassword).isStrong &&
                passwordsMatch
            );
        }
        return false;
    };

    return (
        <div className="auth-layout">
            {/* LEFT PANEL */}
            <div className="auth-left-panel">
                <div className="auth-form-container">
                    <div className="auth-brand">
                        <img
                            src={brandLogo}
                            alt="AmazonMap AI"
                            className="auth-brand-logo"
                        />
                    </div>

                    {/* Headings */}
                    {mode === "login" && (
                        <>
                            <h1 className="auth-title">Log in to your account</h1>
                            <p className="auth-subtitle">
                                Don&apos;t have an account?{" "}
                                <button
                                    type="button"
                                    className="auth-link-btn"
                                    onClick={() => switchMode("register")}
                                >
                                    Sign Up
                                </button>
                            </p>
                        </>
                    )}

                    {mode === "register" && (
                        <>
                            <h1 className="auth-title">Create your account</h1>
                            <p className="auth-subtitle">
                                Already have an account?{" "}
                                <button
                                    type="button"
                                    className="auth-link-btn"
                                    onClick={() => switchMode("login")}
                                >
                                    Log In
                                </button>
                            </p>
                        </>
                    )}

                    {mode === "forgot" && (
                        <>
                            <h1 className="auth-title">Reset your password</h1>
                            <p className="auth-subtitle">
                                Remembered your password?{" "}
                                <button
                                    type="button"
                                    className="auth-link-btn"
                                    onClick={() => switchMode("login")}
                                >
                                    Back to Log In
                                </button>
                            </p>
                        </>
                    )}

                    {mode === "reset" && (
                        <>
                            <h1 className="auth-title">Set a new password</h1>
                            <p className="auth-subtitle">
                                Choose a strong password for your account.{" "}
                                <button
                                    type="button"
                                    className="auth-link-btn"
                                    onClick={() => switchMode("login")}
                                >
                                    Back to Log In
                                </button>
                            </p>
                        </>
                    )}

                    {/* Status Notification Banner */}
                    {statusBanner && (
                        <div className={`auth-banner auth-banner--${statusBanner.type}`}>
                            <span className="auth-banner-icon">
                                {statusBanner.type === "success" ? "✓" : "!"}
                            </span>
                            <span>{statusBanner.text}</span>
                        </div>
                    )}

                    {/* Google OAuth Button */}
                    {(mode === "login" || mode === "register") && (
                        <>
                            <div
                                ref={googleWrapRef}
                                className={`auth-google-wrap ${
                                    loading ? "auth-google-wrap--disabled" : ""
                                }`}
                            >
                                {isGoogleConfigured ? (
                                    <GoogleLogin
                                        onSuccess={handleGoogleSuccess}
                                        onError={handleGoogleError}
                                        text="continue_with"
                                        shape="rectangular"
                                        theme="outline"
                                        size="large"
                                        width={String(googleBtnWidth)}
                                        logo_alignment="center"
                                        useOneTap={false}
                                    />
                                ) : (
                                    <button
                                        type="button"
                                        className="auth-google-btn"
                                        onClick={() =>
                                            setStatusBanner({
                                                type: "error",
                                                text: "Google Client ID is missing in frontend .env (VITE_GOOGLE_CLIENT_ID). Add it and restart the server.",
                                            })
                                        }
                                        disabled={loading}
                                    >
                                        <svg width="18" height="18" viewBox="0 0 24 24">
                                            <path
                                                fill="#4285F4"
                                                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                                            />
                                            <path
                                                fill="#34A853"
                                                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                                            />
                                            <path
                                                fill="#FBBC05"
                                                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                                            />
                                            <path
                                                fill="#EA4335"
                                                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                                            />
                                        </svg>
                                        <span>Continue with Google</span>
                                    </button>
                                )}
                            </div>

                            <div className="auth-divider">
                                <span>Or with email and password</span>
                            </div>
                        </>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSubmit} className="auth-form" noValidate>
                        {mode === "register" && (
                            <div className="auth-field">
                                <label htmlFor="fullName">Full Name</label>
                                <input
                                    id="fullName"
                                    type="text"
                                    name="fullName"
                                    placeholder="Jhon Seon"
                                    value={formData.fullName}
                                    onChange={handleChange}
                                    autoComplete="name"
                                    required
                                />
                            </div>
                        )}

                        {(mode === "login" || mode === "register" || mode === "forgot") && (
                            <div className="auth-field">
                                <label htmlFor="email">Email Address</label>
                                <input
                                    id="email"
                                    type="email"
                                    name="email"
                                    placeholder="seller@gmail.com"
                                    value={formData.email}
                                    onChange={handleChange}
                                    autoComplete="email"
                                    required
                                />
                            </div>
                        )}

                        {(mode === "login" || mode === "register") && (
                            <div className="auth-field">
                                <div className="auth-label-row">
                                    <label htmlFor="password">Password</label>
                                    {mode === "login" && (
                                        <button
                                            type="button"
                                            className="auth-forgot-link"
                                            onClick={() => switchMode("forgot")}
                                        >
                                            Forgot password?
                                        </button>
                                    )}
                                </div>
                                <div className="auth-password-wrap">
                                    <input
                                        id="password"
                                        type={showPassword ? "text" : "password"}
                                        name="password"
                                        maxLength={64}
                                        placeholder="Enter your password"
                                        value={formData.password}
                                        onChange={handleChange}
                                        autoComplete={mode === "login" ? "current-password" : "new-password"}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="auth-eye-btn"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                        title={showPassword ? "Hide password" : "Show password"}
                                    >
                                        <EyeToggleIcon visible={showPassword} />
                                    </button>
                                </div>

                                {mode === "register" && (
                                    <PasswordStrengthHint passwordValue={formData.password} />
                                )}
                            </div>
                        )}

                        {mode === "reset" && (
                            <>
                                {!hasResetToken && (
                                    <div className="auth-banner auth-banner--error">
                                        <span className="auth-banner-icon">!</span>
                                        <span>
                                            Reset link is missing or invalid.{" "}
                                            <button
                                                type="button"
                                                className="auth-link-btn"
                                                onClick={() => switchMode("forgot")}
                                            >
                                                Request a new link
                                            </button>
                                        </span>
                                    </div>
                                )}

                                <div className="auth-field">
                                    <label htmlFor="newPassword">New Password</label>
                                    <div className="auth-password-wrap">
                                        <input
                                            id="newPassword"
                                            type={showPassword ? "text" : "password"}
                                            name="newPassword"
                                            maxLength={64}
                                            placeholder="Enter new password"
                                            value={formData.newPassword}
                                            onChange={handleChange}
                                            autoComplete="new-password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            className="auth-eye-btn"
                                            onClick={() => setShowPassword((prev) => !prev)}
                                            aria-label={showPassword ? "Hide password" : "Show password"}
                                            title={showPassword ? "Hide password" : "Show password"}
                                        >
                                            <EyeToggleIcon visible={showPassword} />
                                        </button>
                                    </div>

                                    <PasswordStrengthHint passwordValue={formData.newPassword} />
                                </div>
                            </>
                        )}

                        {(mode === "register" || mode === "reset") && (
                            <div className="auth-field">
                                <label htmlFor="confirmPassword">
                                    {mode === "reset" ? "Confirm New Password" : "Confirm Password"}
                                </label>
                                <div className="auth-password-wrap">
                                    <input
                                        id="confirmPassword"
                                        type={showConfirmPassword ? "text" : "password"}
                                        name="confirmPassword"
                                        maxLength={64}
                                        placeholder="Re-enter your password"
                                        value={formData.confirmPassword}
                                        onChange={handleChange}
                                        autoComplete="new-password"
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="auth-eye-btn"
                                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                                        aria-label={
                                            showConfirmPassword
                                                ? "Hide confirm password"
                                                : "Show confirm password"
                                        }
                                        title={
                                            showConfirmPassword
                                                ? "Hide confirm password"
                                                : "Show confirm password"
                                        }
                                    >
                                        <EyeToggleIcon visible={showConfirmPassword} />
                                    </button>
                                </div>

                                <ConfirmPasswordHint
                                    value={formData.confirmPassword}
                                    isMatch={passwordsMatch}
                                />
                            </div>
                        )}

                        <button
                            type="submit"
                            className="auth-submit-btn"
                            disabled={!isFormValid() || loading}
                        >
                            {loading
                                ? "Please wait..."
                                : mode === "login"
                                ? "Log In"
                                : mode === "register"
                                ? "Create Account"
                                : mode === "forgot"
                                ? "Send Reset Link"
                                : "Update Password"}
                        </button>
                    </form>
                </div>
            </div>

            {/* RIGHT PANEL */}
            <div className="auth-right-panel">
                <div className="auth-hero-content">
                    <h2 className="auth-hero-heading">
                        Sync your Shopify catalog to Amazon
                    </h2>
                    <p className="auth-hero-text">
                        Import store products, clean attributes, validate category requirements,
                        and publish directly to Amazon Seller Central.
                    </p>
                    <button
                        type="button"
                        className="auth-hero-link"
                        onClick={() => switchMode("register")}
                    >
                        Create a seller account <span>→</span>
                    </button>
                </div>

                <div className="auth-geometric-grid" aria-hidden="true">
                    <div className="geo-tile geo-tile--deep"></div>
                    <div className="geo-tile geo-tile--forest"></div>
                    <div className="geo-tile geo-tile--lime"></div>
                    <div className="geo-tile geo-tile--deep"></div>
                    <div className="geo-tile geo-tile--emerald"></div>
                    <div className="geo-tile geo-tile--forest"></div>
                    <div className="geo-tile geo-tile--forest"></div>
                    <div className="geo-tile geo-tile--amber"></div>
                    <div className="geo-tile geo-tile--emerald"></div>
                </div>
            </div>
        </div>
    );
};

export default AuthPage;