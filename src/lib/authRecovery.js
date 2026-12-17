// A network/database failure is not proof that a session ended.
export function isSignedOutError(error) {
  if (!error || error.type === "session_recovery") return false;
  return error.type === "signed_out"
    || error.name === "AuthSessionMissingError"
    || ["session_not_found", "session_expired", "refresh_token_not_found", "refresh_token_already_used", "user_not_found"].includes(error.code)
    || (error.status === 401 && error.message === "Authentication required");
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
      pending = withAuthTimeout(readUser, timeoutMs)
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
