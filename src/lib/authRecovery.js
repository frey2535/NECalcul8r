const INVALID_SESSION_CODES = new Set([
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "bad_jwt",
  "invalid_jwt",
  "invalid_token",
]);

function errorCode(error) {
  return error?.code || error?.error_code || error?.cause?.code || error?.cause?.error_code || "";
}

// A network/database failure is not proof that a session ended.
export function isSignedOutError(error) {
  if (!error || error.type === "session_recovery") return false;
  if (error.type === "signed_out" || error.name === "AuthSessionMissingError") return true;
  if (INVALID_SESSION_CODES.has(errorCode(error))) return true;
  if (error.status === 401 && error.message === "Authentication required") return true;
  if (error.status === 401 && error.name === "AuthApiError") return true;
  if (error.status === 403 && errorCode(error) === "bad_jwt") return true;
  return false;
}

export function isRetryableAuthError(error) {
  if (!error || error.type === "signed_out" || isSignedOutError(error)) return false;
  const names = [error.name, error.cause?.name].filter(Boolean);
  const message = [error.message, error.cause?.message].filter(Boolean).join(" ");
  return names.includes("AuthRetryableFetchError")
    || names.includes("AbortError")
    || /Failed to fetch|NetworkError|Load failed|aborted|AbortError/i.test(message);
}

export function signedOutError() {
  return Object.assign(new Error("Authentication required"), { status: 401, type: "signed_out" });
}

export function sessionRecoveryError(cause, message = "Unable to verify your session. Retry connection; your account has not been signed out by this app.") {
  return Object.assign(new Error(message, { cause }), { type: "session_recovery" });
}

export function withAuthTimeout(work, ms = 20000) {
  let timer;
  return Promise.race([
    Promise.resolve().then(work),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(sessionRecoveryError(undefined, "Session verification took too long. Retry connection.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

// Coalesce focus/visibility/startup checks; ignore results from before login/logout.
export function createSessionChecks({ readUser, onSuccess, onFailure, onSettled, timeoutMs }) {
  let generation = 0;
  let pending = null;
  return {
    invalidate() {
      generation += 1;
      pending = null;
    },
    check() {
      if (pending) return pending;
      const attempt = ++generation;
      pending = withAuthTimeout(async () => {
        try {
          return await readUser();
        } catch (error) {
          if (!isRetryableAuthError(error)) throw error;
          await new Promise((resolve) => setTimeout(resolve, 400));
          return await readUser();
        }
      }, timeoutMs)
        .then((user) => {
          if (attempt !== generation) return null;
          onSuccess(user);
          return user;
        })
        .catch((error) => {
          if (attempt === generation) onFailure(error);
          return null;
        })
        .finally(() => {
          if (attempt === generation) {
            pending = null;
            onSettled();
          }
        });
      return pending;
    },
  };
}
